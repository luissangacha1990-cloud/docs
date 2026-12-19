import {
  Bell,
  CalendarDays,
  ChartColumn,
  CircleDollarSign,
  Film,
  LayoutDashboard,
  Send,
  Settings,
  Sparkles,
  SquarePlus,
  Tags,
  Workflow,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Fase en la que se implementa el módulo; ausente = disponible. */
  phase?: string;
  summary?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/brands", label: "Marcas", icon: Tags },
  {
    href: "/library",
    label: "Biblioteca multimedia",
    icon: Film,
    phase: "Fase 2",
    summary: "Carga segura de videos, imágenes, miniaturas y audio; metadatos, duplicados y previsualización.",
  },
  {
    href: "/publish",
    label: "Crear publicación",
    icon: SquarePlus,
    phase: "Fases 2–4",
    summary: "Smart Publisher: sube una vez, elige marca y redes, genera textos con IA, revisa y programa.",
  },
  {
    href: "/calendar",
    label: "Calendario editorial",
    icon: CalendarDays,
    phase: "Fase 4",
    summary: "Vistas día, semana y mes; reprogramación, conflictos y zonas horarias.",
  },
  {
    href: "/distribution",
    label: "Distribución",
    icon: Send,
    phase: "Fase 4",
    summary: "Estado por plataforma, reintentos controlados, enlaces publicados y errores.",
  },
  {
    href: "/ai",
    label: "Inteligencia artificial",
    icon: Sparkles,
    phase: "Fase 3",
    summary: "Títulos, descripciones, hashtags, SEO, hooks, CTA y traducción según la identidad de cada marca, con control de costos.",
  },
  {
    href: "/analytics",
    label: "Estadísticas",
    icon: ChartColumn,
    phase: "Fase 6",
    summary: "Métricas reales sincronizadas desde las APIs oficiales, con fecha de última sincronización.",
  },
  {
    href: "/revenue",
    label: "Monetización",
    icon: CircleDollarSign,
    phase: "Fase 6",
    summary: "Ingresos confirmados y estimados, patrocinios, ventas y costos por marca.",
  },
  {
    href: "/automations",
    label: "Automatizaciones",
    icon: Workflow,
    phase: "Fase 5",
    summary: "Workflows n8n exportables (detección de archivos, aprobaciones, reportes, alertas).",
  },
  {
    href: "/notifications",
    label: "Notificaciones",
    icon: Bell,
    phase: "Fase 5",
    summary: "Alertas de publicaciones fallidas, aprobaciones pendientes y límites de costos.",
  },
  { href: "/settings", label: "Configuración", icon: Settings },
];

export function findNavItem(href: string): NavItem | undefined {
  return NAV_ITEMS.find((item) => item.href === href);
}
