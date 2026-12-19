#!/usr/bin/env node
/**
 * Crea la cuenta del propietario en Supabase Auth usando la API oficial de
 * administración (auth.admin.createUser). El registro público está desactivado.
 *
 * Uso:
 *   SUPABASE_URL=... SUPABASE_SECRET_KEY=... pnpm create-owner -- --email tu@email.com [--name "Tu nombre"]
 * La contraseña se pide por consola (no queda en el historial del shell).
 *
 * La clave secreta (service_role / sb_secret_...) NUNCA debe usarse en el navegador.
 */
import { createInterface } from "node:readline";
import { createRequire } from "node:module";

const require = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { createClient } = require("@supabase/supabase-js");

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = arg("email");
const fullName = arg("name");

if (!url || !secret || !email) {
  console.error("Faltan datos. Define SUPABASE_URL y SUPABASE_SECRET_KEY y pasa --email.");
  process.exit(1);
}

const password = process.env.OWNER_PASSWORD ?? (await askHidden("Contraseña (mín. 12, mayúsculas, minúsculas y números): "));
if (password.length < 12 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
  console.error("La contraseña no cumple la política mínima.");
  process.exit(1);
}

const supabase = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const { data, error } = await supabase.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
  user_metadata: fullName ? { full_name: fullName } : {},
});
if (error) {
  console.error(`No se pudo crear el usuario: ${error.message}`);
  process.exit(1);
}
console.log(`Propietario creado: ${data.user.email} (${data.user.id}).`);
console.log("Inicia sesión en el panel: se te pedirá crear la organización y se cargarán las 6 marcas.");
