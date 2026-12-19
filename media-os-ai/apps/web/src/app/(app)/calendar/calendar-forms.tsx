"use client";

import { useActionState } from "react";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/forms";
import { addCalendarEntry, deleteCalendarEntry } from "./actions";

export function AddEntryForm({ brands, defaultDate }: { brands: { id: string; name: string }[]; defaultDate: string }) {
  const [state, action] = useActionState(addCalendarEntry, initialFormState);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-6 sm:items-end">
      <div className="sm:col-span-2">
        <Field label="Título" htmlFor="cal-title">
          <Input id="cal-title" name="title" required maxLength={200} placeholder="Grabar episodio 13" />
        </Field>
      </div>
      <Field label="Día" htmlFor="cal-date">
        <Input id="cal-date" name="date" type="date" required defaultValue={defaultDate} />
      </Field>
      <Field label="Hora (opcional)" htmlFor="cal-time">
        <Input id="cal-time" name="time" type="time" />
      </Field>
      <Field label="Tipo" htmlFor="cal-kind">
        <Select id="cal-kind" name="kind" defaultValue="planning">
          <option value="planning">Planificación</option>
          <option value="note">Nota</option>
          <option value="milestone">Hito</option>
        </Select>
      </Field>
      <Field label="Marca" htmlFor="cal-brand">
        <Select id="cal-brand" name="brand_id" defaultValue="">
          <option value="">Todas</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex items-center gap-3 sm:col-span-6">
        <SubmitButton pendingLabel="Añadiendo…">Añadir</SubmitButton>
        <FormMessage ok={state.ok} message={state.message} />
      </div>
    </form>
  );
}

export function DeleteEntry({ id }: { id: string }) {
  const [state, action] = useActionState(deleteCalendarEntry.bind(null, id), initialFormState);
  return (
    <form action={action} className="inline">
      <button type="submit" className="text-xs text-muted hover:text-danger" aria-label="Borrar entrada">
        ✕
      </button>
      {state.message && !state.ok ? <span className="text-xs text-danger"> {state.message}</span> : null}
    </form>
  );
}
