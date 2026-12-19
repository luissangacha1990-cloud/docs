#!/usr/bin/env node
/**
 * Une todas las migraciones en un único SQL para pegarlo en el SQL Editor de Supabase
 * cuando no se puede usar `supabase db push` (sin conexión directa a Postgres).
 *  - Todo va en una transacción: si algo falla, no se aplica nada.
 *  - Registra cada migración en supabase_migrations.schema_migrations (el historial que usa
 *    la CLI), para que un `supabase db push` posterior no intente aplicarlas otra vez.
 *  - Omite las migraciones ya registradas en el proyecto.
 * Uso: pnpm db:bundle   (escribe supabase/.bundle/apply-all.sql)
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../supabase");
const dir = join(root, "migrations");
const files = readdirSync(dir).filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort();
const q = (s) => `'${s.replace(/'/g, "''")}'`;
const OUTER = "$mos$";
const INNER = "$mos_sql$";

let out = `-- MEDIA OS AI — migraciones ${files[0]} … ${files.at(-1)} (generado con pnpm db:bundle; no editar)
-- Pega TODO este archivo en Supabase → SQL Editor → Run.
begin;
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
`;
for (const f of files) {
  const version = f.slice(0, 14);
  const name = f.slice(15, -4);
  const sql = readFileSync(join(dir, f), "utf8");
  if (sql.includes(OUTER) || sql.includes(INNER)) throw new Error(`${f} contiene un delimitador reservado`);
  out += `
-- ===== ${f} =====
do ${OUTER}
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = ${q(version)}) then
    raise notice 'Ya aplicada: ${f}';
  else
    execute ${INNER}${sql}${INNER};
    insert into supabase_migrations.schema_migrations (version, name, statements)
    values (${q(version)}, ${q(name)}, array[]::text[]);
  end if;
end
${OUTER};
`;
}
out += "\ncommit;\n";

mkdirSync(join(root, ".bundle"), { recursive: true });
const target = join(root, ".bundle", "apply-all.sql");
writeFileSync(target, out);
console.log(`Escrito ${target} (${files.length} migraciones, ${out.length} bytes)`);
