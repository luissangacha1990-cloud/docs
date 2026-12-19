#!/usr/bin/env node
// Crea apps/web/.env.local para trabajar en local contra el proyecto de Supabase.
// Sólo escribe valores PÚBLICOS por diseño (URL y clave publicable): la seguridad
// la aplica Row Level Security. Nunca escribe secretos.
//
// Uso:  pnpm setup:local
//       pnpm setup:local -- --url https://otro.supabase.co --key sb_publishable_xxx
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Proyecto de Supabase del propietario (valores públicos, no secretos).
const DEFAULT_URL = "https://xfpaszxjnacfogdafrnp.supabase.co";
const DEFAULT_KEY = "sb_publishable_0ViCRZlDWLwlCRAmAwFG-Q_jdstkS_I";

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const url = arg("url") ?? DEFAULT_URL;
const key = arg("key") ?? DEFAULT_KEY;
const force = args.includes("--force");

if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) {
  console.error(`URL de Supabase no válida: ${url}`);
  process.exit(1);
}
if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
  console.error("La clave debe ser la publicable (empieza por sb_publishable_). Nunca uses la secreta aquí.");
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "apps/web/.env.local");

if (existsSync(target) && !force) {
  console.log("apps/web/.env.local ya existe: no lo toco. (Usa --force para reemplazarlo.)");
  process.exit(0);
}

writeFileSync(
  target,
  [
    "# Generado por `pnpm setup:local`. Valores públicos; no añadas secretos aquí.",
    `NEXT_PUBLIC_SUPABASE_URL=${url}`,
    `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${key}`,
    "MEDIA_MAX_UPLOAD_MB=50",
    "",
  ].join("\n"),
  { mode: 0o600 },
);
console.log("Listo: creado apps/web/.env.local. Ahora ejecuta:  pnpm dev");
