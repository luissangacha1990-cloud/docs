import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type pg from "pg";
import { retryDelayMs, type Platform } from "@media-os/core";
import {
  adapterFor,
  PublishError,
  refreshAccessToken,
  TokenCipher,
  YouTubeError,
  type FetchLike,
  type GoogleOAuthConfig,
  type PublisherAdapter,
} from "@media-os/publishing";
import type { StorageAdapter } from "./storage";

export interface PublishContext {
  db: pg.Pool | pg.Client;
  storage: StorageAdapter;
  workerId: string;
  /** `simulate` (defecto) nunca contacta con las redes. `live` publica de verdad. */
  mode: "live" | "simulate";
  cipher: TokenCipher | null;
  google: Pick<GoogleOAuthConfig, "clientId" | "clientSecret"> | null;
  tmpRoot?: string;
  fetchImpl?: FetchLike;
  /** Para pruebas: sustituye el adaptador elegido. */
  adapterOverride?: (platform: Platform) => PublisherAdapter;
  log?: (msg: string, extra?: Record<string, unknown>) => void;
}

interface ClaimedJob {
  id: string;
  organization_id: string;
  target_id: string;
  attempt: number;
  max_attempts: number;
}

interface TargetRow {
  id: string;
  organization_id: string;
  publication_id: string;
  platform: Platform;
  status: string;
  social_account_id: string | null;
  title: string | null;
  description: string | null;
  hashtags: string[];
  settings: Record<string, unknown>;
  media_variant_id: string | null;
  external_id: string | null;
  pub_title: string;
  source_asset_id: string | null;
  brand_audience: string;
  brand_language: string | null;
  automations_paused: boolean;
}

async function claim(db: PublishContext["db"], workerId: string): Promise<ClaimedJob | null> {
  const { rows } = await db.query<ClaimedJob>(
    `with next as (
       select id from public.publication_jobs
        where status = 'queued' and kind = 'publish' and run_at <= now()
        order by run_at, created_at
        for update skip locked
        limit 1
     )
     update public.publication_jobs j
        set status = 'running', locked_at = now(), locked_by = $1, attempt = j.attempt + 1, last_error = null
       from next
      where j.id = next.id
     returning j.id, j.organization_id, j.target_id, j.attempt, j.max_attempts`,
    [workerId],
  );
  return rows[0] ?? null;
}

async function log(
  db: PublishContext["db"],
  t: { organization_id: string; id: string },
  jobId: string | null,
  level: "info" | "warning" | "error",
  event: string,
  message: string,
  payload: Record<string, unknown> = {},
) {
  await db.query(
    `insert into public.publication_logs (organization_id, target_id, job_id, level, event, message, payload)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [t.organization_id, t.id, jobId, level, event, message.slice(0, 2000), payload],
  );
}

async function notify(db: PublishContext["db"], orgId: string, severity: string, title: string, body: string, link: string) {
  await db.query(
    `insert into public.notifications (organization_id, type, severity, title, body, link)
     values ($1, 'publication', $2, $3, $4, $5)`,
    [orgId, severity, title, body.slice(0, 1000), link],
  );
}

/** Devuelve un access token válido, renovándolo y guardándolo cifrado si caduca pronto. */
async function accessTokenFor(ctx: PublishContext, accountId: string): Promise<string> {
  if (!ctx.cipher) throw new PublishError("Falta TOKEN_ENCRYPTION_KEY en el worker", false, true);
  const { rows } = await ctx.db.query<{
    status: string;
    token_expires_at: Date | null;
    access_token_ciphertext: string;
    refresh_token_ciphertext: string | null;
  }>(
    `select s.status, s.token_expires_at, c.access_token_ciphertext, c.refresh_token_ciphertext
       from public.social_accounts s
       join public.social_account_credentials c on c.social_account_id = s.id
      where s.id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row || row.status === "revoked") throw new PublishError("La cuenta está desconectada: vuelve a conectarla", false, true);
  const fresh = row.token_expires_at && row.token_expires_at.getTime() - Date.now() > 2 * 60_000;
  if (fresh) return ctx.cipher.decrypt(row.access_token_ciphertext);
  if (!row.refresh_token_ciphertext) throw new PublishError("La cuenta no tiene token de renovación: reconéctala", false, true);
  if (!ctx.google) throw new PublishError("Faltan GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET en el worker", false, true);
  try {
    const tokens = await refreshAccessToken(ctx.google, ctx.cipher.decrypt(row.refresh_token_ciphertext), ctx.fetchImpl);
    await ctx.db.query(
      `update public.social_account_credentials
          set access_token_ciphertext = $2, key_version = $3, updated_at = now()
        where social_account_id = $1`,
      [accountId, ctx.cipher.encrypt(tokens.accessToken), ctx.cipher.currentVersion],
    );
    await ctx.db.query(
      "update public.social_accounts set token_expires_at = $2, status = 'connected', last_error = null where id = $1",
      [accountId, tokens.expiresAt],
    );
    return tokens.accessToken;
  } catch (e) {
    if (e instanceof YouTubeError && e.reason === "invalid_grant") {
      await ctx.db.query(
        "update public.social_accounts set status = 'expired', last_error = 'Acceso revocado o caducado: reconecta la cuenta' where id = $1",
        [accountId],
      );
      throw new PublishError("El acceso a YouTube caducó o se revocó: reconecta la cuenta", false, true);
    }
    if (e instanceof YouTubeError) throw new PublishError(e.message, e.retryable);
    throw new PublishError(`Error de red al renovar el acceso: ${(e as Error).message}`, true);
  }
}

/**
 * ¿Una subida anterior de este destino quedó a medias? (empezó y no terminó después del
 * último programar/reintentar). Si es así, no se vuelve a subir automáticamente: podría
 * duplicar el video. Un humano lo comprueba y reintenta.
 */
async function interruptedUpload(db: PublishContext["db"], targetId: string): Promise<boolean> {
  const { rows } = await db.query<{ interrupted: boolean }>(
    `select coalesce(
       (select max(created_at) from public.publication_logs where target_id = $1 and event = 'upload_started')
       > coalesce((select max(created_at) from public.publication_logs
                    where target_id = $1 and event in ('scheduled', 'retry_requested', 'publish_failed')), '-infinity'),
       false) as interrupted`,
    [targetId],
  );
  return rows[0]?.interrupted ?? false;
}

/** Procesa como máximo un trabajo de publicación. Devuelve su id o null si no hay ninguno. */
export async function processNextPublication(ctx: PublishContext): Promise<string | null> {
  const job = await claim(ctx.db, ctx.workerId);
  if (!job) return null;
  const { db } = ctx;

  const { rows } = await db.query<TargetRow>(
    `select t.id, t.organization_id, t.publication_id, t.platform, t.status, t.social_account_id, t.title, t.description,
            t.hashtags, t.settings, t.media_variant_id, t.external_id,
            p.title as pub_title, p.source_asset_id,
            b.audience as brand_audience, b.languages[1] as brand_language,
            o.automations_paused
       from public.publication_targets t
       join public.publications p on p.id = t.publication_id
       join public.brands b on b.id = p.brand_id
       join public.organizations o on o.id = t.organization_id
      where t.id = $1`,
    [job.target_id],
  );
  const t = rows[0];
  const link = t ? `/publish/${t.publication_id}` : "/distribution";

  const finishJob = (status: "succeeded" | "failed" | "cancelled", error: string | null = null) =>
    db.query(
      `update public.publication_jobs set status = $2, last_error = $3, finished_at = now(), locked_at = null, locked_by = null
        where id = $1`,
      [job.id, status, error],
    );

  if (!t) {
    await finishJob("cancelled", "Destino inexistente");
    return job.id;
  }

  // Interruptor de emergencia: no publicar nada; reintentar en 5 minutos sin gastar intentos.
  if (t.automations_paused) {
    await db.query(
      `update public.publication_jobs set status = 'queued', attempt = greatest(attempt - 1, 0), run_at = now() + interval '5 minutes',
              locked_at = null, locked_by = null, last_error = 'Automatizaciones en pausa' where id = $1`,
      [job.id],
    );
    ctx.log?.("publication.paused", { job: job.id });
    return job.id;
  }

  // Idempotencia: un destino ya publicado nunca se vuelve a publicar.
  if (t.external_id || t.status === "published") {
    await finishJob("succeeded");
    return job.id;
  }
  if (t.status !== "scheduled" && t.status !== "failed") {
    await finishJob("cancelled", `Estado ${t.status}: no se publica`);
    return job.id;
  }
  if (await interruptedUpload(db, t.id)) {
    const msg = "Una subida anterior se interrumpió. Comprueba en la plataforma si el video ya existe y, si no, reintenta.";
    await db.query("update public.publication_targets set status = 'manual_action_required', last_error = $2 where id = $1", [t.id, msg]);
    await log(db, t, job.id, "warning", "manual_action_required", msg);
    await finishJob("failed", msg);
    await db.query("select app.refresh_publication_status($1)", [t.publication_id]);
    await notify(db, t.organization_id, "warning", "Publicación pendiente de revisar", msg, link);
    return job.id;
  }

  await db.query(
    "update public.publication_targets set status = 'publishing', attempt_count = attempt_count + 1 where id = $1",
    [t.id],
  );
  await db.query("select app.refresh_publication_status($1)", [t.publication_id]);
  await log(db, t, job.id, "info", "publish_started", `Intento ${job.attempt} (${ctx.mode === "live" ? "real" : "simulado"})`);

  const adapter = ctx.adapterOverride?.(t.platform) ?? adapterFor(t.platform, ctx.mode, ctx.fetchImpl);
  let dir: string | null = null;
  try {
    if (!t.source_asset_id) throw new PublishError("La publicación no tiene video", false, true);
    const file = await db.query<{ storage_bucket: string; storage_path: string; mime_type: string; size_bytes: string }>(
      t.media_variant_id
        ? `select storage_bucket, storage_path, mime_type, size_bytes from public.media_variants
            where id = $1 and status = 'ready'`
        : `select storage_bucket, storage_path, mime_type, size_bytes from public.media_assets
            where id = $1 and status = 'ready' and kind = 'video'`,
      [t.media_variant_id ?? t.source_asset_id],
    );
    const f = file.rows[0];
    if (!f) throw new PublishError("El archivo ya no está disponible o no está listo", false, true);

    let accessToken: string | null = null;
    if (adapter.mode === "live") {
      if (!t.social_account_id) throw new PublishError("Elige una cuenta conectada para esta red", false, true);
      accessToken = await accessTokenFor(ctx, t.social_account_id);
    }

    dir = await mkdtemp(join(ctx.tmpRoot ?? tmpdir(), "publish-"));
    const local = join(dir, "video");
    if (adapter.mode === "live") await ctx.storage.download(f.storage_bucket, f.storage_path, local);

    const result = await adapter.publish({
      platform: t.platform,
      title: t.title ?? t.pub_title,
      description: t.description ?? "",
      hashtags: t.hashtags,
      language: t.brand_language,
      madeForKids: t.settings.made_for_kids === true || t.brand_audience === "kids",
      settings: t.settings,
      file: { path: local, sizeBytes: Number(f.size_bytes), mimeType: f.mime_type },
      accessToken,
      onSessionCreated: () => log(db, t, job.id, "info", "upload_started", "Subida iniciada"),
    });

    await db.query(
      `update public.publication_targets
          set status = 'published', external_id = $2, external_url = $3, published_at = now(), last_error = null
        where id = $1`,
      [t.id, result.externalId, result.externalUrl],
    );
    await finishJob("succeeded");
    await log(db, t, job.id, "info", "published", result.simulated ? "Publicación SIMULADA" : "Publicada", {
      simulated: result.simulated,
      url: result.externalUrl,
      ...result.details,
    });
    await db.query("select app.refresh_publication_status($1)", [t.publication_id]);
    await notify(
      db,
      t.organization_id,
      "success",
      result.simulated ? "Publicación simulada completada" : "Publicado en " + t.platform,
      result.simulated ? "Modo simulación: no se envió nada a la red." : (result.externalUrl ?? ""),
      link,
    );
    ctx.log?.("publication.published", { job: job.id, simulated: result.simulated });
  } catch (e) {
    const err = e instanceof PublishError ? e : new PublishError((e as Error).message ?? String(e), true);
    const final = !err.retryable || job.attempt >= job.max_attempts;
    const status = err.needsManualAction ? "manual_action_required" : "failed";
    await db.query("update public.publication_targets set status = $2, last_error = $3 where id = $1", [
      t.id,
      status,
      err.message.slice(0, 2000),
    ]);
    await log(db, t, job.id, final ? "error" : "warning", err.needsManualAction ? "manual_action_required" : "publish_failed", err.message, {
      attempt: job.attempt,
      final,
    });
    if (final) {
      await finishJob("failed", err.message.slice(0, 2000));
      await notify(
        db,
        t.organization_id,
        err.needsManualAction ? "warning" : "error",
        err.needsManualAction ? "Publicación: requiere tu acción" : "Publicación fallida",
        err.message,
        link,
      );
    } else {
      const delaySec = Math.round(retryDelayMs(job.attempt) / 1000);
      await db.query(
        `update public.publication_jobs set status = 'queued', last_error = $2, run_at = now() + make_interval(secs => $3),
                locked_at = null, locked_by = null where id = $1`,
        [job.id, err.message.slice(0, 2000), delaySec],
      );
    }
    await db.query("select app.refresh_publication_status($1)", [t.publication_id]);
    ctx.log?.("publication.failed", { job: job.id, final, error: err.message });
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
  }
  return job.id;
}

/**
 * Trabajos de publicación bloqueados (el worker murió a mitad): no se reintentan solos,
 * porque la subida pudo completarse. Quedan en «Requiere acción manual».
 */
export async function recoverStalePublications(db: PublishContext["db"], staleMinutes = 60): Promise<number> {
  const { rows } = await db.query<{ target_id: string; organization_id: string; id: string }>(
    `update public.publication_jobs
        set status = 'failed', finished_at = now(), locked_at = null, locked_by = null,
            last_error = 'El worker se detuvo durante la publicación'
      where status = 'running' and locked_at < now() - make_interval(mins => $1)
      returning id, target_id, organization_id`,
    [staleMinutes],
  );
  for (const r of rows) {
    const msg = "El worker se detuvo durante la publicación. Comprueba en la plataforma si se publicó y reintenta o márcala.";
    const { rows: pubs } = await db.query<{ publication_id: string }>(
      `update public.publication_targets set status = 'manual_action_required', last_error = $2
        where id = $1 and status = 'publishing' returning publication_id`,
      [r.target_id, msg],
    );
    await log(db, { organization_id: r.organization_id, id: r.target_id }, r.id, "warning", "manual_action_required", msg);
    if (pubs[0]) await db.query("select app.refresh_publication_status($1)", [pubs[0].publication_id]);
  }
  return rows.length;
}
