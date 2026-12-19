import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, "../../supabase/migrations");
const TEST_DB = "media_os_test";

function baseConfig(database?: string): pg.ClientConfig {
  const url = process.env.TEST_DATABASE_URL;
  if (url) {
    const u = new URL(url);
    if (database) u.pathname = `/${database}`;
    return { connectionString: u.toString() };
  }
  // Variables PGHOST/PGPORT/PGUSER definidas por scripts/test-db.sh
  return database ? { database } : {};
}

/** Crea una base de datos limpia con el stub de Supabase y todas las migraciones. */
export async function createTestDatabase(): Promise<pg.Client> {
  const admin = new pg.Client(baseConfig());
  await admin.connect();
  await admin.query(`drop database if exists ${TEST_DB} with (force)`);
  await admin.query(`create database ${TEST_DB}`);
  // Los roles son globales al clúster: crearlos sólo si no existen.
  const { rows } = await admin.query("select 1 from pg_roles where rolname = 'authenticated'");
  await admin.end();

  const db = new pg.Client(baseConfig(TEST_DB));
  await db.connect();
  let stub = readFileSync(join(here, "supabase-stub.sql"), "utf8");
  if (rows.length > 0) {
    stub = stub.replace(/^create role .*$/gm, "");
  }
  await db.query(stub);

  const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    const sql = readFileSync(join(migrationsDir, file), "utf8");
    try {
      await db.query(sql);
    } catch (error) {
      throw new Error(`Falló la migración ${file}: ${(error as Error).message}`);
    }
  }
  return db;
}

/** Crea un usuario en auth.users (dispara la creación de public.users). */
export async function createAuthUser(db: pg.Client, email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, { full_name: email.split("@")[0] }],
  );
  return rows[0]!.id;
}

/**
 * Ejecuta `fn` como un usuario autenticado (rol `authenticated` + JWT simulado),
 * dentro de una transacción que se confirma si todo va bien.
 */
export async function asUser<T>(
  db: pg.Client,
  userId: string | null,
  fn: (q: pg.Client["query"]) => Promise<T>,
  role: "authenticated" | "anon" = "authenticated",
  extraClaims: Record<string, unknown> = {},
): Promise<T> {
  await db.query("begin");
  try {
    await db.query(`set local role ${role}`);
    await db.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(userId ? { sub: userId, role, ...extraClaims } : { role, ...extraClaims }),
    ]);
    const result = await fn(db.query.bind(db) as pg.Client["query"]);
    await db.query("commit");
    return result;
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
}
