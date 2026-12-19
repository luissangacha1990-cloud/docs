'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, hasSession, logout } from '@/lib/api';

const NAV = [
  { href: '/', label: 'Dashboard' },
  { href: '/inbox', label: 'Conversaciones' },
  { href: '/simulator', label: 'Probar agente' },
  { href: '/contacts', label: 'Contactos y CRM' },
  { href: '/orders', label: 'Pedidos' },
  { href: '/products', label: 'Productos' },
  { href: '/knowledge', label: 'Base de conocimiento' },
  { href: '/automations', label: 'Automatizaciones' },
  { href: '/settings', label: 'Configuración' },
];

interface Me {
  name: string;
  email: string;
  role: string;
  activeTenantId: string;
  memberships: Array<{ tenantId: string; tenant: { name: string } }>;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'));
    if (!hasSession()) {
      router.replace('/login');
      return;
    }
    api<Me>('/auth/me').then(setMe).catch(() => router.replace('/login'));
  }, [router]);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('waa.theme', next ? 'dark' : 'light');
  }

  const tenantName = me?.memberships.find((m) => m.tenantId === me.activeTenantId)?.tenant.name;

  return (
    <div className="flex min-h-full">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-zinc-200 bg-white px-3 py-4 md:flex dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mb-6 flex items-center gap-2 px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 font-bold text-white">W</div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{tenantName ?? '…'}</div>
            <div className="text-xs text-zinc-500">WhatsApp AI Agent</div>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5">
          {NAV.map((item) => {
            const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-3 py-2 text-sm ${active ? 'bg-brand-50 font-medium text-brand-700 dark:bg-brand-600/15 dark:text-brand-500' : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800'}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
          <div className="px-2 text-xs text-zinc-500">
            {me?.name} · {me?.role}
          </div>
          <div className="flex gap-2">
            <button className="btn-ghost flex-1 text-xs" onClick={toggleTheme}>{dark ? 'Modo claro' : 'Modo oscuro'}</button>
            <button className="btn-ghost flex-1 text-xs" onClick={async () => { await logout(); router.replace('/login'); }}>Salir</button>
          </div>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex items-center gap-2 overflow-x-auto border-b border-zinc-200 bg-white px-4 py-2 md:hidden dark:border-zinc-800 dark:bg-zinc-900">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="whitespace-nowrap rounded-md px-2 py-1 text-xs text-zinc-600 dark:text-zinc-300">{n.label}</Link>
          ))}
        </header>
        <main className="mx-auto max-w-7xl p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-zinc-500">{description}</p>}
      </div>
      {actions}
    </div>
  );
}

export function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">{message}</div>;
}

export function Badge({ children, tone = 'zinc' }: { children: React.ReactNode; tone?: 'zinc' | 'green' | 'amber' | 'red' | 'blue' }) {
  const tones = {
    zinc: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
    green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    red: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
    blue: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300',
  };
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="p-10 text-center text-sm text-zinc-500">{children}</div>;
}
