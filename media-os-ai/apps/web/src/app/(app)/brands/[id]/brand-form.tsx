"use client";

import { useActionState } from "react";
import {
  AUDIENCES,
  AUDIENCE_LABELS,
  BRAND_STATUSES,
  BRAND_STATUS_LABELS,
  LANGUAGES,
  LANGUAGE_LABELS,
} from "@media-os/core";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/forms";
import type { Brand, BrandProfile } from "@/lib/types";
import { updateBrand } from "../actions";

function ColorField({ name, label, value, errors }: { name: string; label: string; value: string | null; errors?: string[] }) {
  return (
    <Field label={label} htmlFor={name} errors={errors}>
      <div className="flex items-center gap-2">
        <span className="size-9 shrink-0 rounded-md border border-border" style={{ background: value ?? "transparent" }} aria-hidden="true" />
        <Input id={name} name={name} defaultValue={value ?? ""} placeholder="#D4AF37" pattern="^#[0-9A-Fa-f]{6}$" />
      </div>
    </Field>
  );
}

export function BrandForm({ brand, profile, canEdit }: { brand: Brand; profile: BrandProfile | null; canEdit: boolean }) {
  const [state, action] = useActionState(updateBrand.bind(null, brand.id), initialFormState);
  const e = state.fieldErrors ?? {};
  const list = (v?: string[]) => (v ?? []).join("\n");

  return (
    <form action={action} className="space-y-6">
      <fieldset disabled={!canEdit} className="space-y-6 disabled:opacity-80">
        <Card className="space-y-4">
          <CardTitle>Datos generales</CardTitle>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Nombre" htmlFor="name" errors={e.name}>
              <Input id="name" name="name" defaultValue={brand.name} required maxLength={80} />
            </Field>
            <Field label="Categoría" htmlFor="category" errors={e.category}>
              <Input id="category" name="category" defaultValue={brand.category ?? ""} maxLength={120} />
            </Field>
            <Field label="Estado" htmlFor="status" errors={e.status}>
              <Select id="status" name="status" defaultValue={brand.status}>
                {BRAND_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {BRAND_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Público"
              htmlFor="audience"
              hint={brand.audience === "kids" ? "Contenido dirigido a niños: se aplicarán controles COPPA / “made for kids” al publicar." : undefined}
              errors={e.audience}
            >
              <Select id="audience" name="audience" defaultValue={brand.audience}>
                {AUDIENCES.map((a) => (
                  <option key={a} value={a}>
                    {AUDIENCE_LABELS[a]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Descripción" htmlFor="description" errors={e.description}>
            <Textarea id="description" name="description" defaultValue={brand.description ?? ""} maxLength={2000} />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Idiomas</legend>
            <div className="flex gap-4">
              {LANGUAGES.map((l) => (
                <label key={l} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="languages" value={l} defaultChecked={brand.languages.includes(l)} className="accent-primary" />
                  {LANGUAGE_LABELS[l]}
                </label>
              ))}
            </div>
            <FieldError errors={e.languages} />
          </fieldset>
        </Card>

        <Card className="space-y-4">
          <CardTitle>Identidad visual</CardTitle>
          <div className="grid gap-4 md:grid-cols-3">
            <ColorField name="primary_color" label="Color principal" value={brand.primary_color} errors={e.primary_color} />
            <ColorField name="secondary_color" label="Color secundario" value={brand.secondary_color} errors={e.secondary_color} />
            <ColorField name="accent_color" label="Color de acento" value={brand.accent_color} errors={e.accent_color} />
          </div>
          <Field label="Notas de identidad visual" htmlFor="visual_identity" errors={e.visual_identity}>
            <Textarea id="visual_identity" name="visual_identity" defaultValue={profile?.visual_identity ?? ""} maxLength={1000} />
          </Field>
        </Card>

        <Card className="space-y-4">
          <div>
            <CardTitle>Perfil editorial para la IA</CardTitle>
            <p className="mt-1 text-xs text-muted">
              Se usará en la Fase 3 para generar títulos, descripciones y hashtags propios de esta marca. Listas: un
              elemento por línea o separados por comas.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Tono de voz" htmlFor="tone_of_voice" errors={e.tone_of_voice}>
              <Textarea id="tone_of_voice" name="tone_of_voice" defaultValue={profile?.tone_of_voice ?? ""} maxLength={1000} />
            </Field>
            <Field label="Público objetivo" htmlFor="target_audience" errors={e.target_audience}>
              <Textarea id="target_audience" name="target_audience" defaultValue={profile?.target_audience ?? ""} maxLength={1000} />
            </Field>
            <Field label="Estilo editorial" htmlFor="editorial_style" errors={e.editorial_style}>
              <Textarea id="editorial_style" name="editorial_style" defaultValue={profile?.editorial_style ?? ""} maxLength={2000} />
            </Field>
            <Field label="Temáticas" htmlFor="topics">
              <Textarea id="topics" name="topics" defaultValue={list(profile?.topics)} />
            </Field>
            <Field label="Palabras clave" htmlFor="keywords">
              <Textarea id="keywords" name="keywords" defaultValue={list(profile?.keywords)} />
            </Field>
            <Field label="Restricciones" htmlFor="restrictions" hint="Lo que la IA nunca debe hacer en esta marca.">
              <Textarea id="restrictions" name="restrictions" defaultValue={list(profile?.restrictions)} />
            </Field>
            <Field label="CTA predeterminados" htmlFor="default_ctas">
              <Textarea id="default_ctas" name="default_ctas" defaultValue={list(profile?.default_ctas)} />
            </Field>
            <Field label="Hashtags base" htmlFor="default_hashtags">
              <Textarea id="default_hashtags" name="default_hashtags" defaultValue={list(profile?.default_hashtags)} />
            </Field>
          </div>
        </Card>
      </fieldset>

      {canEdit ? (
        <div className="sticky bottom-0 -mx-4 flex flex-col gap-3 border-t border-border bg-bg/90 px-4 py-3 backdrop-blur sm:flex-row sm:items-center sm:justify-end">
          <div className="flex-1">
            <FormMessage ok={state.ok} message={state.message} />
          </div>
          <SubmitButton>Guardar cambios</SubmitButton>
        </div>
      ) : (
        <p className="text-sm text-muted">Modo lectura: sólo propietario y administradores editan marcas.</p>
      )}
    </form>
  );
}
