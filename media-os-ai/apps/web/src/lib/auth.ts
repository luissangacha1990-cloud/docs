import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { isRole } from "@media-os/core";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Organization, SessionContext } from "@/lib/types";

/**
 * Capa de acceso a datos (DAL). Toda página o acción protegida pasa por aquí.
 * `cache` evita repetir la verificación dentro de una misma petición.
 */
export const getCurrentUser = cache(async () => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : "" };
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Usuario + organización activa + rol. Redirige a /onboarding si no tiene organización. */
export const getSessionContext = cache(async (): Promise<SessionContext | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createSupabaseServerClient();

  const { data: membership, error } = await supabase
    .from("memberships")
    .select(
      "role, organization:organizations (id, name, slug, timezone, default_locale, autonomy_level, automations_paused, automations_paused_at, plan)",
    )
    .eq("user_id", user.id)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(`No se pudo cargar la membresía: ${error.message}`);
  if (!membership || !isRole(membership.role) || !membership.organization) return null;

  const { data: profile } = await supabase.from("users").select("full_name").eq("id", user.id).maybeSingle();

  return {
    userId: user.id,
    email: user.email,
    fullName: (profile?.full_name as string | null) ?? null,
    role: membership.role,
    organization: membership.organization as unknown as Organization,
  };
});

export async function requireSession(): Promise<SessionContext> {
  await requireUser();
  const ctx = await getSessionContext();
  if (!ctx) redirect("/onboarding");
  return ctx;
}
