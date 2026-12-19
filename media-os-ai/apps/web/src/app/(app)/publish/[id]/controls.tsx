"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState, type FormState } from "@/lib/forms";
import {
  cancelPublicationAction,
  markPublishedAction,
  retryTargetAction,
  schedulePublicationAction,
  setPublicationStatus,
} from "../actions";

function ActionButton({
  action,
  label,
  pending,
  variant = "secondary",
  confirmText,
}: {
  action: () => Promise<FormState>;
  label: string;
  pending: string;
  variant?: "primary" | "secondary" | "danger" | "gold";
  confirmText?: string;
}) {
  const [state, run] = useActionState(action, initialFormState);
  return (
    <form
      action={run}
      onSubmit={(e) => {
        if (confirmText && !confirm(confirmText)) e.preventDefault();
      }}
      className="space-y-2"
    >
      <SubmitButton variant={variant} pendingLabel={pending}>
        {label}
      </SubmitButton>
      <FormMessage ok={state.ok} message={state.message} />
    </form>
  );
}

export function WorkflowControls({
  id,
  status,
  canEdit,
  canApprove,
  defaultLocal,
  timezone,
}: {
  id: string;
  status: string;
  canEdit: boolean;
  canApprove: boolean;
  defaultLocal: string;
  timezone: string;
}) {
  const [scheduleState, schedule] = useActionState(schedulePublicationAction.bind(null, id), initialFormState);
  const cancellable = !["published", "cancelled", "publishing"].includes(status);
  return (
    <div className="flex flex-wrap items-start gap-3">
      {status === "draft" && canEdit ? (
        <ActionButton action={setPublicationStatus.bind(null, id, "pending_review")} label="Enviar a revisión" pending="Enviando…" variant="primary" />
      ) : null}
      {status === "pending_review" && canApprove ? (
        <ActionButton action={setPublicationStatus.bind(null, id, "approved")} label="Aprobar" pending="Aprobando…" variant="primary" />
      ) : null}
      {(status === "pending_review" || status === "approved") && canEdit ? (
        <ActionButton action={setPublicationStatus.bind(null, id, "draft")} label="Volver a borrador" pending="…" />
      ) : null}
      {(status === "approved" || status === "scheduled") && canApprove ? (
        <form action={schedule} className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-3">
          <label className="text-sm">
            <span className="mb-1 block text-xs text-muted">Fecha y hora ({timezone})</span>
            <Input type="datetime-local" name="scheduled_local" defaultValue={defaultLocal} className="w-auto" />
          </label>
          <SubmitButton variant="gold" pendingLabel="Programando…">
            {status === "scheduled" ? "Reprogramar" : "Programar"}
          </SubmitButton>
          <Button type="submit" name="when" value="now" variant="secondary">
            Publicar ahora
          </Button>
          <div className="basis-full">
            <FormMessage ok={scheduleState.ok} message={scheduleState.message} />
          </div>
        </form>
      ) : null}
      {cancellable && (canEdit || canApprove) ? (
        <ActionButton
          action={cancelPublicationAction.bind(null, id)}
          label="Cancelar publicación"
          pending="Cancelando…"
          variant="danger"
          confirmText="¿Cancelar esta publicación? Los destinos pendientes no se publicarán."
        />
      ) : null}
    </div>
  );
}

export function RetryTarget({ targetId, publicationId }: { targetId: string; publicationId: string }) {
  return <ActionButton action={retryTargetAction.bind(null, targetId, publicationId)} label="Reintentar" pending="…" />;
}

export function MarkPublished({ targetId, publicationId }: { targetId: string; publicationId: string }) {
  const [open, setOpen] = useState(false);
  const [state, run] = useActionState(markPublishedAction.bind(null, targetId, publicationId), initialFormState);
  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Ya lo publiqué
      </Button>
    );
  }
  return (
    <form action={run} className="flex flex-wrap items-center gap-2">
      <Input name="url" type="url" placeholder="https://… (enlace de la publicación)" className="w-72" />
      <SubmitButton pendingLabel="Guardando…">Marcar publicada</SubmitButton>
      <FormMessage ok={state.ok} message={state.message} />
    </form>
  );
}
