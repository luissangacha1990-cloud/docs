import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createAuthUser, createTestDatabase } from "./helpers";

let db: pg.Client;
let owner: string;
let editor: string;
let approver: string;
let analyst: string;
let outsider: string;
let org: string;
let brand: string;
let otherBrand: string;
let asset: string;

const CT = "v1.aaa.bbb.ccc";

async function connectYoutube(user: string, externalId = "UC123", refresh: string | null = CT) {
  return asUser(db, user, async (q) => {
    const { rows } = await q(
      `select public.connect_social_account($1, $2, 'youtube', $3, 'Canal', '@canal', null,
              array['youtube.upload'], now() + interval '1 hour', $4, $5, 1) as id`,
      [org, brand, externalId, CT, refresh],
    );
    return rows[0].id as string;
  });
}

async function createPublication(user: string, targets: unknown[], assetId: string | null = asset) {
  return asUser(db, user, async (q) => {
    const { rows } = await q(
      "select public.create_publication($1, $2, 'Mi video', null, $3, now() + interval '1 day', $4::jsonb) as id",
      [org, brand, assetId, JSON.stringify(targets)],
    );
    return rows[0].id as string;
  });
}

const setStatus = (user: string, pub: string, status: string) =>
  asUser(db, user, (q) => q("update public.publications set status = $2 where id = $1", [pub, status]));

beforeAll(async () => {
  db = await createTestDatabase();
  owner = await createAuthUser(db, "owner@dist.test");
  editor = await createAuthUser(db, "editor@dist.test");
  approver = await createAuthUser(db, "approver@dist.test");
  analyst = await createAuthUser(db, "analyst@dist.test");
  outsider = await createAuthUser(db, "outsider@dist.test");
  org = await asUser(db, owner, async (q) => {
    const { rows } = await q("select public.create_organization('Dist', 'dist-org') as id");
    return rows[0].id as string;
  });
  await asUser(db, outsider, (q) => q("select public.create_organization('Otra', 'otra-dist')"));
  await asUser(db, owner, (q) =>
    q(
      `insert into public.memberships (organization_id, user_id, role)
       values ($1, $2, 'editor'), ($1, $3, 'approver'), ($1, $4, 'analyst')`,
      [org, editor, approver, analyst],
    ),
  );
  const { rows } = await db.query("select id, slug from public.brands where organization_id = $1 order by position", [org]);
  brand = rows[0].id;
  otherBrand = rows[1].id;
  const a = await db.query(
    `insert into public.media_assets (organization_id, brand_id, kind, status, storage_path, original_filename, mime_type, size_bytes)
     values ($1, $2, 'video', 'ready', 'o/b/a/v.mp4', 'v.mp4', 'video/mp4', 1000) returning id`,
    [org, brand],
  );
  asset = a.rows[0].id;
});

afterAll(async () => {
  await db?.end();
});

describe("cuentas sociales", () => {
  it("el propietario conecta una cuenta con tokens cifrados", async () => {
    const id = await connectYoutube(owner);
    const { rows } = await db.query(
      "select s.status, c.access_token_ciphertext from public.social_accounts s join public.social_account_credentials c on c.social_account_id = s.id where s.id = $1",
      [id],
    );
    expect(rows[0]).toEqual({ status: "connected", access_token_ciphertext: CT });
  });

  it("rechaza tokens sin cifrar y roles sin permiso", async () => {
    await expect(
      asUser(db, owner, (q) =>
        q(
          `select public.connect_social_account($1, $2, 'youtube', 'UCx', null, null, null, null, null, 'ya29.plain', null, 1)`,
          [org, brand],
        ),
      ),
    ).rejects.toThrow(/cifrado/);
    await expect(connectYoutube(editor, "UC999")).rejects.toThrow(/propietario o administrador/);
  });

  it("reconectar sin refresh token conserva el anterior", async () => {
    const id = await connectYoutube(owner, "UC123", null);
    const { rows } = await db.query(
      "select s.status, c.refresh_token_ciphertext from public.social_accounts s join public.social_account_credentials c on c.social_account_id = s.id where s.id = $1",
      [id],
    );
    expect(rows[0]).toEqual({ status: "connected", refresh_token_ciphertext: CT });
  });

  it("sin ningún refresh token queda en error", async () => {
    const id = await connectYoutube(owner, "UC-NOREFRESH", null);
    const { rows } = await db.query("select status from public.social_accounts where id = $1", [id]);
    expect(rows[0].status).toBe("error");
  });

  it("nadie autenticado lee las credenciales", async () => {
    await expect(asUser(db, owner, (q) => q("select * from public.social_account_credentials"))).rejects.toThrow(
      /permission denied/,
    );
  });

  it("desconectar borra credenciales y devuelve los tokens para revocarlos", async () => {
    const id = await connectYoutube(owner, "UC-DISC");
    await expect(asUser(db, editor, (q) => q("select public.disconnect_social_account($1)", [id]))).rejects.toThrow(
      /sin permiso/,
    );
    const tokens = await asUser(db, owner, async (q) => {
      const { rows } = await q("select public.disconnect_social_account($1) as t", [id]);
      return rows[0].t;
    });
    expect(tokens).toEqual({ access: CT, refresh: CT });
    const { rows } = await db.query(
      "select status, (select count(*)::int from public.social_account_credentials where social_account_id = $1) as creds from public.social_accounts where id = $1",
      [id],
    );
    expect(rows[0]).toEqual({ status: "revoked", creds: 0 });
  });
});

describe("flujo de publicación", () => {
  let account: string;
  let pub: string;

  beforeAll(async () => {
    account = await connectYoutube(owner, "UC123");
  });

  it("un editor crea una publicación con destinos", async () => {
    pub = await createPublication(editor, [
      { platform: "youtube", social_account_id: account, title: "T", description: "D", hashtags: ["#a", "b"], settings: { privacy: "private" } },
      { platform: "tiktok", title: "T2" },
    ]);
    const { rows } = await db.query("select platform, status, hashtags from public.publication_targets where publication_id = $1 order by platform", [pub]);
    expect(rows).toEqual([
      { platform: "tiktok", status: "draft", hashtags: [] },
      { platform: "youtube", status: "draft", hashtags: ["#a", "b"] },
    ]);
  });

  it("valida archivo, marca y cuenta", async () => {
    await expect(createPublication(analyst, [{ platform: "youtube" }])).rejects.toThrow(/row-level security/);
    await expect(createPublication(editor, [])).rejects.toThrow(/al menos una red/);
    await expect(createPublication(editor, [{ platform: "instagram", social_account_id: account }])).rejects.toThrow(
      /no corresponde/,
    );
    const other = await db.query(
      `insert into public.media_assets (organization_id, brand_id, kind, status, storage_path, original_filename, mime_type, size_bytes)
       values ($1, $2, 'video', 'ready', 'o/b/x/v.mp4', 'v.mp4', 'video/mp4', 1) returning id`,
      [org, otherBrand],
    );
    await expect(createPublication(editor, [{ platform: "youtube" }], other.rows[0].id)).rejects.toThrow(/otra marca/);
  });

  it("aplica el grafo de transiciones", async () => {
    await expect(setStatus(editor, pub, "approved")).rejects.toThrow(/no permite aprobar/);
    await expect(setStatus(owner, pub, "published")).rejects.toThrow(/motor de publicación/);
    await setStatus(editor, pub, "pending_review");
    await expect(setStatus(editor, pub, "processing")).rejects.toThrow(/Transición no permitida/);
  });

  it("no se programa sin aprobar; el editor no puede programar", async () => {
    await expect(asUser(db, approver, (q) => q("select public.schedule_publication($1)", [pub]))).rejects.toThrow(
      /aprobadas/,
    );
    await setStatus(approver, pub, "approved");
    await expect(asUser(db, editor, (q) => q("select public.schedule_publication($1)", [pub]))).rejects.toThrow(
      /sin permiso/,
    );
  });

  it("programar crea un trabajo por destino y reprogramar no los duplica", async () => {
    await asUser(db, approver, (q) => q("select public.schedule_publication($1, now() + interval '2 hours')", [pub]));
    await asUser(db, approver, (q) => q("select public.schedule_publication($1, now() + interval '3 hours')", [pub]));
    const { rows } = await db.query(
      `select count(*)::int as jobs, bool_and(j.status = 'queued') as queued, bool_and(t.status = 'scheduled') as scheduled,
              (select status from public.publications where id = $1) as pub_status,
              (select approved_by from public.publications where id = $1) = $2 as approved_by_ok
         from public.publication_jobs j join public.publication_targets t on t.id = j.target_id
        where t.publication_id = $1`,
      [pub, approver],
    );
    expect(rows[0]).toEqual({ jobs: 2, queued: true, scheduled: true, pub_status: "scheduled", approved_by_ok: true });
  });

  it("un destino programado no se edita ni se tocan campos del motor", async () => {
    await expect(
      asUser(db, editor, (q) => q("update public.publication_targets set title = 'cambio' where publication_id = $1", [pub])),
    ).rejects.toThrow(/cancélalo/);
    const draft = await createPublication(owner, [{ platform: "youtube", title: "Z" }]);
    await expect(
      asUser(db, owner, (q) =>
        q("update public.publication_targets set external_url = 'https://falso' where publication_id = $1", [draft]),
      ),
    ).rejects.toThrow(/reservados/);
  });

  it("el motor publica, el estado se agrega y el manual se marca a mano", async () => {
    const { rows } = await db.query("select id, platform from public.publication_targets where publication_id = $1", [pub]);
    const yt = rows.find((r) => r.platform === "youtube")!.id;
    const tk = rows.find((r) => r.platform === "tiktok")!.id;
    // Contexto de confianza (worker): conexión directa.
    await db.query("update public.publication_targets set status = 'publishing' where id = $1", [yt]);
    await db.query(
      "update public.publication_targets set status = 'published', external_id = 'vid1', external_url = 'https://www.youtube.com/watch?v=vid1', published_at = now() where id = $1",
      [yt],
    );
    await db.query("update public.publication_targets set status = 'publishing' where id = $1", [tk]);
    await db.query("update public.publication_targets set status = 'manual_action_required' where id = $1", [tk]);
    await db.query("select app.refresh_publication_status($1)", [pub]);
    let s = await db.query("select status from public.publications where id = $1", [pub]);
    expect(s.rows[0].status).toBe("manual_action_required");

    await expect(asUser(db, analyst, (q) => q("select public.mark_target_published($1, null)", [tk]))).rejects.toThrow(
      /sin permiso/,
    );
    await expect(
      asUser(db, editor, (q) => q("select public.mark_target_published($1, 'http://inseguro')", [tk])),
    ).rejects.toThrow(/https/);
    await asUser(db, editor, (q) => q("select public.mark_target_published($1, 'https://www.tiktok.com/@x/video/1')", [tk]));
    s = await db.query("select status from public.publications where id = $1", [pub]);
    expect(s.rows[0].status).toBe("published");
  });

  it("cancelar detiene los trabajos en cola", async () => {
    const p2 = await createPublication(owner, [{ platform: "youtube", social_account_id: account, title: "X" }]);
    await setStatus(owner, p2, "pending_review");
    await setStatus(owner, p2, "approved");
    await asUser(db, owner, (q) => q("select public.schedule_publication($1)", [p2]));
    await asUser(db, editor, (q) => q("select public.cancel_publication($1)", [p2]));
    const { rows } = await db.query(
      `select p.status as pub, t.status as target, j.status as job
         from public.publications p join public.publication_targets t on t.publication_id = p.id
         join public.publication_jobs j on j.target_id = t.id where p.id = $1`,
      [p2],
    );
    expect(rows[0]).toEqual({ pub: "cancelled", target: "cancelled", job: "cancelled" });
  });

  it("reintentar reactiva el mismo trabajo", async () => {
    const p3 = await createPublication(owner, [{ platform: "youtube", social_account_id: account, title: "R" }]);
    await setStatus(owner, p3, "pending_review");
    await setStatus(owner, p3, "approved");
    await asUser(db, owner, (q) => q("select public.schedule_publication($1)", [p3]));
    const t = await db.query("select id from public.publication_targets where publication_id = $1", [p3]);
    const target = t.rows[0].id;
    await db.query("update public.publication_targets set status = 'publishing' where id = $1", [target]);
    await db.query("update public.publication_targets set status = 'failed', last_error = 'x' where id = $1", [target]);
    await db.query("update public.publication_jobs set status = 'failed', attempt = 5 where target_id = $1", [target]);
    await expect(asUser(db, editor, (q) => q("select public.retry_publication_target($1)", [target]))).rejects.toThrow(
      /sin permiso/,
    );
    await asUser(db, approver, (q) => q("select public.retry_publication_target($1)", [target]));
    const { rows } = await db.query(
      "select count(*)::int as n, max(attempt) as attempt, max(status) as status from public.publication_jobs where target_id = $1",
      [target],
    );
    expect(rows[0]).toEqual({ n: 1, attempt: 0, status: "queued" });
  });

  it("otra organización no ve nada ni puede programar", async () => {
    const seen = await asUser(db, outsider, async (q) => {
      const { rows } = await q("select count(*)::int as n from public.publications where organization_id = $1", [org]);
      return rows[0].n;
    });
    expect(seen).toBe(0);
    await expect(asUser(db, outsider, (q) => q("select public.schedule_publication($1)", [pub]))).rejects.toThrow(
      /sin permiso/,
    );
  });
});
