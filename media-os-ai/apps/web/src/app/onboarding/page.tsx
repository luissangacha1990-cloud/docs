import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BrandMark } from "@/components/layout/brand-mark";
import { Card } from "@/components/ui/card";
import { getSessionContext, requireUser } from "@/lib/auth";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Bienvenida" };

async function Gate() {
  await requireUser();
  if (await getSessionContext()) redirect("/dashboard");
  return <OnboardingForm />;
}

export default function OnboardingPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg space-y-8">
        <BrandMark />
        <Card className="p-6">
          <h1 className="mb-1 text-lg font-semibold">Configura tu centro de control</h1>
          <p className="mb-6 text-sm text-muted">
            Se creará tu organización con las marcas DOSSIER MAGNATE, TUKI STUDIO AI y SOUND LEGACY, y tres espacios
            configurables (Marca 4, 5 y 6) que podrás nombrar cuando decidas.
          </p>
          <Suspense fallback={<div className="h-72 animate-pulse rounded-lg bg-card" aria-hidden="true" />}>
            <Gate />
          </Suspense>
        </Card>
      </div>
    </main>
  );
}
