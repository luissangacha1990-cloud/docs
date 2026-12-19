import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { can, formatInZone, PLATFORM_LABELS, type Platform } from "@media-os/core";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { LoadingBlock, PageHeader } from "@/components/ui/page-header";
import { AutoRefresh } from "@/components/auto-refresh";
import { requireSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StatusBadge } from "../status-badge";
import { CopyButton } from "./copy-button";
import { MarkPublished, RetryTarget, WorkflowControls } from "./controls";

export const metadata: Metadata = { title: "Publicación" };

/** "YYYY-MM-DDTHH:mm" en la zona de la organización, para <input type="datetime-local">. */
function toLocalInput(date: Date, timeZone: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Fecha propuesta al programar: la prevista si es futura; si no, dentro de una hora. */
function defaultScheduleDate(scheduledAt: string | null): Date {
  const now = Date.now();
  const planned = scheduledAt ? new Date(scheduledAt) : null;
  return planned && planned.getTime() > now ? planned : new Date(now + 3600_000);
}

const LEVEL_TONE = { debug: "neutral", info: "info", warning: "warning", error: "danger" } as const;

async function PublicationDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireSession();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createSupabaseServerClient();
  const { data: pub } = await supabase
    .from("publications")
    .select(
      "id, title, notes, status, scheduled_at, approved_at, created_at, source_asset_id, brand:brands (name, audience), asset:media_assets (id, title, original_filename)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!pub) notFound();
  const [targetsRes, logsRes] = await Promise.all([
    supabase
      .from("publication_targets")
      .select(
        "id, platform, status, title, description, hashtags, settings, scheduled_at, published_at, external_url, last_error, attempt_count, account:social_accounts (display_name, status)",
      )
      .eq("publication_id", id)
      .order("platform"),
    supabase
      .from("publication_logs")
      .select("id, level, event, message, created_at, target_id")
      .in(
        "target_id",
        (await supabase.from("publication_targets").select("id").eq("publication_id", id)).data?.map((t) => t.id) ?? [],
      )
      .order("id", { ascending: false })
      .limit(50),
  ]);
  const tz = ctx.organization.timezone;
  const brand = pub.brand as unknown as { name: string; audience: string } | null;
  const asset = pub.asset as unknown as { id: string; title: string | null; original_filename: string } | null;
  const targets = targetsRes.data ?? [];
  const platformOf = new Map(targets.map((t) => [t.id, t.platform as Platform]));
  const canEdit = can(ctx.role, "publications.edit");
  const canApprove = can(ctx.role, "publications.approve");
  const live = ["scheduled", "publishing"].includes(pub.status);
  const defaultLocal = toLocalInput(defaultScheduleDate(pub.scheduled_at), tz);

  return (
    <div className="space-y-6">
      <AutoRefresh active={live} intervalMs={10_000} />
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{pub.title}</h2>
            <p className="text-sm text-muted">
              {brand?.name}
              {brand?.audience === "kids" ? " · infantil" : ""} · video:{" "}
              {asset ? (
                <Link className="underline" href={`/library/${asset.id}`}>
                  {asset.title || asset.original_filename}
                </Link>
              ) : (
                "—"
              )}
              {pub.scheduled_at ? ` · ${formatInZone(pub.scheduled_at, tz)}` : ""}
            </p>
          </div>
          <StatusBadge status={pub.status} />
        </div>
        {pub.notes ? <p className="whitespace-pre-wrap text-sm text-muted">{pub.notes}</p> : null}
        <WorkflowControls id={pub.id} status={pub.status} canEdit={canEdit} canApprove={canApprove} defaultLocal={defaultLocal} timezone={tz} />
      </Card>

      {targets.map((t) => {
        const platform = t.platform as Platform;
        const account = t.account as unknown as { display_name: string | null; status: string } | null;
        const settings = (t.settings ?? {}) as Record<string, unknown>;
        const hashtags = (t.hashtags as string[]) ?? [];
        const fullText = [t.description, hashtags.join(" ")].filter(Boolean).join("\n\n");
        return (
          <Card key={t.id} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>
                {PLATFORM_LABELS[platform]}
                {account ? <span className="ml-2 font-normal text-muted">· {account.display_name}</span> : null}
              </CardTitle>
              <div className="flex items-center gap-2">
                {platform === "youtube" ? (
                  <Badge tone="neutral">
                    {settings.privacy === "public" ? "Público" : settings.privacy === "unlisted" ? "No listado" : "Privado"}
                    {settings.made_for_kids ? " · para niños" : ""}
                  </Badge>
                ) : null}
                <StatusBadge status={t.status} />
              </div>
            </div>
            <dl className="grid gap-2 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <dt className="text-xs text-muted">Título</dt>
                  <dd>{t.title ?? pub.title}</dd>
                </div>
                <CopyButton text={t.title ?? pub.title} />
              </div>
              {fullText ? (
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <dt className="text-xs text-muted">Descripción y hashtags</dt>
                    <dd className="whitespace-pre-wrap">{fullText}</dd>
                  </div>
                  <CopyButton text={fullText} />
                </div>
              ) : null}
            </dl>
            {t.external_url ? (
              <p className="text-sm">
                Enlace:{" "}
                <a className="text-primary underline" href={t.external_url} target="_blank" rel="noreferrer">
                  {t.external_url}
                </a>
              </p>
            ) : t.status === "published" ? (
              <p className="text-sm text-muted">Publicada{t.published_at ? ` el ${formatInZone(t.published_at, tz)}` : ""} (sin enlace: simulación o marcada a mano).</p>
            ) : null}
            {t.last_error ? <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{t.last_error}</p> : null}
            <div className="flex flex-wrap items-center gap-3">
              {t.status === "manual_action_required" && asset ? (
                <a className="text-sm text-primary underline" href={`/library/${asset.id}/download`}>
                  Descargar el video
                </a>
              ) : null}
              {t.status === "manual_action_required" && (canEdit || canApprove) ? <MarkPublished targetId={t.id} publicationId={pub.id} /> : null}
              {(t.status === "failed" || t.status === "manual_action_required") && canApprove ? (
                <RetryTarget targetId={t.id} publicationId={pub.id} />
              ) : null}
            </div>
          </Card>
        );
      })}

      <Card>
        <CardTitle>Registro</CardTitle>
        {(logsRes.data ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-muted">Sin eventos todavía.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {(logsRes.data ?? []).map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted">{formatInZone(l.created_at, tz)}</span>
                <Badge tone={LEVEL_TONE[l.level as keyof typeof LEVEL_TONE] ?? "neutral"}>
                  {l.target_id ? PLATFORM_LABELS[platformOf.get(l.target_id) ?? "youtube"] : "—"}
                </Badge>
                <span className="font-mono text-xs">{l.event}</span>
                <span className="text-muted">{l.message}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

export default function PublicationPage({ params }: PageProps<"/publish/[id]">) {
  return (
    <div className="max-w-5xl">
      <PageHeader title="Publicación" description="Revisión, aprobación, programación y seguimiento por red." />
      <Suspense fallback={<LoadingBlock />}>
        <PublicationDetail params={params} />
      </Suspense>
    </div>
  );
}
