import type { Metadata } from "next";
import { BrandMark } from "@/components/layout/brand-mark";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Configuración inicial" };

export default function SetupPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-xl space-y-8">
        <BrandMark />
        <Card className="space-y-4 p-6">
          <h1 className="text-lg font-semibold">Falta conectar Supabase</h1>
          <p className="text-sm text-muted">
            MEDIA OS AI necesita un proyecto de Supabase (base de datos y autenticación). No se muestran datos de
            demostración: el panel sólo funciona con datos reales.
          </p>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>
              Copia <code className="rounded bg-card px-1">.env.example</code> a{" "}
              <code className="rounded bg-card px-1">apps/web/.env.local</code>.
            </li>
            <li>
              Rellena <code className="rounded bg-card px-1">NEXT_PUBLIC_SUPABASE_URL</code> y{" "}
              <code className="rounded bg-card px-1">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>.
            </li>
            <li>
              Aplica las migraciones de <code className="rounded bg-card px-1">supabase/migrations</code>.
            </li>
            <li>
              Crea la cuenta del propietario con <code className="rounded bg-card px-1">pnpm create-owner</code> y
              reinicia el servidor.
            </li>
          </ol>
          <p className="text-xs text-muted">Guía completa: docs/DEPLOYMENT.md</p>
        </Card>
      </div>
    </main>
  );
}
