"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui/cn";
import { NAV_ITEMS } from "./nav-items";

/** Lista de navegación sin hooks (sirve también como fallback prerenderizado). */
export function NavList({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Navegación principal" className="flex flex-col gap-0.5">
      {NAV_ITEMS.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
              active ? "bg-card text-fg" : "text-muted hover:bg-card/60 hover:text-fg",
            )}
          >
            <Icon className={cn("size-4 shrink-0", active ? "text-gold" : "")} aria-hidden="true" />
            <span className="flex-1 truncate">{item.label}</span>
            {item.phase ? (
              <span className="rounded border border-border px-1.5 text-[10px] uppercase tracking-wide text-muted/80">
                {item.phase.replace("Fases ", "F").replace("Fase ", "F")}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

/** Navegación con el enlace activo resaltado (requiere <Suspense> por usePathname). */
export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return <NavList pathname={pathname} onNavigate={onNavigate} />;
}
