"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, zonedLocalToUtc } from "@media-os/core";
import { requireSession } from "@/lib/auth";
import { friendlyDbError, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const noteSchema = z.object({
  title: z.string().trim().min(1, "Escribe un título").max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida"),
  time: z.string().regex(/^\d{2}:\d{2}$/).optional().or(z.literal("")),
  kind: z.enum(["planning", "note", "milestone"]),
  brand_id: z.uuid().optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional(),
});

export async function addCalendarEntry(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "publications.edit")) return { ok: false, message: "Tu rol no puede editar el calendario." };
  const parsed = noteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const d = parsed.data;
  const tz = ctx.organization.timezone;
  const startsAt = zonedLocalToUtc(`${d.date}T${d.time || "00:00"}`, tz);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("editorial_calendar").insert({
    organization_id: ctx.organization.id,
    brand_id: d.brand_id || null,
    kind: d.kind,
    title: d.title,
    notes: d.notes || null,
    starts_at: startsAt.toISOString(),
    all_day: !d.time,
    timezone: tz,
    created_by: ctx.userId,
  });
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidatePath("/calendar");
  return { ok: true, message: "Añadido al calendario." };
}

export async function deleteCalendarEntry(id: string): Promise<FormState> {
  await requireSession();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("editorial_calendar").delete().eq("id", id).select("id");
  if (error) return { ok: false, message: friendlyDbError(error) };
  if (!data?.length) return { ok: false, message: "No se pudo borrar." };
  revalidatePath("/calendar");
  return { ok: true, message: "Borrado." };
}
