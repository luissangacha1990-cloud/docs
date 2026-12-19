import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "./helpers";

let db: pg.Client;

beforeAll(async () => {
  db = await createTestDatabase();
});

afterAll(async () => {
  await db?.end();
});

/** Inserta en auth.users como lo haría el servicio de Auth de Supabase. */
async function insertAsAuthService(email: string | null): Promise<void> {
  await db.query("set session authorization supabase_auth_admin");
  try {
    await db.query("insert into auth.users (email) values ($1)", [email]);
  } finally {
    await db.query("reset session authorization");
  }
}

describe("registro cerrado por lista de emails autorizados", () => {
  it("Auth no puede crear cuentas con emails no autorizados", async () => {
    await expect(insertAsAuthService("intruso@ejemplo.test")).rejects.toThrow(/Registro cerrado/);
    await expect(insertAsAuthService(null)).rejects.toThrow(/Registro cerrado/);
  });

  it("Auth sí puede crear la cuenta de un email autorizado (sin distinguir mayúsculas)", async () => {
    await db.query("insert into app.signup_allowlist (email) values ('dueno@ejemplo.test')");
    await insertAsAuthService("Dueno@Ejemplo.test");
    const { rows } = await db.query("select email from public.users where lower(email) = 'dueno@ejemplo.test'");
    expect(rows).toHaveLength(1);
  });

  it("la lista no es accesible desde la API", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.query("begin");
      try {
        await db.query(`set local role ${role}`);
        await expect(db.query("select * from app.signup_allowlist")).rejects.toThrow(/permission denied/);
      } finally {
        await db.query("rollback");
      }
    }
  });

  it("la lista exige emails en minúsculas", async () => {
    await expect(db.query("insert into app.signup_allowlist (email) values ('Mayus@ejemplo.test')")).rejects.toThrow();
  });
});
