import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { can } from "@media-os/core";
import { LoadingBlock, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Brand, BrandProfile } from "@/lib/types";
import { BrandForm } from "./brand-form";

export const metadata: Metadata = { title: "Editar marca" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function BrandEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const ctx = await requireSession();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("brands")
    .select("*, brand_profiles (*)")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .maybeSingle();
  if (error) throw new Error(`No se pudo cargar la marca: ${error.message}`);
  if (!data) notFound();
  const { brand_profiles, ...brand } = data as Brand & { brand_profiles: BrandProfile | null };

  return (
    <>
      <PageHeader title={brand.name} description={brand.category ?? "Configura la identidad de esta marca."} />
      <BrandForm brand={brand} profile={brand_profiles} canEdit={can(ctx.role, "brands.update")} />
    </>
  );
}

export default function BrandPage({ params }: PageProps<"/brands/[id]">) {
  return (
    <div className="max-w-4xl">
      <Link href="/brands" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden="true" /> Marcas
      </Link>
      <Suspense fallback={<LoadingBlock label="Cargando marca…" />}>
        <BrandEditor params={params} />
      </Suspense>
    </div>
  );
}
