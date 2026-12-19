/**
 * Variables públicas de Supabase. La clave publicable (o "anon" en proyectos
 * antiguos) es pública por diseño: la seguridad la aplica RLS en PostgreSQL.
 * Las claves secretas NUNCA se leen en este archivo ni llegan al navegador.
 *
 * Se leen con acceso dinámico (process.env[...]) para que Next.js NO las
 * incruste al compilar: así la misma imagen Docker sirve para cualquier entorno.
 * Este módulo sólo se usa en el servidor (proxy, Server Components y Actions).
 */
const env = (name: string): string | undefined => process.env[name] || undefined;

export function getSupabasePublicEnv(): { url: string; key: string } | null {
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const key = env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ?? env("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !key) return null;
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  return getSupabasePublicEnv() !== null;
}
