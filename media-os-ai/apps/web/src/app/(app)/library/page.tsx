import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  MEDIA_KINDS,
  MEDIA_KIND_LABELS,
  MEDIA_STATUSES,
  MEDIA_STATUS_LABELS,
  can,
  formatBytes,
  formatDuration,
  formatInZone,
  zonedLocalToUtc,
  type MediaKind,
  type MediaStatus,
} from "@media-os/core";
import { AutoRefresh } from "@/components/auto-refresh";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/form";
import { LoadingBlock, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/auth";
import { isUuid, maxUploadBytes, signPaths } from "@/lib/media";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { MediaAsset, StorageUsage } from "@/lib/types";
import { KindIcon, statusTone } from "./media-ui";
import { UploadPanel } from "./upload-panel";

export const metadata: Metadata = { title: "Biblioteca multimedia" };

const PAGE_SIZE = 48;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default function LibraryPage({ searchParams }: PageProps<"/library">) {
  return (
    <>
      <PageHeader
        title="Biblioteca multimedia"
        description="Videos, imágenes, miniaturas, audio y subtítulos de todas tus marcas, en almacenamiento privado."
      />
      <Suspense fallback={<LoadingBlock label="Cargando biblioteca…" />}>
        <Library searchParams={searchParams} />
      </Suspense>
    </>
  );
}

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function Library({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const ctx = await requireSession();
  const supabase = await createSupabaseServerClient();
  const tz = ctx.organization.timezone;

  const filters = {
    brand: isUuid(one(sp.brand)) ? one(sp.brand) : "",
    kind: (MEDIA_KINDS as readonly string[]).includes(one(sp.kind)) ? (one(sp.kind) as MediaKind) : "",
    status: (MEDIA_STATUSES as readonly string[]).includes(one(sp.status)) ? (one(sp.status) as MediaStatus) : "",
    q: one(sp.q).trim().slice(0, 100),
    from: DATE.test(one(sp.from)) ? one(sp.from) : "",
    to: DATE.test(one(sp.to)) ? one(sp.to) : "",
  };

  let query = supabase
    .from("media_assets")
    .select("*")
    .eq("organization_id", ctx.organization.id)
    .neq("status", "pending_upload")
    .order("created_at", { ascending: false })
    .limit(PAGE_SIZE);
  if (filters.brand) query = query.eq("brand_id", filters.brand);
  if (filters.kind) query = query.eq("kind", filters.kind);
  query = filters.status ? query.eq("status", filters.status) : query.neq("status", "archived");
  if (filters.q) {
    // Se eliminan los caracteres con significado en la sintaxis de filtros de PostgREST.
    const term = filters.q.replace(/[,()*%\\:"']/g, " ").trim();
    if (term) query = query.or(`title.ilike.*${term}*,original_filename.ilike.*${term}*`);
  }
  if (filters.from) query = query.gte("created_at", zonedLocalToUtc(`${filters.from}T00:00`, tz).toISOString());
  if (filters.to) {
    const end = zonedLocalToUtc(`${filters.to}T00:00`, tz);
    query = query.lt("created_at", new Date(end.getTime() + 24 * 3600 * 1000).toISOString());
  }

  const [assetsRes, brandsRes, usageRes] = await Promise.all([
    query,
    supabase.from("brands").select("id, name, status").eq("organization_id", ctx.organization.id).neq("status", "archived").order("position"),
    supabase.rpc("storage_usage", { p_org: ctx.organization.id }),
  ]);
  if (assetsRes.error) throw new Error(`No se pudo cargar la biblioteca: ${assetsRes.error.message}`);
  const assets = (assetsRes.data ?? []) as MediaAsset[];
  const brands = (brandsRes.data ?? []) as { id: string; name: string }[];
  const brandName = new Map(brands.map((b) => [b.id, b.name]));
  const usage = usageRes.data as StorageUsage | null;
  const posters = await signPaths(supabase, assets.map((a) => a.poster_path));
  const processing = assets.some((a) => a.status === "uploaded" || a.status === "processing");
  const canUpload = can(ctx.role, "media.upload");
  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {canUpload ? (
            brands.length ? (
              <UploadPanel brands={brands} maxBytes={maxUploadBytes()} defaultBrandId={filters.brand || undefined} />
            ) : (
              <Card>Crea o activa una marca antes de subir archivos.</Card>
            )
          ) : (
            <Card className="text-sm text-muted">Tu rol permite consultar la biblioteca, pero no subir archivos.</Card>
          )}
        </div>
        {usage ? <UsageCard usage={usage} /> : null}
      </div>

      <form method="get" className="grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6" role="search">
        <div className="lg:col-span-2">
          <Label htmlFor="q">Buscar</Label>
          <Input id="q" name="q" type="search" defaultValue={filters.q} placeholder="Título o nombre de archivo" />
        </div>
        <div>
          <Label htmlFor="brand">Marca</Label>
          <Select id="brand" name="brand" defaultValue={filters.brand}>
            <option value="">Todas</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="kind">Formato</Label>
          <Select id="kind" name="kind" defaultValue={filters.kind}>
            <option value="">Todos</option>
            {MEDIA_KINDS.map((k) => (
              <option key={k} value={k}>
                {MEDIA_KIND_LABELS[k]}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="status">Estado</Label>
          <Select id="status" name="status" defaultValue={filters.status}>
            <option value="">Activos</option>
            {MEDIA_STATUSES.filter((s) => s !== "pending_upload").map((s) => (
              <option key={s} value={s}>
                {MEDIA_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:col-span-2 lg:col-span-1 lg:grid-cols-1">
          <div>
            <Label htmlFor="from">Desde</Label>
            <Input id="from" name="from" type="date" defaultValue={filters.from} />
          </div>
          <div>
            <Label htmlFor="to">Hasta</Label>
            <Input id="to" name="to" type="date" defaultValue={filters.to} />
          </div>
        </div>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-6">
          <button type="submit" className={buttonClasses("secondary")}>
            Filtrar
          </button>
          {hasFilters ? (
            <Link href="/library" className={buttonClasses("ghost")}>
              Quitar filtros
            </Link>
          ) : null}
        </div>
      </form>

      <AutoRefresh active={processing} />

      {assets.length === 0 ? (
        <Card className="py-12 text-center text-sm text-muted">
          {hasFilters ? "Ningún archivo coincide con los filtros." : "La biblioteca está vacía. Sube tu primer archivo."}
        </Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {assets.map((a) => (
            <li key={a.id}>
              <Link href={`/library/${a.id}`} className="group block h-full">
                <Card className="h-full overflow-hidden p-0 transition-colors group-hover:border-muted/50">
                  <div className="relative flex aspect-video items-center justify-center bg-bg">
                    {a.poster_path && posters.get(a.poster_path) ? (
                      // eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal de Storage
                      <img src={posters.get(a.poster_path)} alt="" className="size-full object-contain" loading="lazy" />
                    ) : (
                      <KindIcon kind={a.kind} />
                    )}
                    {a.duration_seconds ? (
                      <span className="absolute right-2 bottom-2 rounded bg-black/70 px-1.5 py-0.5 text-xs">
                        {formatDuration(Number(a.duration_seconds))}
                      </span>
                    ) : null}
                  </div>
                  <div className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="line-clamp-2 text-sm font-medium">{a.title || a.original_filename}</h2>
                      <Badge tone={statusTone(a.status)} className="shrink-0">
                        {MEDIA_STATUS_LABELS[a.status]}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted">
                      {brandName.get(a.brand_id) ?? "Marca"} · {MEDIA_KIND_LABELS[a.kind]} · {formatBytes(Number(a.size_bytes))}
                      {a.width && a.height ? ` · ${a.width}×${a.height}` : ""}
                    </p>
                    <p className="text-xs text-muted">{formatInZone(a.created_at, tz)}</p>
                    {a.metadata?.duplicate_of?.length ? <Badge tone="warning">Posible duplicado</Badge> : null}
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {assets.length === PAGE_SIZE ? (
        <p className="text-center text-xs text-muted">Se muestran los {PAGE_SIZE} más recientes. Usa los filtros para acotar.</p>
      ) : null}
    </div>
  );
}

function UsageCard({ usage }: { usage: StorageUsage }) {
  const used = Number(usage.assets_bytes) + Number(usage.variants_bytes);
  const quota = Number(usage.quota_bytes);
  const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
  return (
    <Card className="space-y-3">
      <h2 className="text-sm font-semibold">Almacenamiento</h2>
      <p className="text-2xl font-semibold">
        {formatBytes(used)} <span className="text-sm font-normal text-muted">de {formatBytes(quota)}</span>
      </p>
      <div className="h-2 overflow-hidden rounded-full bg-bg" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Uso de la cuota">
        <div className={`h-full ${pct >= 90 ? "bg-danger" : pct >= 75 ? "bg-warning" : "bg-primary"}`} style={{ width: `${pct}%` }} />
      </div>
      <dl className="grid grid-cols-2 gap-1 text-xs text-muted">
        {MEDIA_KINDS.filter((k) => usage.by_kind?.[k]).map((k) => (
          <div key={k} className="contents">
            <dt>{MEDIA_KIND_LABELS[k]}</dt>
            <dd className="text-right">{formatBytes(Number(usage.by_kind[k]))}</dd>
          </div>
        ))}
        {Number(usage.variants_bytes) > 0 ? (
          <div className="contents">
            <dt>Versiones generadas</dt>
            <dd className="text-right">{formatBytes(Number(usage.variants_bytes))}</dd>
          </div>
        ) : null}
      </dl>
      <p className="text-xs text-muted">{usage.count} archivos activos. Cuota ajustable por organización.</p>
    </Card>
  );
}
