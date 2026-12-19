import { LogOut, OctagonPause } from "lucide-react";
import { ROLE_LABELS } from "@media-os/core";
import Link from "next/link";
import { getSessionContext } from "@/lib/auth";

/** Zona del encabezado que depende de la sesión (se transmite tras Suspense). */
export async function UserMenu() {
  const ctx = await getSessionContext();
  if (!ctx) return null;
  return (
    <div className="flex items-center gap-3">
      {ctx.organization.automations_paused ? (
        <Link
          href="/settings"
          className="hidden items-center gap-1.5 rounded-full border border-danger/40 bg-danger/10 px-3 py-1 text-xs font-medium text-danger sm:flex"
        >
          <OctagonPause className="size-3.5" aria-hidden="true" /> Automatizaciones en pausa
        </Link>
      ) : null}
      <div className="hidden text-right sm:block">
        <p className="text-sm font-medium leading-tight">{ctx.fullName ?? ctx.email}</p>
        <p className="text-xs text-muted">
          {ctx.organization.name} · {ROLE_LABELS[ctx.role]}
        </p>
      </div>
      <form action="/auth/signout" method="post">
        <button
          type="submit"
          className="rounded-lg p-2 text-muted hover:bg-card hover:text-fg"
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
        >
          <LogOut className="size-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
