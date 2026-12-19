import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createAuthUser, createTestDatabase } from "./helpers";

let db: pg.Client;
let owner: string;
let editor: string;
let analyst: string;
let outsider: string;
let org: string;
let brand: string;

const insertGeneration = (q: pg.Client["query"], createdBy: string, cost: number, orgId = org) =>
  q(
    `insert into public.ai_generations (organization_id, brand_id, provider, model, task, status, cost_usd, created_by)
     values ($1, $2, 'anthropic', 'claude-opus-5-5', 'pack', 'succeeded', $3, $4)`,
    [orgId, brand, cost, createdBy],
  );

beforeAll(async () => {
  db = await createTestDatabase();
  owner = await createAuthUser(db, "owner@ai.test");
  editor = await createAuthUser(db, "editor@ai.test");
  analyst = await createAuthUser(db, "analyst@ai.test");
  outsider = await createAuthUser(db, "outsider@ai.test");
  org = await asUser(db, owner, async (q) => {
    const { rows } = await q("select public.create_organization('AI Org', 'ai-org') as id");
    return rows[0].id as string;
  });
  await asUser(db, outsider, (q) => q("select public.create_organization('Otra', 'otra-org')"));
  await asUser(db, owner, (q) =>
    q(`insert into public.memberships (organization_id, user_id, role) values ($1, $2, 'editor'), ($1, $3, 'analyst')`, [
      org,
      editor,
      analyst,
    ]),
  );
  const { rows } = await db.query("select id from public.brands where organization_id = $1 and slug = 'dossier-magnate'", [org]);
  brand = rows[0].id;
  await db.query("update public.organizations set ai_monthly_budget_usd = 1 where id = $1", [org]);
});

afterAll(async () => {
  await db?.end();
});

describe("IA editorial: permisos y presupuesto", () => {
  it("un editor registra sus propias generaciones", async () => {
    await asUser(db, editor, (q) => insertGeneration(q, editor, 0.5));
  });

  it("nadie puede registrar generaciones a nombre de otro ni en otra organización", async () => {
    await expect(asUser(db, editor, (q) => insertGeneration(q, owner, 0.1))).rejects.toThrow(/row-level security/);
    await expect(asUser(db, outsider, (q) => insertGeneration(q, outsider, 0.1))).rejects.toThrow(/row-level security|violates/);
  });

  it("los analistas no generan contenido", async () => {
    await expect(asUser(db, analyst, (q) => insertGeneration(q, analyst, 0.1))).rejects.toThrow(/row-level security/);
  });

  it("las generaciones no se pueden modificar ni borrar desde la API", async () => {
    await expect(asUser(db, editor, (q) => q("update public.ai_generations set cost_usd = 0"))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, owner, (q) => q("delete from public.ai_generations"))).rejects.toThrow(/permission denied/);
  });

  it("ai_usage suma el gasto del mes y avisa al 80 % y al 100 %", async () => {
    await asUser(db, editor, (q) => insertGeneration(q, editor, 0.35)); // 0.85 → aviso 80 %
    let usage = await asUser(db, editor, async (q) => (await q("select public.ai_usage($1) as u", [org])).rows[0].u);
    expect(Number(usage.spent_usd)).toBeCloseTo(0.85);
    expect(Number(usage.budget_usd)).toBe(1);
    expect(usage.generations).toBe(2);

    await asUser(db, editor, (q) => insertGeneration(q, editor, 0.2)); // 1.05 → agotado
    await asUser(db, editor, (q) => insertGeneration(q, editor, 0.1)); // sin aviso nuevo
    usage = await asUser(db, editor, async (q) => (await q("select public.ai_usage($1) as u", [org])).rows[0].u);
    expect(Number(usage.spent_usd)).toBeCloseTo(1.15);

    const { rows } = await db.query(
      "select title from public.notifications where organization_id = $1 and type = 'ai_budget' order by created_at",
      [org],
    );
    expect(rows.map((r) => r.title)).toEqual(["Presupuesto de IA al 80 %", "Presupuesto de IA agotado"]);
  });

  it("un miembro de otra organización no ve el consumo ajeno", async () => {
    const usage = await asUser(db, outsider, async (q) => (await q("select public.ai_usage($1) as u", [org])).rows[0].u);
    expect(usage.budget_usd).toBeNull();
    expect(Number(usage.spent_usd)).toBe(0);
  });
});
