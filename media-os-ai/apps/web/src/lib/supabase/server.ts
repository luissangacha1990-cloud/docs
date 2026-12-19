import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { getSupabasePublicEnv } from "@/lib/env";

/**
 * Cliente de Supabase para Server Components, Server Actions y Route Handlers.
 * Actúa con la sesión del usuario: todas las consultas pasan por RLS.
 */
export async function createSupabaseServerClient() {
  // cookies() primero: marca la petición como dinámica antes de cualquier error.
  const cookieStore = await cookies();
  // supabase-js lee la hora (Date.now) al cargar la sesión: declararlo como IO.
  await io();
  const env = getSupabasePublicEnv();
  if (!env) throw new Error("Supabase no está configurado (revisa .env.local)");

  return createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Llamado desde un Server Component: el proxy ya refresca la sesión.
        }
      },
    },
  });
}
