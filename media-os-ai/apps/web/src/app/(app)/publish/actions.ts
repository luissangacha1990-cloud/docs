"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { can, parseList, PLATFORMS, zonedLocalToUtc, type PublicationStatus } from "@media-os/core";
import { requireSession } from "@/lib/auth";
import { friendlyDbError, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const PRIVACY = ["private", "unlisted", "public"] as const;
const localDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Fecha no válida")
  .optional()
  .or(z.literal(""));

const createSchema = z.object({
  brand_id: z.uuid("Elige una marca"),
  source_asset_id: z.uuid("Elige un video listo"),
  title: z.string().trim().min(1, "Escribe un título interno").max(200),
  notes: z.string().trim().max(2000).optional(),
  scheduled_local: localDateTime,
  platforms: z.array(z.enum(PLATFORMS)).min(1, "Elige al menos una red"),
});

function revalidateAll(id?: string) {
  revalidatePath("/publish");
  revalidatePath("/distribution");
  revalidatePath("/calendar");
  revalidatePath("/dashboard");
  if (id) revalidatePath(`/publish/${id}`);
}

export async function createPublicationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "publications.edit")) return { ok: false, message: "Tu rol no puede crear publicaciones." };
  const parsed = createSchema.safeParse({
    brand_id: formData.get("brand_id"),
    source_asset_id: formData.get("source_asset_id"),
    title: formData.get("title"),
    notes: formData.get("notes") ?? undefined,
    scheduled_local: formData.get("scheduled_local") ?? "",
    platforms: formData.getAll("platforms"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const d = parsed.data;
  const tz = ctx.organization.timezone;
  const scheduledAt = d.scheduled_local ? zonedLocalToUtc(d.scheduled_local, tz) : null;

  const targets = d.platforms.map((p) => {
    const field = (name: string) => String(formData.get(`${p}_${name}`) ?? "").trim();
    const settings: Record<string, unknown> = {};
    if (p === "youtube") {
      const privacy = field("privacy");
      settings.privacy = (PRIVACY as readonly string[]).includes(privacy) ? privacy : "private";
      settings.made_for_kids = formData.get("youtube_made_for_kids") === "on";
      settings.category_id = /^\d{1,3}$/.test(field("category_id")) ? field("category_id") : "22";
    }
    return {
      platform: p,
      social_account_id: field("account") || null,
      title: field("title").slice(0, p === "youtube" ? 100 : 200) || d.title,
      description: field("description").slice(0, 5000),
      hashtags: parseList(field("hashtags").replace(/\s+/g, ","), 30, 100),
      settings,
    };
  });

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_publication", {
    p_org: ctx.organization.id,
    p_brand: d.brand_id,
    p_title: d.title,
    p_notes: d.notes ?? "",
    p_source_asset: d.source_asset_id,
    p_scheduled_at: scheduledAt?.toISOString() ?? null,
    p_targets: targets,
  });
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidateAll();
  redirect(`/publish/${data as string}`);
}

const STATUS_RULES: Partial<Record<PublicationStatus, { action: "publications.edit" | "publications.approve"; label: string }>> = {
  pending_review: { action: "publications.edit", label: "Enviada a revisión." },
  approved: { action: "publications.approve", label: "Aprobada." },
  draft: { action: "publications.edit", label: "Devuelta a borrador." },
};

export async function setPublicationStatus(id: string, status: PublicationStatus): Promise<FormState> {
  const ctx = await requireSession();
  const rule = STATUS_RULES[status];
  if (!rule || !can(ctx.role, rule.action)) return { ok: false, message: "Tu rol no permite este cambio." };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("publications").update({ status }).eq("id", id).select("id");
  if (error) return { ok: false, message: friendlyDbError(error) };
  if (!data?.length) return { ok: false, message: "No se pudo actualizar." };
  // Los destinos acompañan a la publicación mientras no estén programados.
  await supabase
    .from("publication_targets")
    .update({ status })
    .eq("publication_id", id)
    .in("status", ["draft", "pending_review", "approved"]);
  revalidateAll(id);
  return { ok: true, message: rule.label };
}

export async function schedulePublicationAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "publications.approve")) return { ok: false, message: "Tu rol no puede programar." };
  const now = formData.get("when") === "now";
  const local = String(formData.get("scheduled_local") ?? "");
  let at: Date | null = null;
  if (!now) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return { ok: false, message: "Elige fecha y hora." };
    at = zonedLocalToUtc(local, ctx.organization.timezone);
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("schedule_publication", {
    p_publication: id,
    p_at: (at ?? new Date()).toISOString(),
  });
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidateAll(id);
  return { ok: true, message: now ? "En cola para publicarse ahora." : "Programada." };
}

export async function cancelPublicationAction(id: string): Promise<FormState> {
  await requireSession();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("cancel_publication", { p_publication: id });
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidateAll(id);
  return { ok: true, message: "Cancelada." };
}

export async function retryTargetAction(targetId: string, publicationId: string): Promise<FormState> {
  await requireSession();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("retry_publication_target", { p_target: targetId });
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidateAll(publicationId);
  return { ok: true, message: "Reintento en cola." };
}

export async function markPublishedAction(targetId: string, publicationId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  const url = String(formData.get("url") ?? "").trim();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("mark_target_published", { p_target: targetId, p_url: url || null });
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidateAll(publicationId);
  return { ok: true, message: "Marcada como publicada." };
}
