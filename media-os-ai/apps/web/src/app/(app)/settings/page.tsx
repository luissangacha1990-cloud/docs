import type { Metadata } from "next";
import { Suspense } from "react";
import { ROLE_LABELS, can, formatInZone } from "@media-os/core";
import { Card, CardTitle } from "@/components/ui/card";
import { LoadingBlock, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/auth";
import { SecurityCard } from "./security-card";
import { KillSwitch, OrganizationForm } from "./settings-forms";

export const metadata: Metadata = { title: "Configuración" };

async function SettingsContent() {
  const ctx = await requireSession();
  const org = ctx.organization;
  const canEdit = can(ctx.role, "organization.update");
  return (
    <div className="space-y-6">
      <KillSwitch
        paused={org.automations_paused}
        pausedAtLabel={org.automations_paused_at ? formatInZone(org.automations_paused_at, org.timezone) : null}
        canEdit={canEdit}
      />
      <OrganizationForm org={org} canEdit={canEdit} />
      <SecurityCard timezone={org.timezone} />
      <Card>
        <CardTitle>Cuenta</CardTitle>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-muted">Usuario</dt>
            <dd>{ctx.email}</dd>
          </div>
          <div>
            <dt className="text-muted">Rol</dt>
            <dd>{ROLE_LABELS[ctx.role]}</dd>
          </div>
          <div>
            <dt className="text-muted">Identificador</dt>
            <dd className="font-mono">{org.slug}</dd>
          </div>
          <div>
            <dt className="text-muted">Plan</dt>
            <dd>{org.plan === "private" ? "Uso privado" : org.plan}</dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-muted">
          Gestión de miembros e invitaciones: pendiente (la estructura de roles ya está activa en la base de datos).
        </p>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className="max-w-5xl">
      <PageHeader title="Configuración" description="Organización, autonomía y controles de seguridad." />
      <Suspense fallback={<LoadingBlock />}>
        <SettingsContent />
      </Suspense>
    </div>
  );
}
