import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { can, formatInZone, PLATFORM_LABELS, zonedLocalToUtc, type Platform } from "@media-os/core";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { LoadingBlock, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StatusBadge } from "../publish/status-badge";
import { AddEntryForm, DeleteEntry } from "./calendar-forms";

export const metadata: Metadata = { title: "Calendario editorial" };

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const KIND_LABEL: Record<string, string> = { planning: "Plan", note: "Nota", milestone: "Hito", slot: "Hueco" };

function dayKey(date: Date | string, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    typeof date === "string" ? new Date(date) : date,
  );
}

function shiftMonth(year: number, month: number, delta: number): string {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

interface Item {
  id: string;
  kind: "target" | "entry";
  at: string;
  label: string;
  sub: string;
  status?: string;
  href?: string;
  conflict?: boolean;
  allDay?: boolean;
}

async function CalendarContent({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const [{ month: monthParam }, ctx] = await Promise.all([searchParams, requireSession()]);
  const tz = ctx.organization.timezone;
  const today = dayKey(new Date(), tz);
  const valid = monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam) ? monthParam : today.slice(0, 7);
  const [year, month] = valid.split("-").map(Number) as [number, number];
  const from = zonedLocalToUtc(`${valid}-01T00:00`, tz);
  const to = zonedLocalToUtc(`${shiftMonth(year, month, 1)}-01T00:00`, tz);

  const supabase = await createSupabaseServerClient();
  const [targetsRes, entriesRes, brandsRes] = await Promise.all([
    supabase
      .from("publication_targets")
      .select("id, platform, status, scheduled_at, published_at, title, publication:publications (id, title, brand_id, brand:brands (name))")
      .neq("status", "cancelled")
      .or(
        `and(scheduled_at.gte.${from.toISOString()},scheduled_at.lt.${to.toISOString()}),and(published_at.gte.${from.toISOString()},published_at.lt.${to.toISOString()})`,
      )
      .limit(500),
    supabase
      .from("editorial_calendar")
      .select("id, kind, title, starts_at, all_day, brand:brands (name)")
      .gte("starts_at", from.toISOString())
      .lt("starts_at", to.toISOString())
      .order("starts_at")
      .limit(500),
    supabase.from("brands").select("id, name").neq("status", "archived").order("position"),
  ]);

  const byDay = new Map<string, Item[]>();
  const push = (key: string, item: Item) => byDay.set(key, [...(byDay.get(key) ?? []), item]);
  const slotCount = new Map<string, number>();
  const slotOf = new Map<string, string>();
  for (const t of targetsRes.data ?? []) {
    const p = t.publication as unknown as { id: string; title: string; brand_id: string; brand: { name: string } | null } | null;
    const at = (t.published_at ?? t.scheduled_at)!;
    const key = dayKey(at, tz);
    const slot = `${key}|${p?.brand_id}|${t.platform}`;
    slotCount.set(slot, (slotCount.get(slot) ?? 0) + 1);
    push(key, {
      id: t.id,
      kind: "target",
      at,
      label: t.title ?? p?.title ?? "Publicación",
      sub: `${PLATFORM_LABELS[t.platform as Platform]} · ${p?.brand?.name ?? ""}`,
      status: t.status,
      href: p ? `/publish/${p.id}` : undefined,
      conflict: false,
    });
    slotOf.set(t.id, slot);
  }
  for (const items of byDay.values()) {
    for (const i of items) if (i.kind === "target" && (slotCount.get(slotOf.get(i.id) ?? "") ?? 0) > 1) i.conflict = true;
  }
  for (const e of entriesRes.data ?? []) {
    const brand = e.brand as unknown as { name: string } | null;
    push(dayKey(e.starts_at, tz), {
      id: e.id,
      kind: "entry",
      at: e.starts_at,
      label: e.title,
      sub: `${KIND_LABEL[e.kind] ?? e.kind}${brand ? ` · ${brand.name}` : ""}`,
      allDay: e.all_day,
    });
  }
  for (const items of byDay.values()) items.sort((a, b) => a.at.localeCompare(b.at));

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstWeekday = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${valid}-${String(i + 1).padStart(2, "0")}`),
  ];
  while (cells.length % 7) cells.push(null);
  const monthLabel = new Intl.DateTimeFormat("es-EC", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
  const canEdit = can(ctx.role, "publications.edit");
  const conflicts = [...slotCount.values()].filter((n) => n > 1).length;
  const time = (iso: string) => formatInZone(iso, tz, { timeStyle: "short" });

  return (
    <div className="space-y-6">
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href={`/calendar?month=${shiftMonth(year, month, -1)}`} className="text-sm text-muted hover:text-fg" aria-label="Mes anterior">
              ←
            </Link>
            <CardTitle className="text-base capitalize">{monthLabel}</CardTitle>
            <Link href={`/calendar?month=${shiftMonth(year, month, 1)}`} className="text-sm text-muted hover:text-fg" aria-label="Mes siguiente">
              →
            </Link>
            <Link href="/calendar" className="text-xs text-primary underline">
              Hoy
            </Link>
          </div>
          <p className="text-xs text-muted">
            Zona horaria: {tz}
            {conflicts > 0 ? <span className="ml-2 text-warning">· {conflicts} conflicto(s): varias publicaciones de la misma marca y red el mismo día</span> : null}
          </p>
        </div>
        <div className="overflow-x-auto">
          <div className="grid min-w-[720px] grid-cols-7 gap-px rounded-lg border border-border bg-border text-xs">
            {WEEKDAYS.map((d) => (
              <div key={d} className="bg-surface px-2 py-1 font-medium text-muted">
                {d}
              </div>
            ))}
            {cells.map((key, i) => (
              <div key={key ?? `e${i}`} className={`min-h-24 bg-surface p-1.5 ${key === today ? "ring-1 ring-inset ring-primary" : ""}`}>
                {key ? (
                  <>
                    <div className={`mb-1 text-right ${key === today ? "font-semibold text-primary" : "text-muted"}`}>{Number(key.slice(8))}</div>
                    <ul className="space-y-1">
                      {(byDay.get(key) ?? []).slice(0, 4).map((it) => (
                        <li key={it.id} className={`truncate rounded px-1 py-0.5 ${it.kind === "entry" ? "bg-card text-muted" : it.conflict ? "bg-warning/15 text-warning" : "bg-primary/10"}`}>
                          {it.href ? (
                            <Link href={it.href} title={`${it.label} — ${it.sub}`} className="hover:underline">
                              {it.allDay ? "" : `${time(it.at)} `}
                              {it.label}
                            </Link>
                          ) : (
                            <span title={it.sub}>
                              {it.allDay ? "" : `${time(it.at)} `}
                              {it.label}
                            </span>
                          )}
                        </li>
                      ))}
                      {(byDay.get(key)?.length ?? 0) > 4 ? <li className="text-muted">+{byDay.get(key)!.length - 4} más</li> : null}
                    </ul>
                  </>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card>
        <CardTitle>Agenda del mes</CardTitle>
        {byDay.size === 0 ? (
          <p className="mt-3 text-sm text-muted">Nada planificado este mes.</p>
        ) : (
          <ul className="mt-3 space-y-4">
            {[...byDay.entries()]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([key, items]) => (
                <li key={key}>
                  <p className="mb-1 text-xs font-medium capitalize text-muted">
                    {formatInZone(`${key}T12:00:00Z`, "UTC", { weekday: "long", day: "numeric", month: "long" })}
                  </p>
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {items.map((it) => (
                      <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                        <div>
                          {it.href ? (
                            <Link href={it.href} className="font-medium hover:underline">
                              {it.label}
                            </Link>
                          ) : (
                            <span className="font-medium">{it.label}</span>
                          )}
                          <span className="ml-2 text-xs text-muted">
                            {it.allDay ? "todo el día" : time(it.at)} · {it.sub}
                          </span>
                          {it.conflict ? <Badge tone="warning" className="ml-2">Conflicto</Badge> : null}
                        </div>
                        <div className="flex items-center gap-2">
                          {it.status ? <StatusBadge status={it.status} /> : null}
                          {it.kind === "entry" && canEdit ? <DeleteEntry id={it.id} /> : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
          </ul>
        )}
      </Card>

      {canEdit ? (
        <Card className="space-y-3">
          <CardTitle>Añadir al calendario</CardTitle>
          <p className="text-xs text-muted">
            Para planificar. Las publicaciones aparecen solas al programarlas; para cambiar su fecha, ábrela y usa «Reprogramar».
          </p>
          <AddEntryForm brands={brandsRes.data ?? []} defaultDate={valid === today.slice(0, 7) ? today : `${valid}-01`} />
        </Card>
      ) : null}
    </div>
  );
}

export default function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  return (
    <div className="max-w-6xl">
      <PageHeader title="Calendario editorial" description="Publicaciones programadas y publicadas, planificación y conflictos." />
      <Suspense fallback={<LoadingBlock />}>
        <CalendarContent searchParams={searchParams as Promise<{ month?: string }>} />
      </Suspense>
    </div>
  );
}
