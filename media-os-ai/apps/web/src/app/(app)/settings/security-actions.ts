"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import type { FormState } from "@/lib/forms";
import { describeMfaError, qrDataUri, totpCodeSchema } from "@/lib/mfa";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface EnrollState extends FormState {
  factorId?: string;
  qr?: string;
  secret?: string;
  done?: boolean;
}

/** Paso 1: crea un factor TOTP sin verificar y devuelve el QR y el secreto. */
export async function startTotpEnroll(): Promise<EnrollState> {
  await requireUser();
  const supabase = await createSupabaseServerClient();
  // Elimina intentos anteriores sin terminar (sólo factores sin verificar).
  const { data: existing } = await supabase.auth.mfa.listFactors();
  for (const f of existing?.all ?? []) {
    if (f.factor_type === "totp" && f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `App de autenticación ${new Date().toISOString().slice(0, 10)}`,
    issuer: "MEDIA OS AI",
  });
  if (error) return { ok: false, message: describeMfaError(error) };
  return { ok: true, factorId: data.id, qr: qrDataUri(data.totp.qr_code), secret: data.totp.secret };
}

const confirmSchema = z.object({ factorId: z.uuid(), code: totpCodeSchema });

/** Paso 2: verifica el primer código; la sesión pasa a aal2 y el factor queda activo. */
export async function confirmTotpEnroll(prev: EnrollState, formData: FormData): Promise<EnrollState> {
  await requireUser();
  const parsed = confirmSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ...prev, ok: false, message: parsed.error.issues[0]?.message };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: parsed.data.factorId,
    code: parsed.data.code,
  });
  if (error) return { ...prev, ok: false, message: describeMfaError(error) };
  revalidatePath("/settings");
  return { ok: true, done: true, message: "Verificación en dos pasos activada." };
}

export async function removeTotpFactor(factorId: string): Promise<FormState> {
  await requireUser();
  if (!z.uuid().safeParse(factorId).success) return { ok: false, message: "Factor no válido." };
  const supabase = await createSupabaseServerClient();
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") return { ok: false, message: "Confirma primero tu segundo factor." };
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) return { ok: false, message: describeMfaError(error) };
  revalidatePath("/settings");
  return { ok: true, message: "Factor eliminado." };
}
