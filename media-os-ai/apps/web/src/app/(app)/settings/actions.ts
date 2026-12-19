"use server";

import { revalidatePath } from "next/cache";
import { can, updateOrganizationSchema } from "@media-os/core";
import { requireSession } from "@/lib/auth";
import { friendlyDbError, zodFieldErrors, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_PERMISSION: FormState = { ok: false, message: "Sólo propietario o administrador pueden cambiar la configuración." };

export async function updateOrganization(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "organization.update")) return NO_PERMISSION;
  const parsed = updateOrganizationSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("organizations")
    .update(parsed.data)
    .eq("id", ctx.organization.id)
    .select("id");
  if (error) {
    console.error("update organization", error);
    return { ok: false, message: friendlyDbError(error) };
  }
  if (!data?.length) return NO_PERMISSION;
  revalidatePath("/", "layout");
  return { ok: true, message: "Configuración guardada." };
}

/** Interruptor de emergencia: pausa o reanuda todas las automatizaciones. */
export async function setAutomationsPaused(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "organization.update")) return NO_PERMISSION;
  const paused = formData.get("paused") === "true";

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("organizations")
    .update({ automations_paused: paused })
    .eq("id", ctx.organization.id)
    .select("id");
  if (error) {
    console.error("kill switch", error);
    return { ok: false, message: friendlyDbError(error) };
  }
  if (!data?.length) return NO_PERMISSION;
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: paused ? "Automatizaciones pausadas. No se ejecutará ninguna publicación automática." : "Automatizaciones reanudadas.",
  };
}
