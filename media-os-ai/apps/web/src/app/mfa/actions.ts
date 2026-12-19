"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/lib/forms";
import { describeMfaError, totpCodeSchema } from "@/lib/mfa";
import { safeNext } from "@/lib/safe-next";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Segundo paso del inicio de sesión: eleva la sesión a aal2 con un código TOTP. */
export async function verifyMfa(_prev: FormState, formData: FormData): Promise<FormState> {
  const code = totpCodeSchema.safeParse(formData.get("code"));
  if (!code.success) return { ok: false, message: code.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) return { ok: false, message: describeMfaError(listError) };
  const factor = factors.totp[0];
  if (!factor) redirect("/dashboard");

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.data });
  if (error) return { ok: false, message: describeMfaError(error) };
  const next = formData.get("next");
  redirect(safeNext(typeof next === "string" ? next : undefined));
}
