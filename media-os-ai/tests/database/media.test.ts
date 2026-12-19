import { ALLOWED_MIME_TYPES } from "@media-os/core";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createAuthUser, createTestDatabase } from "./helpers";

let db: pg.Client;
let owner: string;
let editor: string;
let analyst: string;
let outsider: string;
let org: string;
let otherOrg: string;
let brand: string;

async function register(user: string, size = 1000, name = "clip.mp4") {
  return asUser(db, user, async (q) =>
    (await q("select * from public.register_media_upload($1, $2, 'video', $3, 'video/mp4', $4, $5)", [org, brand, `Mi ${name}`, size, name])).rows[0] as {
      asset_id: string;
      storage_path: string;
    },
  );
}

beforeAll(async () => {
  db = await createTestDatabase();
  owner = await createAuthUser(db, "owner@m.test");
  editor = await createAuthUser(db, "editor@m.test");
  analyst = await createAuthUser(db, "analyst@m.test");
  outsider = await createAuthUser(db, "out@m.test");
  org = await asUser(db, owner, async (q) => (await q("select public.create_organization('Medios', 'medios') as id")).rows[0].id);
  otherOrg = await asUser(db, outsider, async (q) => (await q("select public.create_organization('Otra', 'otra') as id")).rows[0].id);
  await asUser(db, owner, (q) =>
    q("insert into public.memberships (organization_id, user_id, role) values ($1, $2, 'editor'), ($1, $3, 'analyst')", [org, editor, analyst]),
  );
  brand = (await db.query("select id from public.brands where organization_id = $1 and slug = 'dossier-magnate'", [org])).rows[0].id;
});

afterAll(async () => {
  await db?.end();
});

describe("registro de subidas", () => {
  it("crea el registro pendiente con una ruta bajo la organización", async () => {
    const r = await register(editor);
    expect(r.storage_path).toBe(`${org}/${brand}/${r.asset_id}/clip.mp4`);
    const { rows } = await db.query("select status, title, uploaded_by from public.media_assets where id = $1", [r.asset_id]);
    expect(rows[0]).toEqual({ status: "pending_upload", title: "Mi clip", uploaded_by: editor });
  });

  it("el analista no puede subir archivos", async () => {
    await expect(register(analyst)).rejects.toThrow(/row-level security/);
  });

  it("nadie puede registrar archivos en otra organización", async () => {
    await expect(
      asUser(db, outsider, (q) =>
        q("select * from public.register_media_upload($1, $2, 'video', 'x.mp4', 'video/mp4', 10, 'x.mp4')", [org, brand]),
      ),
    ).rejects.toThrow(/Organización no encontrada|row-level security/);
  });

  it("rechaza nombres de archivo con rutas", async () => {
    await expect(
      asUser(db, owner, (q) =>
        q("select * from public.register_media_upload($1, $2, 'video', 'x', 'video/mp4', 10, '../../x.mp4')", [org, brand]),
      ),
    ).rejects.toThrow(/Nombre de archivo no válido/);
  });

  it("aplica la cuota de almacenamiento", async () => {
    await db.query("update public.organizations set storage_quota_bytes = 5000 where id = $1", [org]);
    await expect(register(owner, 10_000, "grande.mp4")).rejects.toThrow(/Cuota de almacenamiento superada/);
    await db.query("update public.organizations set storage_quota_bytes = 1073741824 where id = $1", [org]);
  });

  it("no se puede insertar un archivo saltándose el registro", async () => {
    await expect(
      asUser(db, owner, (q) =>
        q(
          "insert into public.media_assets (organization_id, brand_id, kind, status, storage_path, original_filename, mime_type, size_bytes) values ($1, $2, 'video', 'ready', 'x', 'x.mp4', 'video/mp4', 1)",
          [org, brand],
        ),
      ),
    ).rejects.toThrow(/register_media_upload/);
  });
});

describe("estados y datos técnicos", () => {
  it("confirmar la subida encola el análisis técnico automáticamente", async () => {
    const r = await register(editor);
    await asUser(db, editor, (q) => q("update public.media_assets set status = 'uploaded' where id = $1", [r.asset_id]));
    const { rows } = await db.query("select kind, status from public.media_jobs where asset_id = $1", [r.asset_id]);
    expect(rows).toEqual([{ kind: "probe", status: "queued" }]);
  });

  it("el usuario no puede falsear datos técnicos ni marcar un archivo como listo", async () => {
    const r = await register(editor);
    await expect(
      asUser(db, editor, (q) => q("update public.media_assets set duration_seconds = 99 where id = $1", [r.asset_id])),
    ).rejects.toThrow(/sólo los modifica el sistema/);
    await expect(
      asUser(db, editor, (q) => q("update public.media_assets set status = 'ready' where id = $1", [r.asset_id])),
    ).rejects.toThrow(/Cambio de estado no permitido/);
    await expect(
      asUser(db, editor, (q) => q("update public.media_assets set storage_path = 'otra/ruta' where id = $1", [r.asset_id])),
    ).rejects.toThrow(/sólo los modifica el sistema/);
  });

  it("el usuario edita metadatos y archiva/restaura; el sistema completa los datos técnicos", async () => {
    const r = await register(editor);
    await db.query(
      "update public.media_assets set status = 'ready', checksum_sha256 = repeat('a', 64), duration_seconds = 12.5, width = 1920, height = 1080 where id = $1",
      [r.asset_id],
    );
    await asUser(db, editor, (q) =>
      q("update public.media_assets set title = 'Nuevo', tags = '{a,b}' where id = $1", [r.asset_id]),
    );
    await asUser(db, editor, (q) => q("update public.media_assets set status = 'archived' where id = $1", [r.asset_id]));
    let row = (await db.query("select status, archived_at from public.media_assets where id = $1", [r.asset_id])).rows[0];
    expect(row.status).toBe("archived");
    expect(row.archived_at).not.toBeNull();
    await asUser(db, editor, (q) => q("update public.media_assets set status = 'ready' where id = $1", [r.asset_id]));
    row = (await db.query("select status, archived_at, title from public.media_assets where id = $1", [r.asset_id])).rows[0];
    expect(row).toMatchObject({ status: "ready", archived_at: null, title: "Nuevo" });
  });
});

describe("cola de procesamiento", () => {
  it("el editor encola trabajos manuales; no puede encolar análisis ni falsear estado", async () => {
    const r = await register(editor);
    await asUser(db, editor, (q) =>
      q("insert into public.media_jobs (organization_id, asset_id, kind, params, requested_by) values ($1, $2, 'variant', $3, $4)", [
        org, r.asset_id, { aspect: "9:16", mode: "fill" }, editor,
      ]),
    );
    await expect(
      asUser(db, editor, (q) =>
        q("insert into public.media_jobs (organization_id, asset_id, kind, requested_by) values ($1, $2, 'probe', $3)", [org, r.asset_id, editor]),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asUser(db, editor, (q) =>
        q("insert into public.media_jobs (organization_id, asset_id, kind, status, requested_by) values ($1, $2, 'thumbnail', 'succeeded', $3)", [org, r.asset_id, editor]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("anon no accede y authenticated no puede modificar ni borrar trabajos", async () => {
    await expect(asUser(db, null, (q) => q("select * from public.media_jobs"), "anon")).rejects.toThrow(/permission denied/);
    await expect(asUser(db, owner, (q) => q("update public.media_jobs set status = 'succeeded'"))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, owner, (q) => q("delete from public.media_jobs"))).rejects.toThrow(/permission denied/);
  });

  it("no duplica un trabajo idéntico en curso", async () => {
    const r = await register(editor);
    const insert = () =>
      asUser(db, editor, (q) =>
        q("insert into public.media_jobs (organization_id, asset_id, kind, params, requested_by) values ($1, $2, 'variant', $3, $4)", [
          org, r.asset_id, { aspect: "1:1", mode: "fit" }, editor,
        ]),
      );
    await insert();
    await expect(insert()).rejects.toThrow(/media_jobs_one_active/);
  });

  it("el analista y otras organizaciones no pueden encolar trabajos", async () => {
    const r = await register(editor);
    await expect(
      asUser(db, analyst, (q) =>
        q("insert into public.media_jobs (organization_id, asset_id, kind, params, requested_by) values ($1, $2, 'thumbnail', '{}', $3)", [org, r.asset_id, analyst]),
      ),
    ).rejects.toThrow(/row-level security/);
    const seen = await asUser(db, outsider, async (q) => (await q("select count(*)::int as n from public.media_jobs")).rows[0].n);
    expect(seen).toBe(0);
  });
});

describe("políticas de Storage", () => {
  it("sólo permite subir a rutas registradas y pendientes de la propia organización", async () => {
    const r = await register(editor);
    await asUser(db, editor, (q) => q("insert into storage.objects (bucket_id, name) values ('media', $1)", [r.storage_path]));
    await expect(
      asUser(db, editor, (q) => q("insert into storage.objects (bucket_id, name) values ('media', $1)", [`${org}/${brand}/inventado/x.mp4`])),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asUser(db, outsider, (q) => q("insert into storage.objects (bucket_id, name) values ('media', $1)", [`${otherOrg}/x/y/z.mp4`])),
    ).rejects.toThrow(/row-level security/);
  });

  it("los archivos de una organización no son visibles para otra", async () => {
    const mine = await asUser(db, editor, async (q) => (await q("select count(*)::int as n from storage.objects")).rows[0].n);
    const theirs = await asUser(db, outsider, async (q) => (await q("select count(*)::int as n from storage.objects")).rows[0].n);
    expect(mine).toBeGreaterThan(0);
    expect(theirs).toBe(0);
  });

  it("el bucket es privado y tiene lista blanca de tipos", async () => {
    const { rows } = await db.query("select public, allowed_mime_types from storage.buckets where id = 'media'");
    expect(rows[0].public).toBe(false);
    expect(rows[0].allowed_mime_types).toContain("video/mp4");
    expect(rows[0].allowed_mime_types).not.toContain("application/octet-stream");
    // Debe coincidir exactamente con las reglas de @media-os/core.
    expect([...rows[0].allowed_mime_types].sort()).toEqual(ALLOWED_MIME_TYPES);
  });

  it("informa el uso de almacenamiento sólo a miembros", async () => {
    const usage = await asUser(db, owner, async (q) => (await q("select public.storage_usage($1) as u", [org])).rows[0].u);
    expect(usage.assets_bytes).toBeGreaterThan(0);
    expect(usage.quota_bytes).toBe(1073741824);
    const foreign = await asUser(db, outsider, async (q) => (await q("select public.storage_usage($1) as u", [org])).rows[0].u);
    expect(foreign.assets_bytes).toBe(0);
    expect(foreign.quota_bytes).toBeNull();
  });

  it("permite rechazar una subida pendiente inválida, sólo a quien puede subir", async () => {
    const r = await register(editor, 10, "rechazo.mp4");
    await expect(
      asUser(db, analyst, (q) => q("select public.reject_media_upload($1, 'x')", [r.asset_id])),
    ).rejects.toThrow(/Subida no encontrada/);
    await expect(
      asUser(db, outsider, (q) => q("select public.reject_media_upload($1, 'x')", [r.asset_id])),
    ).rejects.toThrow(/Subida no encontrada/);
    await asUser(db, editor, (q) => q("select public.reject_media_upload($1, 'Firma no válida')", [r.asset_id]));
    const { rows } = await db.query("select status, error from public.media_assets where id = $1", [r.asset_id]);
    expect(rows[0]).toEqual({ status: "failed", error: "Firma no válida" });
    // Ya no está pendiente: no se puede volver a rechazar ni confirmar.
    await expect(asUser(db, editor, (q) => q("select public.reject_media_upload($1, 'x')", [r.asset_id]))).rejects.toThrow();
    await expect(
      asUser(db, editor, (q) => q("update public.media_assets set status = 'uploaded' where id = $1", [r.asset_id])),
    ).rejects.toThrow(/no permitido/);
  });
});
