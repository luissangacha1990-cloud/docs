"use client";

import { useActionState } from "react";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/forms";
import { confirmTotpEnroll, removeTotpFactor, startTotpEnroll, type EnrollState } from "./security-actions";

const initialEnroll: EnrollState = { ok: false };

export function EnrollTotp() {
  const [started, start] = useActionState(startTotpEnroll, initialEnroll);
  const [confirmed, confirm] = useActionState(confirmTotpEnroll, initialEnroll);

  if (confirmed.done) return <FormMessage ok message={confirmed.message} />;

  if (!started.factorId) {
    return (
      <form action={start} className="space-y-3">
        <FormMessage ok={started.ok} message={started.message} />
        <SubmitButton pendingLabel="Preparando…">Activar verificación en dos pasos</SubmitButton>
      </form>
    );
  }

  return (
    <div className="grid gap-6 sm:grid-cols-[auto_1fr]">
      {/* eslint-disable-next-line @next/next/no-img-element -- QR SVG en data: URI */}
      <img src={started.qr} alt="Código QR para tu app de autenticación" className="size-44 rounded-lg bg-white p-2" />
      <form action={confirm} className="space-y-3">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Escanea el QR con Google Authenticator, 1Password, Authy o similar.</li>
          <li>
            Si no puedes escanearlo, escribe esta clave:{" "}
            <code className="break-all rounded bg-bg px-1 font-mono text-xs text-fg">{started.secret}</code>
          </li>
          <li>Escribe el código de 6 dígitos que muestra la app.</li>
        </ol>
        <input type="hidden" name="factorId" value={started.factorId} />
        <Field label="Código" htmlFor="totp-code">
          <Input
            id="totp-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            className="max-w-40 font-mono tracking-[0.3em]"
          />
        </Field>
        <FormMessage ok={confirmed.ok} message={confirmed.message} />
        <SubmitButton pendingLabel="Verificando…">Confirmar y activar</SubmitButton>
      </form>
    </div>
  );
}

export function RemoveFactor({ factorId }: { factorId: string }) {
  const [state, action] = useActionState(removeTotpFactor.bind(null, factorId), initialFormState);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm("¿Quitar este factor? Tu cuenta quedará protegida sólo con la contraseña.")) e.preventDefault();
      }}
      className="flex items-center gap-3"
    >
      <FormMessage ok={state.ok} message={state.message} />
      <SubmitButton variant="danger" pendingLabel="Quitando…">
        Quitar
      </SubmitButton>
    </form>
  );
}
