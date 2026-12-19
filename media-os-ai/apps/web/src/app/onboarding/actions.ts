"use server";

import { redirect } from "next/navigation";
import { createOrganizationSchema } from "@media-os/core";
import { requireUser } from "@/lib/auth";
import { friendlyDbError, zodFieldErrors, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function createOrganization(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = createOrganizationSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    timezone: formData.get("timezone") || undefined,
  });
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("create_organization", {
    p_name: parsed.data.name,
    p_slug: parsed.data.slug,
    p_timezone: parsed.data.timezone,
  });
  if (error) {
    console.error("create_organization", error);
    return { ok: false, message: friendlyDbError(error) };
  }
  redirect("/dashboard");
}
