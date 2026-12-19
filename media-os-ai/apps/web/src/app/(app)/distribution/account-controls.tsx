"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/forms";
import { disconnectAccountAction } from "./actions";

export function DisconnectAccount({ accountId, platform }: { accountId: string; platform: string }) {
  const [state, action] = useActionState(disconnectAccountAction.bind(null, accountId, platform), initialFormState);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm("¿Desconectar esta cuenta? Las publicaciones programadas en ella fallarán hasta reconectarla.")) e.preventDefault();
      }}
      className="flex items-center gap-2"
    >
      <SubmitButton variant="danger" pendingLabel="Desconectando…">
        Desconectar
      </SubmitButton>
      <FormMessage ok={state.ok} message={state.message} />
    </form>
  );
}
