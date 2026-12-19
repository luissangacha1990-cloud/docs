import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createAuthUser, createTestDatabase } from "./helpers";

let db: pg.Client;
let owner: string;
let org: string;

const countBrands = (claims: Record<string, unknown> = {}) =>
  asUser(
    db,
    owner,
    async (q) => {
      const { rows } = await q("select count(*)::int as n from public.brands where organization_id = $1", [org]);
      return rows[0].n as number;
    },
    "authenticated",
    claims,
  );

beforeAll(async () => {
  db = await createTestDatabase();
  owner = await createAuthUser(db, "owner@mfa.test");
  org = await asUser(db, owner, async (q) => {
    const { rows } = await q("select public.create_organization('MFA Org', 'mfa-org') as id");
    return rows[0].id as string;
  });
});

afterAll(async () => {
  await db?.end();
});

describe("MFA obligatorio cuando está activado", () => {
  it("sin factores, una sesión aal1 accede con normalidad", async () => {
    expect(await countBrands({ aal: "aal1" })).toBeGreaterThan(0);
  });

  it("un factor sin verificar no cambia nada", async () => {
    await db.query("insert into auth.mfa_factors (user_id, status) values ($1, 'unverified')", [owner]);
    expect(await countBrands({ aal: "aal1" })).toBeGreaterThan(0);
  });

  it("con un factor verificado, aal1 no ve datos y aal2 sí", async () => {
    await db.query("insert into auth.mfa_factors (user_id, status) values ($1, 'verified')", [owner]);
    expect(await countBrands({ aal: "aal1" })).toBe(0);
    expect(await countBrands({})).toBe(0);
    expect(await countBrands({ aal: "aal2" })).toBeGreaterThan(0);
  });

  it("con aal1 tampoco puede escribir", async () => {
    await expect(
      asUser(
        db,
        owner,
        (q) => q("insert into public.brands (organization_id, name, slug) values ($1, 'X', 'x-mfa')", [org]),
        "authenticated",
        { aal: "aal1" },
      ),
    ).rejects.toThrow(/row-level security/);
  });
});
