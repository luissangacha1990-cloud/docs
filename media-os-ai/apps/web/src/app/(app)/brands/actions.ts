"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { brandProfileSchema, can, createBrandSchema, updateBrandSchema } from "@media-os/core";
import { requireSession } from "@/lib/auth";
import { friendlyDbError, zodFieldErrors, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_PERMISSION: FormState = { ok: false, message: "Tu rol no tiene permiso para realizar esta acción." };

export async function createBrand(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "brands.create")) return NO_PERMISSION;

  const parsed = createBrandSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    category: formData.get("category"),
    audience: formData.get("audience") || undefined,
    languages: formData.getAll("languages"),
  });
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_brand", {
    p_org: ctx.organization.id,
    p_name: parsed.data.name,
    p_slug: parsed.data.slug,
    p_category: parsed.data.category ?? undefined,
    p_audience: parsed.data.audience,
    p_languages: parsed.data.languages,
  });
  if (error) {
    console.error("create_brand", error);
    return { ok: false, message: friendlyDbError(error) };
  }
  revalidatePath("/brands");
  redirect(`/brands/${data as string}`);
}

export async function updateBrand(brandId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "brands.update")) return NO_PERMISSION;

  const brand = updateBrandSchema.safeParse({
    name: formData.get("name"),
    category: formData.get("category"),
    description: formData.get("description"),
    status: formData.get("status"),
    audience: formData.get("audience"),
    languages: formData.getAll("languages"),
    primary_color: formData.get("primary_color"),
    secondary_color: formData.get("secondary_color"),
    accent_color: formData.get("accent_color"),
  });
  const profile = brandProfileSchema.safeParse({
    tone_of_voice: formData.get("tone_of_voice"),
    target_audience: formData.get("target_audience"),
    editorial_style: formData.get("editorial_style"),
    visual_identity: formData.get("visual_identity"),
    topics: formData.get("topics") ?? "",
    keywords: formData.get("keywords") ?? "",
    restrictions: formData.get("restrictions") ?? "",
    default_ctas: formData.get("default_ctas") ?? "",
    default_hashtags: formData.get("default_hashtags") ?? "",
  });
  if (!brand.success || !profile.success) {
    return {
      ok: false,
      message: "Revisa los campos marcados.",
      fieldErrors: {
        ...(brand.success ? {} : zodFieldErrors(brand.error)),
        ...(profile.success ? {} : zodFieldErrors(profile.error)),
      },
    };
  }

  const supabase = await createSupabaseServerClient();
  const brandRes = await supabase
    .from("brands")
    .update({ ...brand.data, archived_at: brand.data.status === "archived" ? new Date().toISOString() : null })
    .eq("id", brandId)
    .eq("organization_id", ctx.organization.id)
    .select("id");
  if (brandRes.error) {
    console.error("update brand", brandRes.error);
    return { ok: false, message: friendlyDbError(brandRes.error) };
  }
  // RLS filtra en silencio: 0 filas = no existe o sin permiso.
  if (!brandRes.data?.length) return NO_PERMISSION;

  const profileRes = await supabase
    .from("brand_profiles")
    .update(profile.data)
    .eq("brand_id", brandId)
    .eq("organization_id", ctx.organization.id)
    .select("brand_id");
  if (profileRes.error) {
    console.error("update brand profile", profileRes.error);
    return { ok: false, message: `Marca guardada, pero el perfil editorial falló: ${friendlyDbError(profileRes.error)}` };
  }

  revalidatePath("/brands");
  revalidatePath(`/brands/${brandId}`);
  revalidatePath("/dashboard");
  return { ok: true, message: "Cambios guardados." };
}
