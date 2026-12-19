import { hostname } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import { TokenCipher, googleOAuthFromEnv } from "@media-os/publishing";
import { processNextJob, type WorkerContext } from "./process";
import { processNextPublication, recoverStalePublications, type PublishContext } from "./publish";
import { cleanupAbandonedUploads, requeueStaleJobs } from "./queue";
import { LocalStorage, SupabaseStorage, type StorageAdapter } from "./storage";

/**
 * Worker de MEDIA OS AI. Variables de entorno (sólo servidor):
 *   DATABASE_URL         conexión directa a Postgres de Supabase (obligatoria)
 *   SUPABASE_URL         URL del proyecto
 *   SUPABASE_SECRET_KEY  clave secreta (sb_secret_…) para Storage
 *   STORAGE_DRIVER       supabase (defecto) | local
 *   LOCAL_STORAGE_DIR    carpeta para STORAGE_DRIVER=local
 *   WORKER_CONCURRENCY   trabajos simultáneos (defecto 1)
 *   WORKER_POLL_MS       espera con la cola vacía (defecto 3000)
 *   WORKER_TMP_DIR       carpeta temporal para FFmpeg
 *   PUBLISH_MODE         simulate (defecto: no publica nada real) | live
 *   TOKEN_ENCRYPTION_KEY clave AES-256 (base64, 32 bytes) de los tokens OAuth (obligatoria con live)
 *   GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET  para renovar el acceso a YouTube (live)
 */
function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Falta la variable de entorno ${name}`);
    process.exit(1);
  }
  return value;
}

function buildStorage(): StorageAdapter {
  if (process.env.STORAGE_DRIVER === "local") return new LocalStorage(required("LOCAL_STORAGE_DIR"));
  return new SupabaseStorage(required("SUPABASE_URL"), required("SUPABASE_SECRET_KEY"));
}

const log = (msg: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ t: new Date().toISOString(), msg, ...extra }));

async function main() {
  const concurrency = Math.max(1, Math.min(8, Number(process.env.WORKER_CONCURRENCY ?? 1) || 1));
  const pollMs = Math.max(500, Number(process.env.WORKER_POLL_MS ?? 3000) || 3000);
  const db = new pg.Pool({ connectionString: required("DATABASE_URL"), max: concurrency + 2 });
  db.on("error", (e) => log("db.error", { error: e.message }));
  const storage = buildStorage();
  const baseId = `${hostname()}-${process.pid}`;

  let stopping = false;
  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    log("worker.stopping", { signal });
  };
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("SIGINT", () => stop("SIGINT"));

  const loop = async (slot: number) => {
    const ctx: WorkerContext = { db, storage, workerId: `${baseId}-${slot}`, tmpRoot: process.env.WORKER_TMP_DIR, log };
    while (!stopping) {
      try {
        const id = await processNextJob(ctx);
        if (!id) await sleep(pollMs);
      } catch (e) {
        log("worker.error", { error: (e as Error).message });
        await sleep(pollMs * 2);
      }
    }
  };

  const janitor = async () => {
    while (!stopping) {
      try {
        const n = await requeueStaleJobs(db, 180);
        if (n > 0) log("jobs.requeued", { count: n });
        const c = await cleanupAbandonedUploads(db, (bucket, paths) => storage.remove(bucket, paths));
        if (c > 0) log("uploads.abandoned_removed", { count: c });
      } catch (e) {
        log("janitor.error", { error: (e as Error).message });
      }
      await sleep(60_000);
    }
  };

  const publishMode = process.env.PUBLISH_MODE === "live" ? "live" : "simulate";
  let cipher: TokenCipher | null = null;
  try {
    cipher = process.env.TOKEN_ENCRYPTION_KEY ? TokenCipher.fromEnv() : null;
  } catch (e) {
    log("publish.cipher_error", { error: (e as Error).message });
  }
  if (publishMode === "live" && !cipher) log("publish.warning", { error: "PUBLISH_MODE=live sin TOKEN_ENCRYPTION_KEY válida" });
  const google = googleOAuthFromEnv({ ...process.env, APP_URL: process.env.APP_URL ?? "http://localhost" });

  // Un solo bucle de publicación: las subidas son pocas y así se respeta mejor la cuota de las APIs.
  const publishLoop = async () => {
    const ctx: PublishContext = {
      db,
      storage,
      workerId: `${baseId}-publish`,
      mode: publishMode,
      cipher,
      google,
      tmpRoot: process.env.WORKER_TMP_DIR,
      log,
    };
    while (!stopping) {
      try {
        const id = await processNextPublication(ctx);
        if (!id) await sleep(pollMs);
      } catch (e) {
        log("publish.error", { error: (e as Error).message });
        await sleep(pollMs * 2);
      }
    }
  };

  const publishJanitor = async () => {
    while (!stopping) {
      try {
        const n = await recoverStalePublications(db, 60);
        if (n > 0) log("publications.recovered", { count: n });
      } catch (e) {
        log("publish.janitor_error", { error: (e as Error).message });
      }
      await sleep(60_000);
    }
  };

  log("worker.start", { concurrency, storage: process.env.STORAGE_DRIVER ?? "supabase", publishMode });
  void janitor();
  void publishJanitor();
  await Promise.all([...Array.from({ length: concurrency }, (_, i) => loop(i)), publishLoop()]);
  await db.end();
  log("worker.stopped");
  process.exit(0);
}

void main();
