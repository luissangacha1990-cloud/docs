"use client";

import { useActionState } from "react";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/forms";
import { verifyMfa } from "./actions";

export function MfaForm({ next }: { next?: string }) {
  const [state, action] = useActionState(verifyMfa, initialFormState);
  return (
    <form action={action} className="space-y-4" noValidate>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Field label="Código de verificación" htmlFor="code">
        <Input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          autoFocus
          placeholder="123456"
          className="text-center font-mono text-lg tracking-[0.4em]"
        />
      </Field>
      <FormMessage ok={state.ok} message={state.message} />
      <SubmitButton className="w-full" pendingLabel="Verificando…">
        Verificar
      </SubmitButton>
    </form>
  );
}
