"use client";

import { useActionState, useState } from "react";
import { AUDIENCES, AUDIENCE_LABELS, LANGUAGES, LANGUAGE_LABELS, slugify } from "@media-os/core";
import { Field, FieldError, FormMessage, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/forms";
import { createBrand } from "../actions";

export function NewBrandForm() {
  const [state, action] = useActionState(createBrand, initialFormState);
  const [slug, setSlug] = useState("");
  const [touched, setTouched] = useState(false);
  return (
    <form action={action} className="space-y-4">
      <Field label="Nombre" htmlFor="name" errors={state.fieldErrors?.name}>
        <Input id="name" name="name" required maxLength={80} onChange={(e) => !touched && setSlug(slugify(e.target.value))} />
      </Field>
      <Field label="Identificador" htmlFor="slug" hint="Único dentro de tu organización." errors={state.fieldErrors?.slug}>
        <Input
          id="slug"
          name="slug"
          required
          value={slug}
          onChange={(e) => {
            setTouched(true);
            setSlug(e.target.value);
          }}
        />
      </Field>
      <Field label="Categoría" htmlFor="category" errors={state.fieldErrors?.category}>
        <Input id="category" name="category" maxLength={120} placeholder="Ej.: Documentales de viajes" />
      </Field>
      <Field label="Público" htmlFor="audience" errors={state.fieldErrors?.audience}>
        <Select id="audience" name="audience" defaultValue="general">
          {AUDIENCES.map((a) => (
            <option key={a} value={a}>
              {AUDIENCE_LABELS[a]}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Idiomas</legend>
        <div className="flex gap-4">
          {LANGUAGES.map((l) => (
            <label key={l} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="languages" value={l} defaultChecked={l === "es"} className="accent-primary" />
              {LANGUAGE_LABELS[l]}
            </label>
          ))}
        </div>
        <FieldError errors={state.fieldErrors?.languages} />
      </fieldset>
      <FormMessage ok={state.ok} message={state.message} />
      <SubmitButton pendingLabel="Creando…">Crear marca</SubmitButton>
    </form>
  );
}
