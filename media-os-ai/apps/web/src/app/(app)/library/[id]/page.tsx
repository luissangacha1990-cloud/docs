import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Download, TriangleAlert } from "lucide-react";
import {
  MEDIA_JOB_LABELS,
  MEDIA_KIND_LABELS,
  MEDIA_STATUS_LABELS,
  can,
  formatBytes,
  formatDuration,
  formatInZone,
} from "@media-os/core";
import { AutoRefresh } from "@/components/auto-refresh";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { LoadingBlock } from "@/components/ui/page-header";
import { requireSession } from "@/lib/auth";
import { isUuid, signPaths } from "@/lib/media";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { MediaAsset, MediaJobRow, MediaVariant } from "@/lib/types";
import { KindIcon, statusTone } from "../media-ui";
import { ArchiveButton, DeleteForm, MetadataForm, StudioPanel } from "./asset-forms";
import { ShortsPanel } from "./shorts-panel";

export const metadata: Metadata = { title: "Archivo multimedia" };

const JOB_STATUS: Record<MediaJobRow["status"], { label: string; tone: "neutral" | "warning" | "success" | "danger" | "info" }> = {
  queued: { label: "En cola", tone: "neutral" },
  running: { label: "Procesando", tone: "info" },
  succeeded: { label: "Completado", tone: "success" },
  failed: { label: "Fallido", tone: "danger" },
  cancelled: { label: "Cancelado", tone: "neutral" },
};

export default function AssetPage({ params }: PageProps<"/library/[id]">) {
  return (
    <div className="max-w-6xl">
      <Link href="/library" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden="true" /> Biblioteca
      </Link>
      <Suspense fallback={<LoadingBlock label="Cargando archivo…" />}>
        <AssetDetail params={params} />
      </Suspense>
    </div>
  );
}

async function AssetDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const ctx = await requireSession();
  const supabase = await createSupabaseServerClient();
  const tz = ctx.organization.timezone;

  const { data, error } = await supabase
    .from("media_assets")
    .select("*, brands (name)")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .maybeSingle();
  if (error) throw new Error(`No se pudo cargar el archivo: ${error.message}`);
  if (!data || data.status === "pending_upload") notFound();
  const { brands, ...rest } = data as MediaAsset & { brands: { name: string } | null };
  const asset = rest as MediaAsset;

  const duplicateIds = asset.metadata?.duplicate_of ?? [];
  const [variantsRes, jobsRes, derivedRes, relatedRes, subtitlesRes] = await Promise.all([
    supabase.from("media_variants").select("*").eq("asset_id", id).order("created_at"),
    supabase.from("media_jobs").select("*").eq("asset_id", id).order("created_at", { ascending: false }).limit(20),
    supabase.from("media_assets").select("id, title, original_filename, kind, status").eq("source_asset_id", id).order("created_at", { ascending: false }),
    duplicateIds.length || asset.source_asset_id
      ? supabase
          .from("media_assets")
          .select("id, title, original_filename")
          .in("id", [...duplicateIds, ...(asset.source_asset_id ? [asset.source_asset_id] : [])])
      : Promise.resolve({ data: [] as { id: string; title: string | null; original_filename: string }[] }),
    asset.kind === "video"
      ? supabase
          .from("media_assets")
          .select("id, title, original_filename")
          .eq("organization_id", ctx.organization.id)
          .eq("kind", "subtitle")
          .eq("status", "ready")
          .order("created_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] as { id: string; title: string | null; original_filename: string }[] }),
  ]);
  const variants = (variantsRes.data ?? []) as MediaVariant[];
  const jobs = (jobsRes.data ?? []) as MediaJobRow[];
  const derived = (derivedRes.data ?? []) as Pick<MediaAsset, "id" | "title" | "original_filename" | "kind" | "status">[];
  const related = new Map((relatedRes.data ?? []).map((r) => [r.id, r.title || r.original_filename]));
  const subtitles = (subtitlesRes.data ?? []).map((s) => ({ id: s.id, title: s.title || s.original_filename }));

  const signed = await signPaths(supabase, [asset.storage_path, asset.poster_path]);
  const src = signed.get(asset.storage_path);
  const poster = asset.poster_path ? signed.get(asset.poster_path) : undefined;
  const canEdit = can(ctx.role, "media.upload");
  const canDelete = ctx.role === "owner" || ctx.role === "administrator";
  const busy =
    asset.status === "uploaded" || asset.status === "processing" || jobs.some((j) => j.status === "queued" || j.status === "running");
  const probe = asset.metadata?.probe;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{asset.title || asset.original_filename}</h1>
          <p className="mt-1 text-sm text-muted">
            {brands?.name ?? "Marca"} · {MEDIA_KIND_LABELS[asset.kind]} · subido el {formatInZone(asset.created_at, tz)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={statusTone(asset.status)}>{MEDIA_STATUS_LABELS[asset.status]}</Badge>
          <a href={`/library/${asset.id}/download`} className={buttonClasses("secondary")}>
            <Download className="size-4" aria-hidden="true" /> Descargar
          </a>
        </div>
      </div>

      <AutoRefresh active={busy} />

      {asset.error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          {asset.error}
        </p>
      ) : null}

      {duplicateIds.length ? (
        <div className="flex gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Contenido idéntico a:{" "}
            {duplicateIds.map((d, i) => (
              <span key={d}>
                {i > 0 ? ", " : ""}
                <Link href={`/library/${d}`} className="underline">
                  {related.get(d) ?? "otro archivo"}
                </Link>
              </span>
            ))}
            . Puedes archivar el que sobre.
          </p>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Card className="overflow-hidden p-0">
            <div className="flex min-h-56 items-center justify-center bg-black">
              {src && asset.kind === "video" ? (
                <video controls preload="metadata" poster={poster} src={src} className="max-h-[70vh] w-full" />
              ) : src && (asset.kind === "image" || asset.kind === "thumbnail") ? (
                // eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal de Storage
                <img src={src} alt={asset.title ?? ""} className="max-h-[70vh] object-contain" />
              ) : src && asset.kind === "audio" ? (
                <audio controls preload="metadata" src={src} className="w-full p-6" />
              ) : (
                <div className="flex flex-col items-center gap-2 p-10 text-sm text-muted">
                  <KindIcon kind={asset.kind} />
                  Vista previa no disponible
                </div>
              )}
            </div>
          </Card>
          {canEdit && asset.kind === "video" && asset.status === "ready" ? (
            <StudioPanel assetId={asset.id} durationSeconds={asset.duration_seconds ? Number(asset.duration_seconds) : null} subtitles={subtitles} />
          ) : null}
          {can(ctx.role, "ai.generate") && asset.kind === "video" && asset.status === "ready" ? (
            <ShortsPanel assetId={asset.id} subtitles={subtitles} />
          ) : null}
          {variants.length ? (
            <Card className="space-y-3">
              <CardTitle>Versiones generadas</CardTitle>
              <ul className="divide-y divide-border text-sm">
                {variants.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <span className="font-medium">{v.preset}</span>
                      <span className="ml-2 text-xs text-muted">
                        {v.width && v.height ? `${v.width}×${v.height}` : ""}
                        {v.size_bytes ? ` · ${formatBytes(Number(v.size_bytes))}` : ""}
                      </span>
                      {v.error ? <p className="text-xs text-danger">{v.error}</p> : null}
                    </div>
                    {v.status === "ready" ? (
                      <a href={`/library/${asset.id}/download?variant=${v.id}`} className={buttonClasses("ghost", "px-2 py-1 text-xs")}>
                        <Download className="size-3.5" aria-hidden="true" /> Descargar
                      </a>
                    ) : (
                      <Badge tone={v.status === "failed" ? "danger" : "warning"}>
                        {v.status === "failed" ? "Fallida" : v.status === "processing" ? "Procesando" : "En cola"}
                      </Badge>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>

        <div className="space-y-6 lg:col-span-2">
          <Card className="space-y-3">
            <CardTitle>Información técnica</CardTitle>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted">Archivo</dt>
              <dd className="truncate">{asset.original_filename}</dd>
              <dt className="text-muted">Tamaño</dt>
              <dd>{formatBytes(Number(asset.size_bytes))}</dd>
              {asset.duration_seconds ? (
                <>
                  <dt className="text-muted">Duración</dt>
                  <dd>{formatDuration(Number(asset.duration_seconds))}</dd>
                </>
              ) : null}
              {asset.width && asset.height ? (
                <>
                  <dt className="text-muted">Resolución</dt>
                  <dd>
                    {asset.width}×{asset.height}
                  </dd>
                </>
              ) : null}
              {probe?.video_codec ? (
                <>
                  <dt className="text-muted">Video</dt>
                  <dd>
                    {probe.video_codec}
                    {probe.fps ? ` · ${probe.fps} fps` : ""}
                  </dd>
                </>
              ) : null}
              {probe?.audio_codec ? (
                <>
                  <dt className="text-muted">Audio</dt>
                  <dd>{probe.audio_codec}</dd>
                </>
              ) : null}
              <dt className="text-muted">Tipo MIME</dt>
              <dd>{asset.mime_type}</dd>
              {asset.checksum_sha256 ? (
                <>
                  <dt className="text-muted">SHA-256</dt>
                  <dd className="truncate font-mono text-xs" title={asset.checksum_sha256}>
                    {asset.checksum_sha256.slice(0, 16)}…
                  </dd>
                </>
              ) : null}
              {asset.source_asset_id ? (
                <>
                  <dt className="text-muted">Origen</dt>
                  <dd className="truncate">
                    <Link href={`/library/${asset.source_asset_id}`} className="text-primary hover:underline">
                      {related.get(asset.source_asset_id) ?? "Ver original"}
                    </Link>
                  </dd>
                </>
              ) : null}
            </dl>
          </Card>

          <MetadataForm assetId={asset.id} title={asset.title} description={asset.description} tags={asset.tags} canEdit={canEdit} />

          {derived.length ? (
            <Card className="space-y-2">
              <CardTitle>Archivos derivados</CardTitle>
              <ul className="space-y-1 text-sm">
                {derived.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2">
                    <Link href={`/library/${d.id}`} className="truncate text-primary hover:underline">
                      {d.title || d.original_filename}
                    </Link>
                    <span className="shrink-0 text-xs text-muted">{MEDIA_KIND_LABELS[d.kind]}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {jobs.length ? (
            <Card className="space-y-2">
              <CardTitle>Procesamiento</CardTitle>
              <ul className="divide-y divide-border text-sm">
                {jobs.map((j) => (
                  <li key={j.id} className="py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span>{MEDIA_JOB_LABELS[j.kind]}</span>
                      <Badge tone={JOB_STATUS[j.status].tone}>
                        {JOB_STATUS[j.status].label}
                        {j.status === "running" && j.progress ? ` ${j.progress}%` : ""}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted">
                      {formatInZone(j.created_at, tz)}
                      {j.attempt > 1 ? ` · intento ${j.attempt} de ${j.max_attempts}` : ""}
                    </p>
                    {j.error && j.status !== "succeeded" ? <p className="text-xs text-danger">{j.error}</p> : null}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {canEdit && ["ready", "failed", "uploaded", "archived"].includes(asset.status) ? (
            <Card className="space-y-4">
              <CardTitle>Gestión</CardTitle>
              {asset.status !== "archived" || asset.checksum_sha256 ? <ArchiveButton assetId={asset.id} archived={asset.status === "archived"} /> : null}
              {canDelete ? <DeleteForm assetId={asset.id} /> : null}
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
