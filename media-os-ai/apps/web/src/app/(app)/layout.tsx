import { Suspense } from "react";
import { BrandMark } from "@/components/layout/brand-mark";
import { MobileNav } from "@/components/layout/mobile-nav";
import { NavList, SidebarNav } from "@/components/layout/sidebar-nav";
import { UserMenu } from "@/components/layout/user-menu";

/**
 * Estructura del panel. El marco (barra lateral, encabezado) es estático y se
 * prerenderiza; lo que depende de la sesión se transmite dentro de <Suspense>.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-8 overflow-y-auto border-r border-border bg-surface px-3 py-5 lg:flex">
        <div className="px-2">
          <BrandMark />
        </div>
        <Suspense fallback={<NavList pathname="" />}>
          <SidebarNav />
        </Suspense>
        <p className="mt-auto px-3 text-[11px] text-muted/70">v0.2 · Fase 2 — Biblioteca y Video Studio</p>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-3 border-b border-border bg-bg/85 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-2">
            <Suspense fallback={<div className="size-9 lg:hidden" aria-hidden="true" />}>
              <MobileNav />
            </Suspense>
            <div className="lg:hidden">
              <span className="text-sm font-bold tracking-[0.12em]">MEDIA OS AI</span>
            </div>
          </div>
          <Suspense fallback={<div className="h-8 w-40 animate-pulse rounded bg-surface" aria-hidden="true" />}>
            <UserMenu />
          </Suspense>
        </header>
        <main id="contenido" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
