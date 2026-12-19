import { copyFile, mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { FFMPEG_BIN, probe, runProcess } from "@media-os/media-processing";
import { LocalStorage, cleanupAbandonedUploads, processNextJob, requeueStaleJobs, type WorkerContext } from "@media-os/worker";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createAuthUser, createTestDatabase } from "../database/helpers";

/**
 * Prueba de integración del worker: PostgreSQL real + FFmpeg real + almacenamiento local.
 * (En producción el almacenamiento es Supabase Storage; la lógica del worker es la misma.)
 */
let db: pg.Client;
let owner: string;
let org: string;
let brand: string;
let dir: string;
let storageDir: string;
let storage: LocalStorage;
let ctx: WorkerContext;
let video: string;

async function upload(file: string, name: string, kind = "video", mime = "video/mp4") {
  const { size } = await stat(file);
  const r = await asUser(db, owner, async (q) =>
    (await q("select * from public.register_media_upload($1, $2, $3, $4, $5, $6, $7)", [org, brand, kind, name, mime, size, name]))
      .rows[0] as { asset_id: string; storage_path: string },
  );
  const target = storage.pathOf("media", r.storage_path);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(file, target);
  await asUser(db, owner, (q) => q("update public.media_assets set status = 'uploaded' where id = $1", [r.asset_id]));
  return r.asset_id;
}

async function asset(id: string) {
  return (await db.query("select * from public.media_assets where id = $1", [id])).rows[0];
}

async function jobs(assetId: string) {
  return (await db.query("select * from public.media_jobs where asset_id = $1 order by created_at", [assetId])).rows;
}

async function enqueue(assetId: string, kind: string, params: object) {
  return asUser(db, owner, async (q) =>
    (await q(
      "insert into public.media_jobs (organization_id, asset_id, kind, params, requested_by) values ($1, $2, $3, $4, $5) returning id",
      [org, assetId, kind, params, owner],
    )).rows[0].id as string,
  );
}

async function drain(max = 20) {
  let n = 0;
  while (n < max && (await processNextJob(ctx))) n++;
  return n;
}

beforeAll(async () => {
  db = await createTestDatabase();
  owner = await createAuthUser(db, "owner@w.test");
  org = await asUser(db, owner, async (q) => (await q("select public.create_organization('Medios', 'medios') as id")).rows[0].id);
  brand = (await db.query("select id from public.brands where organization_id = $1 and slug = 'dossier-magnate'", [org])).rows[0].id;
  dir = await mkdtemp(join(tmpdir(), "mos-worker-"));
  storageDir = join(dir, "storage");
  storage = new LocalStorage(storageDir);
  ctx = { db, storage, workerId: "test-worker", tmpRoot: dir };
  video = join(dir, "source.mp4");
  await runProcess(FFMPEG_BIN, [
    "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25", "-f", "lavfi", "-i", "sine=frequency=330",
    "-t", "3", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", video,
  ]);
}, 120_000);

afterAll(async () => {
  await db?.end();
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe("worker de procesamiento", () => {
  let videoId: string;

  it("analiza la subida: checksum, duración, dimensiones y vista previa", async () => {
    videoId = await upload(video, "presentacion.mp4");
    expect((await jobs(videoId)).map((j) => j.kind)).toEqual(["probe"]);
    expect(await processNextJob(ctx)).not.toBeNull();

    const a = await asset(videoId);
    expect(a.status).toBe("ready");
    expect(a.checksum_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect([a.width, a.height]).toEqual([640, 360]);
    expect(Number(a.duration_seconds)).toBeGreaterThan(2.9);
    expect(a.metadata.probe.video_codec).toBe("h264");
    expect(a.metadata.duplicate_of).toBeUndefined();

    await drain();
    const after = await asset(videoId);
    expect(after.poster_path).toBe(`${org}/${brand}/${videoId}/poster.jpg`);
    expect((await probe(storage.pathOf("media", after.poster_path))).width).toBe(640);
    expect((await jobs(videoId)).every((j) => j.status === "succeeded" && j.progress === 100)).toBe(true);
  });

  it("genera la versión 9:16 sin deformar y la registra como variante", async () => {
    await enqueue(videoId, "variant", { aspect: "9:16", mode: "fit" });
    await drain();
    const { rows } = await db.query("select * from public.media_variants where asset_id = $1", [videoId]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ preset: "9x16-fit", aspect_ratio: "9:16", status: "ready", width: 1080, height: 1920, mime_type: "video/mp4" });
    expect(rows[0].storage_path).toBe(`${org}/${brand}/${videoId}/variants/9x16-fit.mp4`);
    const info = await probe(storage.pathOf("media", rows[0].storage_path));
    expect([info.width, info.height]).toEqual([1080, 1920]);
    const usage = await asUser(db, owner, async (q) => (await q("select public.storage_usage($1) as u", [org])).rows[0].u);
    expect(Number(usage.variants_bytes)).toBe(Number(rows[0].size_bytes));
  });

  it("un clip crea un video nuevo vinculado al original y se analiza solo", async () => {
    const jobId = await enqueue(videoId, "clip", { start: 0.5, end: 2, title: "Fragmento para Short" });
    await drain();
    const job = (await db.query("select * from public.media_jobs where id = $1", [jobId])).rows[0];
    expect(job.status).toBe("succeeded");
    const clip = await asset(job.result.asset_id);
    expect(clip).toMatchObject({ kind: "video", status: "ready", source_asset_id: videoId, title: "Fragmento para Short" });
    expect(Number(clip.duration_seconds)).toBeLessThan(1.7);
    expect(clip.poster_path).not.toBeNull();
  });

  it("extrae el audio como un archivo nuevo", async () => {
    const jobId = await enqueue(videoId, "extract_audio", { format: "mp3" });
    await drain();
    const job = (await db.query("select * from public.media_jobs where id = $1", [jobId])).rows[0];
    const audio = await asset(job.result.asset_id);
    expect(audio).toMatchObject({ kind: "audio", status: "ready", mime_type: "audio/mpeg", poster_path: null });
  });

  it("incrusta subtítulos de la misma organización", async () => {
    const srt = join(dir, "subs.srt");
    await writeFile(srt, "1\n00:00:00,000 --> 00:00:02,000\nHola mundo\n");
    const subId = await upload(srt, "subs.srt", "subtitle", "application/x-subrip");
    await drain();
    expect((await asset(subId)).status).toBe("ready");
    await enqueue(videoId, "subtitles", { subtitle_asset_id: subId });
    await drain();
    const { rows } = await db.query("select status, width from public.media_variants where asset_id = $1 and preset like 'subtitled-%'", [videoId]);
    expect(rows[0]).toEqual({ status: "ready", width: 640 });
  });

  it("detecta duplicados y avisa", async () => {
    const dupId = await upload(video, "copia.mp4");
    await drain();
    const dup = await asset(dupId);
    expect(dup.status).toBe("ready");
    expect(dup.metadata.duplicate_of).toEqual([videoId]);
    const { rows } = await db.query("select * from public.notifications where type = 'media.duplicate'");
    expect(rows).toHaveLength(1);
    expect(rows[0].link).toBe(`/library/${dupId}`);
  });

  it("rechaza contenido que no corresponde al tipo, sin reintentar", async () => {
    const fake = join(dir, "fake.mp4");
    await writeFile(fake, "#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\n");
    const id = await upload(fake, "falso.mp4");
    await drain();
    const a = await asset(id);
    expect(a.status).toBe("failed");
    expect(a.error).toMatch(/válido|admitido/);
    const [job] = await jobs(id);
    expect(job).toMatchObject({ status: "failed", attempt: 1 });
    const { rows } = await db.query("select * from public.notifications where type = 'media.job_failed'");
    expect(rows.length).toBeGreaterThan(0);
  });

  it("las operaciones de video no se aplican a otros tipos", async () => {
    const { rows } = await db.query("select id from public.media_assets where kind = 'audio' and status = 'ready' limit 1");
    const jobId = await enqueue(rows[0].id, "variant", { aspect: "1:1", mode: "fill" });
    await drain();
    const job = (await db.query("select * from public.media_jobs where id = $1", [jobId])).rows[0];
    expect(job).toMatchObject({ status: "failed", attempt: 1 });
    expect(job.error).toMatch(/sólo se aplica a videos/);
  });

  it("reintenta errores transitorios con espera y luego marca el fallo", async () => {
    const id = await upload(video, "perdido.mp4");
    await rm(storage.pathOf("media", (await asset(id)).storage_path));
    await processNextJob(ctx);
    let [job] = await jobs(id);
    expect(job).toMatchObject({ status: "queued", attempt: 1 });
    expect(new Date(job.run_at).getTime()).toBeGreaterThan(Date.now() + 20_000);
    expect(await processNextJob(ctx)).toBeNull(); // aún no toca

    for (let i = 0; i < 2; i++) {
      await db.query("update public.media_jobs set run_at = now() where id = $1", [job.id]);
      await processNextJob(ctx);
    }
    [job] = await jobs(id);
    expect(job).toMatchObject({ status: "failed", attempt: 3 });
    expect((await asset(id)).status).toBe("failed");
  });

  it("devuelve a la cola los trabajos de un worker caído", async () => {
    const jobId = await enqueue(videoId, "compress", { crf: 30, max_height: 480 });
    await db.query("update public.media_jobs set status = 'running', attempt = 1, locked_at = now() - interval '4 hours' where id = $1", [jobId]);
    expect(await requeueStaleJobs(db, 180)).toBe(1);
    expect((await db.query("select status from public.media_jobs where id = $1", [jobId])).rows[0].status).toBe("queued");
    await drain();
    const { rows } = await db.query("select status, height from public.media_variants where asset_id = $1 and preset = 'compressed-480p-crf30'", [videoId]);
    expect(rows[0]).toEqual({ status: "ready", height: 360 }); // nunca amplía
  });

  it("limpia subidas abandonadas pasadas 24 h", async () => {
    const r = await asUser(db, owner, async (q) =>
      (await q("select * from public.register_media_upload($1, $2, 'video', 'abandonado.mp4', 'video/mp4', 10, 'abandonado.mp4')", [org, brand])).rows[0],
    );
    const fresh = await asUser(db, owner, async (q) =>
      (await q("select * from public.register_media_upload($1, $2, 'video', 'reciente.mp4', 'video/mp4', 10, 'reciente.mp4')", [org, brand])).rows[0],
    );
    const target = storage.pathOf("media", r.storage_path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, "parcial");
    await db.query("update public.media_assets set created_at = now() - interval '25 hours' where id = $1", [r.asset_id]);
    expect(await cleanupAbandonedUploads(db, (b, p) => storage.remove(b, p))).toBe(1);
    expect(await asset(r.asset_id)).toBeUndefined();
    expect(await stat(target).catch(() => null)).toBeNull();
    expect((await asset(fresh.asset_id)).status).toBe("pending_upload");
  });

  it("respeta la cuota al crear archivos derivados", async () => {
    await db.query("update public.organizations set storage_quota_bytes = 1000 where id = $1", [org]);
    const jobId = await enqueue(videoId, "variant", { aspect: "1:1", mode: "fill" });
    await drain();
    const job = (await db.query("select * from public.media_jobs where id = $1", [jobId])).rows[0];
    expect(job).toMatchObject({ status: "failed" });
    expect(job.error).toMatch(/Cuota/);
    const { rows } = await db.query("select status from public.media_variants where asset_id = $1 and preset = '1x1-fill'", [videoId]);
    expect(rows[0].status).toBe("failed");
  });
});
