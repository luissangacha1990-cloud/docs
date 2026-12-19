import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { AUDIENCE_LABELS, BRAND_STATUS_LABELS, LANGUAGE_LABELS, brandSetupGaps, can } from "@media-os/core";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadingBlock, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Brand, BrandProfile } from "@/lib/types";

export const metadata: Metadata = { title: "Marcas" };

export default function BrandsPage() {
  return (
    <>
      <PageHeader
        title="Marcas"
        description="Cada marca tiene su identidad editorial independiente. La IA nunca mezcla marcas."
        actions={
          <Suspense fallback={null}>
            <NewBrandButton />
          </Suspense>
        }
      />
      <Suspense fallback={<LoadingBlock label="Cargando marcas…" />}>
        <BrandGrid />
      </Suspense>
    </>
  );
}

async function NewBrandButton() {
  const ctx = await requireSession();
  if (!can(ctx.role, "brands.create")) return null;
  return (
    <Link href="/brands/new" className={buttonClasses("primary")}>
      <Plus className="size-4" aria-hidden="true" /> Nueva marca
    </Link>
  );
}

type BrandRow = Brand & { brand_profiles: Pick<BrandProfile, "tone_of_voice" | "target_audience"> | null };

async function BrandGrid() {
  const ctx = await requireSession();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("brands")
    .select("*, brand_profiles (tone_of_voice, target_audience)")
    .eq("organization_id", ctx.organization.id)
    .order("position");
  if (error) throw new Error(`No se pudieron cargar las marcas: ${error.message}`);
  const brands = (data ?? []) as BrandRow[];
  const active = brands.filter((b) => b.status !== "archived");
  const archived = brands.filter((b) => b.status === "archived");

  return (
    <div className="space-y-8">
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {active.map((b) => (
          <BrandCard key={b.id} brand={b} />
        ))}
      </ul>
      {archived.length ? (
        <section>
          <h2 className="mb-3 text-sm font-semibold text-muted">Archivadas</h2>
          <ul className="grid gap-4 opacity-70 sm:grid-cols-2 xl:grid-cols-3">
            {archived.map((b) => (
              <BrandCard key={b.id} brand={b} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function BrandCard({ brand: b }: { brand: BrandRow }) {
  const gaps = brandSetupGaps(b, b.brand_profiles);
  const colors = [b.primary_color, b.secondary_color, b.accent_color].filter(Boolean) as string[];
  return (
    <li>
      <Link href={`/brands/${b.id}`} className="block h-full">
        <Card className="h-full transition-colors hover:border-muted/50">
          <div className="mb-4 flex h-2 overflow-hidden rounded-full bg-card" aria-hidden="true">
            {colors.map((c) => (
              <span key={c} className="flex-1" style={{ background: c }} />
            ))}
          </div>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="truncate font-semibold">{b.name}</h2>
              <p className="truncate text-sm text-muted">{b.category ?? "Sin categoría"}</p>
            </div>
            <Badge tone={b.status === "active" ? "success" : b.status === "archived" ? "neutral" : "warning"}>
              {BRAND_STATUS_LABELS[b.status]}
            </Badge>
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            <Badge tone={b.audience === "kids" ? "info" : "neutral"}>{AUDIENCE_LABELS[b.audience]}</Badge>
            {b.languages.map((l) => (
              <Badge key={l}>{LANGUAGE_LABELS[l]}</Badge>
            ))}
          </div>
          {gaps.length && b.status !== "archived" ? (
            <p className="mt-4 text-xs text-warning">Falta: {gaps.join(", ")}</p>
          ) : null}
        </Card>
      </Link>
    </li>
  );
}
