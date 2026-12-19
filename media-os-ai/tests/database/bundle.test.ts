import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * El paquete SQL para el SQL Editor de Supabase (pnpm db:bundle) debe dejar la base
 * igual que las migraciones, registrar el historial y poder ejecutarse dos veces.
 */
const here = dirname(fileURLToPath(import.meta.url));
const DB = "media_os_bundle";
let db: pg.Client;

function config(database?: string): pg.ClientConfig {
  const url = process.env.TEST_DATABASE_URL;
  if (url) {
    const u = new URL(url);
    if (database) u.pathname = `/${database}`;
    return { connectionString: u.toString() };
  }
  return database ? { database } : {};
}

beforeAll(async () => {
  const admin = new pg.Client(config());
  await admin.connect();
  await admin.query(`drop database if exists ${DB} with (force)`);
  await admin.query(`create database ${DB}`);
  await admin.end();
  db = new pg.Client(config(DB));
  await db.connect();
  // Los roles ya existen en el clúster (los crea la otra suite o una ejecución previa).
  const stub = readFileSync(join(here, "supabase-stub.sql"), "utf8");
  const { rows } = await db.query("select 1 from pg_roles where rolname = 'authenticated'");
  await db.query(rows.length ? stub.replace(/^create role .*$/gm, "") : stub);
  execFileSync("node", [join(here, "../../scripts/bundle-migrations.mjs")]);
});

afterAll(async () => {
  await db?.end();
});

describe("paquete SQL para el SQL Editor", () => {
  it("aplica todo, registra el historial y es repetible", async () => {
    const sql = readFileSync(join(here, "../../supabase/.bundle/apply-all.sql"), "utf8");
    await db.query(sql);
    await db.query(sql); // segunda vez: no hace nada
    const { rows: history } = await db.query("select version from supabase_migrations.schema_migrations order by version");
    expect(history.map((r) => r.version)).toEqual(["20261219000100", "20261219000200", "20261219000300", "20261220000100", "20261221000100", "20261222000100", "20261223000100", "20261224000100"]);
    const { rows: tables } = await db.query(
      "select count(*)::int as n from pg_tables where schemaname = 'public' and rowsecurity",
    );
    expect(tables[0].n).toBe(22);
    const { rows: bucket } = await db.query("select public from storage.buckets where id = 'media'");
    expect(bucket[0].public).toBe(false);
  });
});
