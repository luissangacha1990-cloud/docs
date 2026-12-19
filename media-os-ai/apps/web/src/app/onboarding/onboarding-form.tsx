"use client";

import { useActionState, useState } from "react";
import { slugify, DEFAULT_TIMEZONE } from "@media-os/core";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/forms";
import { createOrganization } from "./actions";

export function OnboardingForm() {
  const [state, action] = useActionState(createOrganization, initialFormState);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);

  return (
    <form action={action} className="space-y-4">
      <Field label="Nombre de la organización" htmlFor="name" errors={state.fieldErrors?.name}>
        <Input
          id="name"
          name="name"
          required
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!slugTouched) setSlug(slugify(e.target.value));
          }}
          placeholder="Mi grupo de medios"
        />
      </Field>
      <Field label="Identificador" htmlFor="slug" hint="Minúsculas, números y guiones. No se puede cambiar después." errors={state.fieldErrors?.slug}>
        <Input
          id="slug"
          name="slug"
          required
          value={slug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value);
          }}
        />
      </Field>
      <Field label="Zona horaria" htmlFor="timezone" hint="Formato IANA. Las fechas se guardan en UTC." errors={state.fieldErrors?.timezone}>
        <Input id="timezone" name="timezone" defaultValue={DEFAULT_TIMEZONE} required />
      </Field>
      <FormMessage ok={state.ok} message={state.message} />
      <SubmitButton className="w-full" pendingLabel="Creando…">
        Crear organización y marcas iniciales
      </SubmitButton>
    </form>
  );
}
