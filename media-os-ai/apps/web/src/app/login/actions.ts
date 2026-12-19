"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const schema = z.object({
  email: z.email("Introduce un email válido"),
  password: z.string().min(1, "Introduce tu contraseña"),
  next: z.string().optional(),
});

/** Sólo se permiten redirecciones internas (evita open redirects). */
function safeNext(next: string | undefined): string {
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")) return next;
  return "/dashboard";
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Datos no válidos" };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error) {
    // Mensaje genérico: no revelar si el email existe.
    return { ok: false, message: "Email o contraseña incorrectos." };
  }
  redirect(safeNext(parsed.data.next));
}
