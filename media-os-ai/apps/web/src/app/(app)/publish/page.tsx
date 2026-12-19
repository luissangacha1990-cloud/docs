import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { can, formatDuration, formatInZone, PLATFORM_LABELS, type Platform } from "@media-os/core";
import { Card, CardTitle } from "@/components/ui/card";
import { LoadingBlock, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PublishForm, type PublishAccount, type PublishAsset, type PublishBrand } from "./publish-form";
import { StatusBadge } from "./status-badge";

export const metadata: Metadata = { title: "Crear publicación" };

async function PublishContent() {
  const ctx = await requireSession();
  const supabase = await createSupabaseServerClient();
  const [brandsRes, assetsRes, accountsRes, pubsRes] = await Promise.all([
    supabase.from("brands").select("id, name, audience").neq("status", "archived").order("position"),
    supabase
      .from("media_assets")
      .select("id, brand_id, title, original_filename, duration_seconds")
      .eq("kind", "video")
      .eq("status", "ready")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("social_accounts").select("id, brand_id, platform, display_name, handle, status"),
    supabase
      .from("publications")
      .select("id, title, status, scheduled_at, created_at, brand:brands (name), targets:publication_targets (platform)")
      .order("created_at", { ascending: false })
      .limit(25),
  ]);
  const tz = ctx.organization.timezone;
  const brands: PublishBrand[] = (brandsRes.data ?? []).map((b) => ({ id: b.id, name: b.name, audience: b.audience }));
  const assets: PublishAsset[] = (assetsRes.data ?? []).map((a) => ({
    id: a.id,
    brandId: a.brand_id,
    label: a.title || a.original_filename,
    durationLabel: a.duration_seconds ? formatDuration(Number(a.duration_seconds)) : null,
  }));
  const accounts: PublishAccount[] = (accountsRes.data ?? []).map((a) => ({
    id: a.id,
    brandId: a.brand_id,
    platform: a.platform as Platform,
    label: a.display_name ?? a.handle ?? "Cuenta",
    status: a.status,
  }));

  return (
    <div className="space-y-8">
      {can(ctx.role, "publications.edit") ? (
        <PublishForm brands={brands} assets={assets} accounts={accounts} timezone={tz} />
      ) : (
        <Card>
          <p className="text-sm text-muted">Tu rol puede revisar publicaciones, pero no crearlas.</p>
        </Card>
      )}
      <Card>
        <CardTitle>Publicaciones recientes</CardTitle>
        {(pubsRes.data ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-muted">Todavía no hay publicaciones.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {(pubsRes.data ?? []).map((p) => {
              const brand = p.brand as unknown as { name: string } | null;
              const targets = (p.targets as unknown as { platform: Platform }[]) ?? [];
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <Link href={`/publish/${p.id}`} className="font-medium hover:underline">
                      {p.title}
                    </Link>
                    <p className="text-xs text-muted">
                      {brand?.name} · {targets.map((t) => PLATFORM_LABELS[t.platform]).join(", ")}
                      {p.scheduled_at ? ` · ${formatInZone(p.scheduled_at, tz)}` : ""}
                    </p>
                  </div>
                  <StatusBadge status={p.status} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

export default function PublishPage() {
  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Crear publicación"
        description="Un video, varias redes: textos por red, revisión, aprobación y programación."
      />
      <Suspense fallback={<LoadingBlock />}>
        <PublishContent />
      </Suspense>
    </div>
  );
}
