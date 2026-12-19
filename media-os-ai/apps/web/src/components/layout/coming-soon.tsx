import Link from "next/link";
import { Construction } from "lucide-react";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { findNavItem } from "./nav-items";

/** Página de módulo pendiente: se indica claramente que aún no funciona. */
export function ComingSoon({ href }: { href: string }) {
  const item = findNavItem(href);
  if (!item) return null;
  return (
    <>
      <PageHeader title={item.label} />
      <Card className="flex flex-col items-start gap-4 p-8">
        <span className="inline-flex items-center gap-2 rounded-full border border-warning/40 bg-warning/10 px-3 py-1 text-xs font-medium text-warning">
          <Construction className="size-3.5" aria-hidden="true" /> Pendiente · {item.phase}
        </span>
        <p className="max-w-2xl text-sm text-muted">{item.summary}</p>
        <p className="text-sm text-muted">
          Este módulo todavía no está implementado. Consulta el plan en <code className="rounded bg-card px-1">docs/ROADMAP.md</code>.
        </p>
        <Link href="/dashboard" className="text-sm text-primary hover:underline">
          Volver al dashboard
        </Link>
      </Card>
    </>
  );
}
