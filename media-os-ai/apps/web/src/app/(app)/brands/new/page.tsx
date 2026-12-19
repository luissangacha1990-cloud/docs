import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { can } from "@media-os/core";
import { Card } from "@/components/ui/card";
import { LoadingBlock, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/auth";
import { NewBrandForm } from "./new-brand-form";

export const metadata: Metadata = { title: "Nueva marca" };

async function Gate() {
  const ctx = await requireSession();
  if (!can(ctx.role, "brands.create")) {
    return <p className="text-sm text-muted">Sólo el propietario o un administrador pueden crear marcas.</p>;
  }
  return <NewBrandForm />;
}

export default function NewBrandPage() {
  return (
    <div className="max-w-xl">
      <Link href="/brands" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden="true" /> Marcas
      </Link>
      <PageHeader title="Nueva marca" description="Después podrás completar su identidad editorial." />
      <Card>
        <Suspense fallback={<LoadingBlock />}>
          <Gate />
        </Suspense>
      </Card>
    </div>
  );
}
