"use client";

import { useActionState } from "react";
import { OctagonPause } from "lucide-react";
import { AUTONOMY_LABELS, AUTONOMY_LEVELS } from "@media-os/core";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/forms";
import type { Organization } from "@/lib/types";
import { setAutomationsPaused, updateOrganization } from "./actions";

export function OrganizationForm({ org, canEdit }: { org: Organization; canEdit: boolean }) {
  const [state, action] = useActionState(updateOrganization, initialFormState);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action}>
      <Card className="space-y-5">
        <CardTitle>Organización</CardTitle>
        <fieldset disabled={!canEdit} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Nombre" htmlFor="name" errors={e.name}>
              <Input id="name" name="name" defaultValue={org.name} required />
            </Field>
            <Field label="Zona horaria" htmlFor="timezone" hint="IANA. Las fechas se guardan en UTC y se muestran en esta zona." errors={e.timezone}>
              <Input id="timezone" name="timezone" defaultValue={org.timezone} required />
            </Field>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Nivel de autonomía</legend>
            <div className="grid gap-3 md:grid-cols-3">
              {AUTONOMY_LEVELS.map((level) => (
                <label
                  key={level}
                  className="flex cursor-pointer gap-3 rounded-lg border border-border bg-bg p-3 text-sm has-[:checked]:border-primary"
                >
                  <input type="radio" name="autonomy_level" value={level} defaultChecked={org.autonomy_level === level} className="mt-0.5 accent-primary" />
                  <span>
                    <span className="block font-medium">{AUTONOMY_LABELS[level].title}</span>
                    <span className="block text-xs text-muted">{AUTONOMY_LABELS[level].description}</span>
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">
              El nivel se guarda ahora; el motor de publicación (Fase 4) lo aplicará. Nunca se publica sin autorización válida.
            </p>
          </fieldset>
        </fieldset>
        {canEdit ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
            <div className="flex-1">
              <FormMessage ok={state.ok} message={state.message} />
            </div>
            <SubmitButton>Guardar</SubmitButton>
          </div>
        ) : null}
      </Card>
    </form>
  );
}

export function KillSwitch({ paused, pausedAtLabel, canEdit }: { paused: boolean; pausedAtLabel: string | null; canEdit: boolean }) {
  const [state, action] = useActionState(setAutomationsPaused, initialFormState);
  return (
    <Card className={paused ? "border-danger/50" : ""}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <OctagonPause className={`size-8 shrink-0 ${paused ? "text-danger" : "text-muted"}`} aria-hidden="true" />
        <div className="flex-1">
          <CardTitle>Interruptor de emergencia</CardTitle>
          <p className="mt-1 text-sm text-muted">
            {paused
              ? `Las automatizaciones están PAUSADAS${pausedAtLabel ? ` desde ${pausedAtLabel}` : ""}. Ninguna publicación automática se ejecutará.`
              : "Detiene inmediatamente todas las publicaciones automáticas y workflows. El motor de publicación lo consulta antes de cada ejecución."}
          </p>
        </div>
        {canEdit ? (
          <form action={action}>
            <input type="hidden" name="paused" value={paused ? "false" : "true"} />
            <SubmitButton variant={paused ? "secondary" : "danger"} pendingLabel="Aplicando…">
              {paused ? "Reanudar automatizaciones" : "Pausar todo"}
            </SubmitButton>
          </form>
        ) : null}
      </div>
      <div className="mt-3">
        <FormMessage ok={state.ok} message={state.message} />
      </div>
    </Card>
  );
}
