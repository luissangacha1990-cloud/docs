import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  Activity,
  CalendarClock,
  CircleCheck,
  CircleX,
  ClipboardCheck,
  Link2,
  Tags,
  Video,
  type LucideIcon,
} from "lucide-react";
import { BRAND_STATUS_LABELS, formatInZone } from "@media-os/core";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { LoadingBlock, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AuditLogEntry, Brand, DashboardMetrics } from "@/lib/types";
import { describeActivity } from "./activity";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Estado operativo de tus marcas y publicaciones. Todos los indicadores salen de la base de datos."
        actions={
          <Link href="/publish" className={buttonClasses("primary")} title="Smart Publisher: pendiente (Fases 2–4)">
            Nueva publicación
            <span className="rounded bg-white/20 px-1.5 text-[10px] uppercase tracking-wide">Próximamente</span>
          </Link>
        }
      />
      <Suspense fallback={<LoadingBlock label="Cargando indicadores…" />}>
        <DashboardContent />
      </Suspense>
    </>
  );
}

async function DashboardContent() {
  const ctx = await requireSession();
  const supabase = await createSupabaseServerClient();
  const orgId = ctx.organization.id;

  const [metricsRes, brandsRes, activityRes] = await Promise.all([
    supabase.rpc("dashboard_metrics", { p_org: orgId }),
    supabase
      .from("brands")
      .select("id, name, slug, status, category, primary_color, accent_color, audience")
      .eq("organization_id", orgId)
      .neq("status", "archived")
      .order("position"),
    supabase
      .from("audit_logs")
      .select("id, actor_id, action, entity_type, entity_id, changes, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  if (metricsRes.error) throw new Error(`No se pudieron cargar los indicadores: ${metricsRes.error.message}`);
  const m = metricsRes.data as DashboardMetrics;
  const brands = (brandsRes.data ?? []) as Pick<Brand, "id" | "name" | "slug" | "status" | "category" | "primary_color" | "accent_color" | "audience">[];
  const activity = (activityRes.data ?? []) as AuditLogEntry[];
  const tz = ctx.organization.timezone;

  const stats: { label: string; value: number; icon: LucideIcon; tone?: string; hint?: string }[] = [
    { label: "Marcas activas", value: m.active_brands, icon: Tags, hint: m.pending_setup_brands ? `${m.pending_setup_brands} por configurar` : undefined },
    { label: "Cuentas conectadas", value: m.connected_accounts, icon: Link2, hint: m.connected_accounts === 0 ? "Conexiones en Fase 4" : undefined },
    { label: "Videos disponibles", value: m.videos_available, icon: Video },
    { label: "Programadas", value: m.scheduled, icon: CalendarClock },
    { label: "Publicadas", value: m.published, icon: CircleCheck, tone: m.published > 0 ? "text-success" : undefined },
    { label: "Fallidas", value: m.failed, icon: CircleX, tone: m.failed > 0 ? "text-danger" : undefined },
    { label: "Pendientes de aprobación", value: m.pending_review, icon: ClipboardCheck, tone: m.pending_review > 0 ? "text-gold" : undefined },
  ];

  return (
    <div className="space-y-6">
      <section aria-label="Indicadores principales" className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {stats.map((s) => (
          <Card key={s.label} className="p-4">
            <div className="flex items-center justify-between text-muted">
              <span className="text-xs">{s.label}</span>
              <s.icon className="size-4" aria-hidden="true" />
            </div>
            <p className={`mt-2 text-3xl font-semibold tabular-nums ${s.tone ?? ""}`}>{s.value}</p>
            {s.hint ? <p className="mt-1 text-[11px] text-muted">{s.hint}</p> : null}
          </Card>
        ))}
      </section>
      <p className="-mt-3 text-[11px] text-muted">
        Actualizado: {formatInZone(m.generated_at, tz)} ({tz})
      </p>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <CardTitle>Marcas</CardTitle>
            <Link href="/brands" className="text-xs text-primary hover:underline">
              Gestionar marcas
            </Link>
          </div>
          <ul className="divide-y divide-border">
            {brands.map((b) => (
              <li key={b.id}>
                <Link href={`/brands/${b.id}`} className="flex items-center gap-3 py-3 hover:bg-card/40">
                  <span
                    className="size-8 shrink-0 rounded-md border border-border"
                    style={{ background: b.primary_color ?? "transparent", boxShadow: b.accent_color ? `inset 0 -6px 0 ${b.accent_color}` : undefined }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{b.name}</span>
                    <span className="block truncate text-xs text-muted">{b.category ?? "Sin categoría"}</span>
                  </span>
                  {b.audience === "kids" ? <Badge tone="info">Infantil</Badge> : null}
                  <Badge tone={b.status === "active" ? "success" : "warning"}>{BRAND_STATUS_LABELS[b.status]}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="lg:col-span-2">
          <div className="mb-4 flex items-center gap-2">
            <Activity className="size-4 text-muted" aria-hidden="true" />
            <CardTitle>Actividad reciente</CardTitle>
          </div>
          {activity.length === 0 ? (
            <p className="text-sm text-muted">
              {ctx.role === "owner" || ctx.role === "administrator"
                ? "Aún no hay actividad registrada."
                : "La actividad detallada es visible para propietario y administradores."}
            </p>
          ) : (
            <ol className="space-y-3">
              {activity.map((a) => {
                const d = describeActivity(a);
                return (
                  <li key={a.id} className="flex gap-3 text-sm">
                    <span className={`mt-1.5 size-2 shrink-0 rounded-full ${d.dot}`} aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block">{d.text}</span>
                      <time className="text-xs text-muted" dateTime={a.created_at}>
                        {formatInZone(a.created_at, tz)}
                      </time>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}
