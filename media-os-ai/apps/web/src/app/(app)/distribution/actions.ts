"use server";

import { revalidatePath } from "next/cache";
import { revokeToken } from "@media-os/publishing";
import { can } from "@media-os/core";
import { requireSession } from "@/lib/auth";
import { friendlyDbError, type FormState } from "@/lib/forms";
import { getTokenCipher } from "@/lib/publishing";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Desconecta una cuenta: borra sus credenciales y revoca el acceso en Google. */
export async function disconnectAccountAction(accountId: string, platform: string): Promise<FormState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "social.manage")) return { ok: false, message: "Sólo propietario o administrador." };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("disconnect_social_account", { p_account: accountId });
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidatePath("/distribution");

  const tokens = (data ?? {}) as { access?: string | null; refresh?: string | null };
  const cipher = getTokenCipher();
  const encrypted = tokens.refresh ?? tokens.access;
  if (platform !== "youtube" || !encrypted || !cipher) {
    return { ok: true, message: "Cuenta desconectada. Revoca también el acceso desde la configuración de la plataforma." };
  }
  try {
    await revokeToken(cipher.decrypt(encrypted));
    return { ok: true, message: "Cuenta desconectada y acceso revocado en Google." };
  } catch {
    return {
      ok: true,
      message: "Cuenta desconectada. No se pudo revocar en Google: hazlo en myaccount.google.com → Seguridad → Apps con acceso.",
    };
  }
}
