import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandMark } from "@/components/layout/brand-mark";
import { Card } from "@/components/ui/card";
import { MfaForm } from "./mfa-form";

export const metadata: Metadata = { title: "Verificación en dos pasos" };

async function MfaFormWithParams({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <MfaForm next={typeof next === "string" ? next : undefined} />;
}

export default function MfaPage({ searchParams }: PageProps<"/mfa">) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm space-y-8">
        <div className="flex justify-center">
          <BrandMark />
        </div>
        <Card className="p-6">
          <h1 className="mb-1 text-lg font-semibold">Verificación en dos pasos</h1>
          <p className="mb-6 text-sm text-muted">Escribe el código de 6 dígitos de tu app de autenticación.</p>
          <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-card" aria-hidden="true" />}>
            <MfaFormWithParams searchParams={searchParams as Promise<{ next?: string }>} />
          </Suspense>
        </Card>
        <form action="/auth/signout" method="post" className="text-center">
          <button type="submit" className="text-xs text-muted underline hover:text-fg">
            Cerrar sesión
          </button>
        </form>
      </div>
    </main>
  );
}
