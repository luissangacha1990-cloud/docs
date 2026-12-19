import type pg from "pg";
import type { MediaJobKind } from "@media-os/core";

export interface MediaJob {
  id: string;
  organization_id: string;
  asset_id: string;
  kind: MediaJobKind;
  params: Record<string, unknown>;
  attempt: number;
  max_attempts: number;
  requested_by: string | null;
}

/**
 * Toma el siguiente trabajo pendiente. `FOR UPDATE SKIP LOCKED` permite varios workers
 * en paralelo sin que dos procesen el mismo trabajo.
 */
export async function claimNextJob(db: pg.Pool | pg.Client, workerId: string): Promise<MediaJob | null> {
  const { rows } = await db.query<MediaJob>(
    `with next as (
       select id from public.media_jobs
        where status = 'queued' and run_at <= now()
        order by run_at, created_at
        for update skip locked
        limit 1
     )
     update public.media_jobs j
        set status = 'running', locked_at = now(), locked_by = $1, attempt = j.attempt + 1,
            started_at = coalesce(j.started_at, now()), progress = 0, error = null
       from next
      where j.id = next.id
     returning j.id, j.organization_id, j.asset_id, j.kind, j.params, j.attempt, j.max_attempts, j.requested_by`,
    [workerId],
  );
  return rows[0] ?? null;
}

/** Devuelve a la cola los trabajos cuyo worker murió (bloqueo más antiguo que `staleMinutes`). */
export async function requeueStaleJobs(db: pg.Pool | pg.Client, staleMinutes: number): Promise<number> {
  const { rowCount } = await db.query(
    `update public.media_jobs
        set status = case when attempt >= max_attempts then 'failed' else 'queued' end,
            finished_at = case when attempt >= max_attempts then now() else null end,
            error = 'El worker dejó de responder', locked_at = null, locked_by = null
      where status = 'running' and locked_at < now() - make_interval(mins => $1)`,
    [staleMinutes],
  );
  return rowCount ?? 0;
}

export async function setProgress(db: pg.Pool | pg.Client, jobId: string, progress: number): Promise<void> {
  await db.query("update public.media_jobs set progress = $2 where id = $1 and status = 'running'", [jobId, progress]);
}

export async function completeJob(db: pg.Pool | pg.Client, jobId: string, result: Record<string, unknown>): Promise<void> {
  await db.query(
    `update public.media_jobs set status = 'succeeded', progress = 100, result = $2, finished_at = now(),
            locked_at = null, locked_by = null, error = null
      where id = $1`,
    [jobId, result],
  );
}

/** Espera antes de reintentar: 30 s, 2 min, 8 min… (máx. 1 h). */
export function retryDelaySeconds(attempt: number): number {
  return Math.min(3600, 30 * 4 ** Math.max(0, attempt - 1));
}

/** Registra el fallo. Devuelve true si el trabajo quedó definitivamente fallido. */
export async function failJob(
  db: pg.Pool | pg.Client,
  job: MediaJob,
  message: string,
  retryable: boolean,
): Promise<boolean> {
  const final = !retryable || job.attempt >= job.max_attempts;
  await db.query(
    `update public.media_jobs
        set status = $2, error = $3, locked_at = null, locked_by = null,
            run_at = case when $2 = 'queued' then now() + make_interval(secs => $4) else run_at end,
            finished_at = case when $2 = 'failed' then now() else null end
      where id = $1`,
    [job.id, final ? "failed" : "queued", message.slice(0, 2000), retryDelaySeconds(job.attempt)],
  );
  return final;
}

/**
 * Subidas registradas y nunca completadas (el usuario cerró la pestaña, falló la red…):
 * se borra el objeto, si llegó a subirse, y el registro, para que no ocupen cuota.
 */
export async function cleanupAbandonedUploads(
  db: pg.Pool | pg.Client,
  remove: (bucket: string, paths: string[]) => Promise<void>,
  olderThanHours = 24,
): Promise<number> {
  const { rows } = await db.query<{ id: string; storage_bucket: string; storage_path: string }>(
    `select id, storage_bucket, storage_path from public.media_assets
      where status = 'pending_upload' and created_at < now() - make_interval(hours => $1)
      order by created_at limit 100`,
    [olderThanHours],
  );
  let removed = 0;
  for (const row of rows) {
    try {
      await remove(row.storage_bucket, [row.storage_path]);
      await db.query("delete from public.media_assets where id = $1 and status = 'pending_upload'", [row.id]);
      removed++;
    } catch {
      // se reintentará en la siguiente pasada
    }
  }
  return removed;
}
