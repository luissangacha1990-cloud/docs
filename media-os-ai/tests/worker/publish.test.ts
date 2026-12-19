import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PublishError, TokenCipher, type PublisherAdapter, type PublishRequest } from "@media-os/publishing";
import { LocalStorage, processNextPublication, recoverStalePublications, type PublishContext } from "@media-os/worker";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createAuthUser, createTestDatabase } from "../database/helpers";

/** Worker de publicación contra PostgreSQL real, almacenamiento local y adaptadores simulados. */
let db: pg.Client;
let owner: string;
let org: string;
let brand: string;
let asset: string;
let account: string;
let dir: string;
let storage: LocalStorage;
const cipher = new TokenCipher(randomBytes(32).toString("base64"), 1);

function ctx(extra: Partial<PublishContext> = {}): PublishContext {
  return { db, storage, workerId: "test-publisher", mode: "simulate", cipher, google: null, tmpRoot: dir, ...extra };
}

async function scheduledPublication(platform = "youtube", settings: object = { privacy: "private" }) {
  const pub = await asUser(db, owner, async (q) => {
    const { rows } = await q("select public.create_publication($1, $2, 'Episodio', null, $3, null, $4::jsonb) as id", [
      org,
      brand,
      asset,
      JSON.stringify([{ platform, social_account_id: platform === "youtube" ? account : null, title: "Título", description: "Desc", hashtags: ["#uno"], settings }]),
    ]);
    return rows[0].id as string;
  });
  await asUser(db, owner, async (q) => {
    await q("update public.publications set status = 'pending_review' where id = $1", [pub]);
    await q("update public.publications set status = 'approved' where id = $1", [pub]);
    await q("select public.schedule_publication($1)", [pub]);
  });
  const { rows } = await db.query("select id from public.publication_targets where publication_id = $1", [pub]);
  return { pub, target: rows[0].id as string };
}

const target = async (id: string) => (await db.query("select * from public.publication_targets where id = $1", [id])).rows[0];
const job = async (targetId: string) => (await db.query("select * from public.publication_jobs where target_id = $1", [targetId])).rows[0];
const events = async (targetId: string) =>
  (await db.query("select event from public.publication_logs where target_id = $1 order by id", [targetId])).rows.map((r) => r.event);

class FakeLive implements PublisherAdapter {
  readonly mode = "live" as const;
  calls: PublishRequest[] = [];
  constructor(
    readonly platform: "youtube",
    private behavior: (req: PublishRequest) => Promise<void> = async () => {},
  ) {}
  async publish(req: PublishRequest) {
    this.calls.push(req);
    await req.onSessionCreated?.("https://upload.test/s");
    await this.behavior(req);
    const id = `yt-${this.calls.length}-${Math.random().toString(36).slice(2, 8)}`;
    return { externalId: id, externalUrl: `https://www.youtube.com/watch?v=${id}`, simulated: false, details: { bytes: (await readFile(req.file.path)).length } };
  }
}

beforeAll(async () => {
  db = await createTestDatabase();
  owner = await createAuthUser(db, "owner@pub.test");
  org = await asUser(db, owner, async (q) => (await q("select public.create_organization('Pub', 'pub-org') as id")).rows[0].id);
  const b = await db.query("select id from public.brands where organization_id = $1 and slug = 'tuki-studio-ai'", [org]);
  brand = b.rows[0].id;
  dir = await mkdtemp(join(tmpdir(), "publish-test-"));
  storage = new LocalStorage(join(dir, "storage"));
  const path = `${org}/${brand}/a/video.mp4`;
  await mkdir(dirname(join(dir, "storage", "media", path)), { recursive: true });
  await writeFile(join(dir, "storage", "media", path), Buffer.alloc(2048, 7));
  const a = await db.query(
    `insert into public.media_assets (organization_id, brand_id, kind, status, storage_path, original_filename, mime_type, size_bytes)
     values ($1, $2, 'video', 'ready', $3, 'video.mp4', 'video/mp4', 2048) returning id`,
    [org, brand, path],
  );
  asset = a.rows[0].id;
  account = await asUser(db, owner, async (q) =>
    (
      await q(
        `select public.connect_social_account($1, $2, 'youtube', 'UCtuki', 'Tuki', null, null, '{}', now() + interval '1 hour', $3, $4, 1) as id`,
        [org, brand, cipher.encrypt("access-ok"), cipher.encrypt("refresh-ok")],
      )
    ).rows[0].id,
  );
});

afterAll(async () => {
  await db?.end();
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe("worker de publicación", () => {
  it("en modo simulación publica sin contactar con la red y lo deja registrado", async () => {
    const { pub, target: t } = await scheduledPublication();
    expect(await processNextPublication(ctx())).toBeTruthy();
    const row = await target(t);
    expect(row.status).toBe("published");
    expect(row.external_id).toMatch(/^simulated-youtube-/);
    expect((await job(t)).status).toBe("succeeded");
    expect(await events(t)).toEqual(["scheduled", "publish_started", "published"]);
    const p = await db.query("select status from public.publications where id = $1", [pub]);
    expect(p.rows[0].status).toBe("published");
    const n = await db.query("select title from public.notifications where organization_id = $1 and type = 'publication'", [org]);
    expect(n.rows.map((r) => r.title)).toContain("Publicación simulada completada");
    expect(await processNextPublication(ctx())).toBeNull();
  });

  it("modo live: descifra el token, descarga el archivo y marca la marca infantil como made-for-kids", async () => {
    const { target: t } = await scheduledPublication();
    const fake = new FakeLive("youtube");
    await processNextPublication(ctx({ mode: "live", adapterOverride: () => fake }));
    expect(fake.calls[0]).toMatchObject({ accessToken: "access-ok", madeForKids: true, title: "Título", hashtags: ["#uno"] });
    const row = await target(t);
    expect(row.status).toBe("published");
    expect(row.external_id).toMatch(/^yt-1-/);
    expect(await events(t)).toEqual(["scheduled", "publish_started", "upload_started", "published"]);
  });

  it("un error temporal se reintenta con espera; uno definitivo pide acción manual", async () => {
    const { target: t } = await scheduledPublication();
    const flaky = new FakeLive("youtube", async () => {
      throw new PublishError("503 de YouTube", true);
    });
    await processNextPublication(ctx({ mode: "live", adapterOverride: () => flaky }));
    let j = await job(t);
    expect(j.status).toBe("queued");
    expect(new Date(j.run_at).getTime()).toBeGreaterThan(Date.now() + 30_000);
    expect((await target(t)).status).toBe("failed");

    await db.query("update public.publication_jobs set run_at = now() where id = $1", [j.id]);
    const quota = new FakeLive("youtube", async () => {
      throw new PublishError("quotaExceeded", false, true);
    });
    await processNextPublication(ctx({ mode: "live", adapterOverride: () => quota }));
    j = await job(t);
    expect(j.status).toBe("failed");
    expect((await target(t)).status).toBe("manual_action_required");
  });

  it("no vuelve a subir si una subida anterior quedó a medias", async () => {
    const { target: t } = await scheduledPublication();
    await db.query(
      "insert into public.publication_logs (organization_id, target_id, event, message) values ($1, $2, 'upload_started', 'x')",
      [org, t],
    );
    const fake = new FakeLive("youtube");
    await processNextPublication(ctx({ mode: "live", adapterOverride: () => fake }));
    expect(fake.calls).toHaveLength(0);
    expect((await target(t)).status).toBe("manual_action_required");

    // Tras comprobarlo, el humano reintenta y entonces sí se sube.
    await asUser(db, owner, (q) => q("select public.retry_publication_target($1)", [t]));
    await processNextPublication(ctx({ mode: "live", adapterOverride: () => fake }));
    expect(fake.calls).toHaveLength(1);
    expect((await target(t)).last_error).toBeNull();
    expect((await target(t)).status).toBe("published");
  });

  it("el interruptor de emergencia aplaza sin gastar intentos", async () => {
    const { target: t } = await scheduledPublication();
    await db.query("update public.organizations set automations_paused = true where id = $1", [org]);
    await processNextPublication(ctx());
    const j = await job(t);
    expect(j).toMatchObject({ status: "queued", attempt: 0 });
    expect((await target(t)).status).toBe("scheduled");
    await db.query("update public.organizations set automations_paused = false where id = $1", [org]);
    await db.query("update public.publication_jobs set run_at = now() where id = $1", [j.id]);
    await processNextPublication(ctx());
    expect((await target(t)).status).toBe("published");
  });

  it("TikTok en modo live queda como publicación asistida", async () => {
    const { target: t } = await scheduledPublication("tiktok", {});
    await processNextPublication(ctx({ mode: "live" }));
    const row = await target(t);
    expect(row.status).toBe("manual_action_required");
    expect(row.last_error).toMatch(/asistida/);
  });

  it("renueva un token caducado y lo guarda cifrado", async () => {
    await db.query("update public.social_accounts set token_expires_at = now() - interval '1 minute' where id = $1", [account]);
    const { target: t } = await scheduledPublication();
    const fake = new FakeLive("youtube");
    const fetchImpl = (async () => Response.json({ access_token: "access-new", expires_in: 3600 })) as typeof fetch;
    await processNextPublication(
      ctx({ mode: "live", adapterOverride: () => fake, google: { clientId: "c", clientSecret: "s" }, fetchImpl }),
    );
    expect(fake.calls[0]!.accessToken).toBe("access-new");
    const c = await db.query("select access_token_ciphertext from public.social_account_credentials where social_account_id = $1", [account]);
    expect(cipher.decrypt(c.rows[0].access_token_ciphertext)).toBe("access-new");
    expect((await target(t)).status).toBe("published");
  });

  it("un token revocado marca la cuenta como caducada", async () => {
    await db.query("update public.social_accounts set token_expires_at = now() - interval '1 minute' where id = $1", [account]);
    const { target: t } = await scheduledPublication();
    const fetchImpl = (async () =>
      Response.json({ error: "invalid_grant", error_description: "revoked" }, { status: 400 })) as typeof fetch;
    await processNextPublication(
      ctx({ mode: "live", adapterOverride: () => new FakeLive("youtube"), google: { clientId: "c", clientSecret: "s" }, fetchImpl }),
    );
    expect((await target(t)).status).toBe("manual_action_required");
    const s = await db.query("select status from public.social_accounts where id = $1", [account]);
    expect(s.rows[0].status).toBe("expired");
  });

  it("un trabajo abandonado a mitad queda para revisión, no se reintenta solo", async () => {
    const { target: t } = await scheduledPublication();
    await db.query("update public.publication_targets set status = 'publishing' where id = $1", [t]);
    await db.query(
      "update public.publication_jobs set status = 'running', locked_at = now() - interval '2 hours', attempt = 1 where target_id = $1",
      [t],
    );
    expect(await recoverStalePublications(db, 60)).toBe(1);
    expect((await target(t)).status).toBe("manual_action_required");
    expect((await job(t)).status).toBe("failed");
  });
});
