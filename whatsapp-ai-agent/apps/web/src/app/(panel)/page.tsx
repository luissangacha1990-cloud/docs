'use client';
import { useState } from 'react';
import { ErrorBox, PageHeader } from '@/components/shell';
import { money, useApi } from '@/lib/hooks';

interface Overview {
  range: { from: string; to: string };
  messages: { inbound: number; outboundAi: number; outboundHuman: number };
  conversations: { started: number; closed: number; handoffs: number; resolutionRate: number | null };
  responseTime: { avgSeconds: number | null; samples: number };
  crm: { newContacts: number; opportunities: number };
  orders: Array<{ status: string; count: number; amountCents: number }>;
  ai: { calls: number; inputTokens: number; outputTokens: number; estimatedCostUsd: number; toolErrors: number; toolExecutions: number };
}
interface Usage {
  conversations: { used: number; limit: number };
  aiTokens: { used: number; limit: number };
  whatsappNumbers: { used: number; limit: number };
  users: { used: number; limit: number };
}

const RANGES = [
  { label: '7 días', days: 7 },
  { label: '30 días', days: 30 },
  { label: '90 días', days: 90 },
];
const nf = new Intl.NumberFormat('es-EC');

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-zinc-500">{hint}</div>}
    </div>
  );
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-zinc-600 dark:text-zinc-400">{label}</span>
        <span className="tabular-nums text-zinc-500">{nf.format(used)} / {nf.format(limit)}</span>
      </div>
      <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div className="h-2 rounded-full bg-zinc-700 dark:bg-zinc-300" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [days, setDays] = useState(30);
  const from = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = useApi<Overview>(`/analytics/overview?from=${encodeURIComponent(from)}`, [days]);
  const usage = useApi<Usage>('/tenant/usage');

  const paid = data?.orders.find((o) => o.status === 'PAID');
  const pending = data?.orders.find((o) => o.status === 'PENDING_PAYMENT');
  const totalOrders = data?.orders.reduce((a, o) => a + o.count, 0) ?? 0;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Datos reales de tu cuenta, calculados en vivo."
        actions={
          <div className="flex gap-1 rounded-lg border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
            {RANGES.map((r) => (
              <button key={r.days} onClick={() => setDays(r.days)} className={`rounded-md px-3 py-1 text-sm ${days === r.days ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900' : 'text-zinc-600 dark:text-zinc-400'}`}>
                {r.label}
              </button>
            ))}
          </div>
        }
      />
      <ErrorBox message={error} />
      {data && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Conversaciones iniciadas" value={nf.format(data.conversations.started)} hint={`${nf.format(data.messages.inbound)} mensajes recibidos`} />
            <Stat
              label="Tiempo medio de respuesta"
              value={data.responseTime.avgSeconds === null ? '—' : data.responseTime.avgSeconds < 120 ? `${Math.round(data.responseTime.avgSeconds)} s` : `${Math.round(data.responseTime.avgSeconds / 60)} min`}
              hint={`${nf.format(data.responseTime.samples)} muestras`}
            />
            <Stat label="Transferidas a humano" value={nf.format(data.conversations.handoffs)} />
            <Stat label="Tasa de resolución" value={data.conversations.resolutionRate === null ? '—' : `${Math.round(data.conversations.resolutionRate * 100)} %`} hint={`${nf.format(data.conversations.closed)} cerradas`} />
            <Stat label="Contactos nuevos" value={nf.format(data.crm.newContacts)} hint={`${nf.format(data.crm.opportunities)} oportunidades`} />
            <Stat label="Pedidos registrados" value={nf.format(totalOrders)} hint={pending ? `${pending.count} pendientes de pago` : undefined} />
            <Stat label="Pedidos pagados (verificados)" value={paid ? money(paid.amountCents) : money(0)} hint={`${paid?.count ?? 0} pedidos marcados como pagados por el equipo`} />
            <Stat label="Coste estimado de IA" value={`$${data.ai.estimatedCostUsd.toFixed(2)}`} hint={`${nf.format(data.ai.calls)} llamadas · ${nf.format(data.ai.inputTokens + data.ai.outputTokens)} tokens`} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card p-5">
              <h2 className="mb-4 text-sm font-semibold">Mensajes enviados</h2>
              <dl className="grid grid-cols-3 gap-4 text-sm">
                <div><dt className="text-zinc-500">Por la IA</dt><dd className="text-lg font-semibold tabular-nums">{nf.format(data.messages.outboundAi)}</dd></div>
                <div><dt className="text-zinc-500">Por personas</dt><dd className="text-lg font-semibold tabular-nums">{nf.format(data.messages.outboundHuman)}</dd></div>
                <div><dt className="text-zinc-500">Errores de herramientas</dt><dd className="text-lg font-semibold tabular-nums">{nf.format(data.ai.toolErrors)} <span className="text-xs font-normal text-zinc-500">de {nf.format(data.ai.toolExecutions)}</span></dd></div>
              </dl>
            </div>
            {usage.data && (
              <div className="card space-y-3 p-5">
                <h2 className="text-sm font-semibold">Consumo del plan este mes</h2>
                <Meter label="Conversaciones" {...usage.data.conversations} />
                <Meter label="Tokens de IA" {...usage.data.aiTokens} />
                <Meter label="Números de WhatsApp" {...usage.data.whatsappNumbers} />
                <Meter label="Usuarios" {...usage.data.users} />
              </div>
            )}
          </div>
          <p className="text-xs text-zinc-500">Las ventas solo cuentan como pagadas cuando una persona del equipo verifica el pago; no se atribuyen automáticamente a la IA.</p>
        </div>
      )}
    </>
  );
}
