import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createAuthUser, createTestDatabase } from "./helpers";

let db: pg.Client;
let owner: string; // propietario de la organización A
let outsider: string; // propietario de la organización B
let editor: string;
let approver: string;
let analyst: string;
let orgA: string;
let orgB: string;
let brandA: string;

beforeAll(async () => {
  db = await createTestDatabase();
  owner = await createAuthUser(db, "owner@a.test");
  outsider = await createAuthUser(db, "owner@b.test");
  editor = await createAuthUser(db, "editor@a.test");
  approver = await createAuthUser(db, "approver@a.test");
  analyst = await createAuthUser(db, "analyst@a.test");

  orgA = await asUser(db, owner, async (q) => {
    const { rows } = await q("select public.create_organization('Media Group A', 'media-group-a') as id");
    return rows[0].id as string;
  });
  orgB = await asUser(db, outsider, async (q) => {
    const { rows } = await q("select public.create_organization('Org B', 'org-b', 'America/Bogota') as id");
    return rows[0].id as string;
  });
  await asUser(db, owner, async (q) => {
    await q(
      `insert into public.memberships (organization_id, user_id, role)
       values ($1, $2, 'editor'), ($1, $3, 'approver'), ($1, $4, 'analyst')`,
      [orgA, editor, approver, analyst],
    );
  });
  const { rows } = await db.query("select id from public.brands where organization_id = $1 and slug = 'dossier-magnate'", [orgA]);
  brandA = rows[0].id;
});

afterAll(async () => {
  await db?.end();
});

describe("arranque de organización", () => {
  it("crea el perfil público al registrar un usuario en auth", async () => {
    const { rows } = await db.query("select email, full_name from public.users where id = $1", [owner]);
    expect(rows[0]).toEqual({ email: "owner@a.test", full_name: "owner" });
  });

  it("crea las 6 marcas iniciales con perfil y al propietario", async () => {
    const brands = await asUser(db, owner, async (q) =>
      (await q("select slug, status, audience from public.brands where organization_id = $1 order by position", [orgA])).rows,
    );
    expect(brands.map((b) => b.slug)).toEqual([
      "dossier-magnate", "tuki-studio-ai", "sound-legacy", "marca-4", "marca-5", "marca-6",
    ]);
    expect(brands.filter((b) => b.status === "active")).toHaveLength(3);
    expect(brands.filter((b) => b.status === "pending_setup")).toHaveLength(3);
    expect(brands.find((b) => b.slug === "tuki-studio-ai")?.audience).toBe("kids");

    const { rows: profiles } = await db.query("select count(*)::int as n from public.brand_profiles where organization_id = $1", [orgA]);
    expect(profiles[0].n).toBe(6);
    const { rows: m } = await db.query("select role from public.memberships where organization_id = $1 and user_id = $2", [orgA, owner]);
    expect(m[0].role).toBe("owner");
  });

  it("aplica la zona horaria America/Guayaquil por defecto", async () => {
    const { rows } = await db.query("select timezone, autonomy_level, automations_paused from public.organizations where id = $1", [orgA]);
    expect(rows[0]).toEqual({ timezone: "America/Guayaquil", autonomy_level: "assisted", automations_paused: false });
  });

  it("impide crear una segunda organización en la etapa privada", async () => {
    await expect(
      asUser(db, owner, (q) => q("select public.create_organization('Otra', 'otra')")),
    ).rejects.toThrow(/Ya perteneces/);
  });

  it("rechaza crear organización sin sesión", async () => {
    await expect(
      asUser(db, null, (q) => q("select public.create_organization('X', 'x')"), "anon"),
    ).rejects.toThrow(/permission denied/);
  });

  it("rechaza zonas horarias inválidas", async () => {
    await expect(
      asUser(db, owner, (q) => q("update public.organizations set timezone = 'Mars/Olympus' where id = $1", [orgA])),
    ).rejects.toThrow(/Zona horaria no válida/);
  });
});

describe("aislamiento entre organizaciones", () => {
  it("un usuario sólo ve las marcas de su organización", async () => {
    const rows = await asUser(db, outsider, async (q) => (await q("select organization_id from public.brands")).rows);
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => r.organization_id === orgB)).toBe(true);
  });

  it("no puede leer ni modificar datos de otra organización", async () => {
    const seen = await asUser(db, outsider, async (q) => (await q("select * from public.organizations where id = $1", [orgA])).rows);
    expect(seen).toHaveLength(0);
    const updated = await asUser(db, outsider, async (q) =>
      (await q("update public.brands set name = 'hack' where id = $1", [brandA])).rowCount,
    );
    expect(updated).toBe(0);
  });

  it("no puede insertar marcas en otra organización", async () => {
    await expect(
      asUser(db, outsider, (q) =>
        q("insert into public.brands (organization_id, slug, name) values ($1, 'intrusa', 'Intrusa')", [orgA]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("las claves foráneas compuestas impiden mezclar organizaciones", async () => {
    await expect(
      db.query(
        "insert into public.publications (organization_id, brand_id, title) values ($1, $2, 'cruzada')",
        [orgB, brandA],
      ),
    ).rejects.toThrow(/foreign key/);
  });

  it("el rol anon no tiene acceso a ninguna tabla", async () => {
    await expect(asUser(db, null, (q) => q("select * from public.brands"), "anon")).rejects.toThrow(/permission denied/);
    await expect(asUser(db, null, (q) => q("select * from public.users"), "anon")).rejects.toThrow(/permission denied/);
  });

  it("dashboard_metrics no filtra datos de otra organización", async () => {
    const mine = await asUser(db, owner, async (q) => (await q("select public.dashboard_metrics($1) as m", [orgA])).rows[0].m);
    expect(mine).toMatchObject({ active_brands: 3, pending_setup_brands: 3, scheduled: 0, failed: 0 });
    const foreign = await asUser(db, outsider, async (q) => (await q("select public.dashboard_metrics($1) as m", [orgA])).rows[0].m);
    expect(foreign).toMatchObject({ active_brands: 0, pending_setup_brands: 0 });
  });
});

describe("roles y permisos", () => {
  it("el editor puede leer marcas pero no modificarlas", async () => {
    const count = await asUser(db, editor, async (q) => (await q("select count(*)::int as n from public.brands")).rows[0].n);
    expect(count).toBe(6);
    const updated = await asUser(db, editor, async (q) =>
      (await q("update public.brands set name = 'Cambio' where id = $1", [brandA])).rowCount,
    );
    expect(updated).toBe(0);
  });

  it("sólo propietario y administrador crean marcas", async () => {
    await expect(
      asUser(db, editor, (q) => q("select public.create_brand($1, 'Nueva', 'nueva')", [orgA])),
    ).rejects.toThrow(/row-level security/);
    const id = await asUser(db, owner, async (q) =>
      (await q("select public.create_brand($1, 'Marca Siete', 'marca-siete', 'Pruebas') as id", [orgA])).rows[0].id,
    );
    const { rows } = await db.query("select b.status, b.position, p.brand_id from public.brands b join public.brand_profiles p on p.brand_id = b.id where b.id = $1", [id]);
    expect(rows[0]).toMatchObject({ status: "pending_setup", position: 7 });
  });

  it("el editor no puede autoaprobar una publicación; el aprobador sí", async () => {
    const pubId = await asUser(db, editor, async (q) =>
      (await q("insert into public.publications (organization_id, brand_id, title, status) values ($1, $2, 'Episodio 1', 'pending_review') returning id", [orgA, brandA])).rows[0].id,
    );
    await expect(
      asUser(db, editor, (q) => q("update public.publications set status = 'approved' where id = $1", [pubId])),
    ).rejects.toThrow(/no permite aprobar/);

    await asUser(db, approver, (q) => q("update public.publications set status = 'approved' where id = $1", [pubId]));
    const { rows } = await db.query("select status, approved_by, approved_at from public.publications where id = $1", [pubId]);
    expect(rows[0].status).toBe("approved");
    expect(rows[0].approved_by).toBe(approver);
    expect(rows[0].approved_at).not.toBeNull();
  });

  it("ningún usuario puede marcar una publicación como publicada (sólo el motor)", async () => {
    const pubId = await asUser(db, owner, async (q) =>
      (await q("insert into public.publications (organization_id, brand_id, title) values ($1, $2, 'Episodio 2') returning id", [orgA, brandA])).rows[0].id,
    );
    await expect(
      asUser(db, owner, (q) => q("update public.publications set status = 'published' where id = $1", [pubId])),
    ).rejects.toThrow(/motor de publicación/);
  });

  it("el analista ve finanzas pero no puede registrarlas", async () => {
    await asUser(db, owner, (q) =>
      q("insert into public.revenue_records (organization_id, category, amount, occurred_on) values ($1, 'ads', 10, current_date)", [orgA]),
    );
    const n = await asUser(db, analyst, async (q) => (await q("select count(*)::int as n from public.revenue_records")).rows[0].n);
    expect(n).toBe(1);
    await expect(
      asUser(db, analyst, (q) =>
        q("insert into public.revenue_records (organization_id, category, amount, occurred_on) values ($1, 'ads', 5, current_date)", [orgA]),
      ),
    ).rejects.toThrow(/row-level security/);
    const editorSees = await asUser(db, editor, async (q) => (await q("select count(*)::int as n from public.revenue_records")).rows[0].n);
    expect(editorSees).toBe(0);
  });

  it("debe quedar al menos un propietario", async () => {
    await expect(
      asUser(db, owner, (q) => q("delete from public.memberships where organization_id = $1 and user_id = $2", [orgA, owner])),
    ).rejects.toThrow(/al menos un propietario/);
  });

  it("el usuario no puede cambiar el plan ni el slug de la organización", async () => {
    await expect(
      asUser(db, owner, (q) => q("update public.organizations set plan = 'enterprise' where id = $1", [orgA])),
    ).rejects.toThrow(/plan/);
    await expect(
      asUser(db, owner, (q) => q("update public.organizations set slug = 'otro' where id = $1", [orgA])),
    ).rejects.toThrow(/slug/);
  });

  it("el interruptor de emergencia registra quién y cuándo", async () => {
    await asUser(db, owner, (q) => q("update public.organizations set automations_paused = true where id = $1", [orgA]));
    const { rows } = await db.query("select automations_paused_by, automations_paused_at from public.organizations where id = $1", [orgA]);
    expect(rows[0].automations_paused_by).toBe(owner);
    expect(rows[0].automations_paused_at).not.toBeNull();
    await asUser(db, owner, (q) => q("update public.organizations set automations_paused = false where id = $1", [orgA]));
  });

  it("el editor no puede cambiar la configuración de la organización", async () => {
    const n = await asUser(db, editor, async (q) =>
      (await q("update public.organizations set automations_paused = true where id = $1", [orgA])).rowCount,
    );
    expect(n).toBe(0);
  });
});

describe("secretos, auditoría e idempotencia", () => {
  it("los tokens OAuth son inaccesibles para usuarios autenticados", async () => {
    await expect(
      asUser(db, owner, (q) => q("select * from public.social_account_credentials")),
    ).rejects.toThrow(/permission denied/);
  });

  it("registra cambios en la auditoría con el actor", async () => {
    await asUser(db, owner, (q) => q("update public.brands set description = 'Nueva descripción' where id = $1", [brandA]));
    const logs = await asUser(db, owner, async (q) =>
      (await q("select actor_id, action, changes from public.audit_logs where entity_type = 'brands' and entity_id = $1 and action = 'update' order by id desc limit 1", [brandA])).rows,
    );
    expect(logs[0].actor_id).toBe(owner);
    expect(Object.keys(logs[0].changes)).toEqual(["description"]);
  });

  it("la auditoría es inmutable incluso para el backend", async () => {
    await expect(db.query("delete from public.audit_logs")).rejects.toThrow(/sólo inserción/);
    await expect(db.query("update public.audit_logs set action = 'x'")).rejects.toThrow(/sólo inserción/);
  });

  it("el editor no ve la auditoría", async () => {
    const n = await asUser(db, editor, async (q) => (await q("select count(*)::int as n from public.audit_logs")).rows[0].n);
    expect(n).toBe(0);
  });

  it("impide dos trabajos de publicación activos para el mismo destino", async () => {
    const { rows: p } = await db.query(
      "insert into public.publications (organization_id, brand_id, title) values ($1, $2, 'Idempotencia') returning id",
      [orgA, brandA],
    );
    const { rows: t } = await db.query(
      "insert into public.publication_targets (organization_id, publication_id, platform) values ($1, $2, 'youtube') returning id",
      [orgA, p[0].id],
    );
    await db.query(
      "insert into public.publication_jobs (organization_id, target_id, idempotency_key) values ($1, $2, 'k1')",
      [orgA, t[0].id],
    );
    await expect(
      db.query("insert into public.publication_jobs (organization_id, target_id, idempotency_key) values ($1, $2, 'k2')", [orgA, t[0].id]),
    ).rejects.toThrow(/publication_jobs_one_active_publish/);
    // Un mismo destino de plataforma no puede duplicarse en la misma publicación.
    await expect(
      db.query("insert into public.publication_targets (organization_id, publication_id, platform) values ($1, $2, 'youtube')", [orgA, p[0].id]),
    ).rejects.toThrow(/duplicate key/);
  });

  it("eliminar una organización (backend) borra sus datos en cascada", async () => {
    await db.query("delete from public.organizations where id = $1", [orgB]);
    const { rows } = await db.query("select count(*)::int as n from public.brands where organization_id = $1", [orgB]);
    expect(rows[0].n).toBe(0);
  });
});
