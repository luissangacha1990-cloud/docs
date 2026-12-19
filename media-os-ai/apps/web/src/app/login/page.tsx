import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandMark } from "@/components/layout/brand-mark";
import { Card } from "@/components/ui/card";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Iniciar sesión" };

async function LoginFormWithParams({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <LoginForm next={typeof next === "string" ? next : undefined} />;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm space-y-8">
        <div className="flex justify-center">
          <BrandMark />
        </div>
        <Card className="p-6">
          <h1 className="mb-1 text-lg font-semibold">Iniciar sesión</h1>
          <p className="mb-6 text-sm text-muted">Acceso privado al centro de control.</p>
          <Suspense fallback={<div className="h-56 animate-pulse rounded-lg bg-card" aria-hidden="true" />}>
            <LoginFormWithParams searchParams={searchParams as Promise<{ next?: string }>} />
          </Suspense>
        </Card>
        <p className="text-center text-xs text-muted">
          El registro público está desactivado. El propietario crea las cuentas.
        </p>
      </div>
    </main>
  );
}
