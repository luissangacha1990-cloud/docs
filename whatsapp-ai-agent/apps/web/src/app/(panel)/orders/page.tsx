'use client';
import { Fragment, useState } from 'react';
import { api } from '@/lib/api';
import { dateTime, money, useApi } from '@/lib/hooks';
import { Badge, Empty, ErrorBox, PageHeader } from '@/components/shell';

const STATUS = ['DRAFT', 'PENDING_PAYMENT', 'PAID', 'IN_PRODUCTION', 'DELIVERED', 'CANCELLED'] as const;
const LABEL: Record<string, string> = { DRAFT: 'Borrador', PENDING_PAYMENT: 'Pendiente de pago', PAID: 'Pagado', IN_PRODUCTION: 'En producción', DELIVERED: 'Entregado', CANCELLED: 'Cancelado' };
const TONE: Record<string, 'zinc' | 'amber' | 'green' | 'blue' | 'red'> = { DRAFT: 'zinc', PENDING_PAYMENT: 'amber', PAID: 'green', IN_PRODUCTION: 'blue', DELIVERED: 'green', CANCELLED: 'red' };

interface Order {
  id: string; code: string; status: string; amountCents: number; currency: string; createdAt: string;
  brief: Record<string, string>;
  product: { name: string; sku: string };
  contact: { id: string; name: string | null; waId: string };
}

const BRIEF_LABELS: Record<string, string> = {
  recipient_name: 'Para', occasion: 'Ocasión', genre: 'Género', mood: 'Emoción', language: 'Idioma',
  story: 'Historia', must_include: 'Debe incluir', voice_preference: 'Voz', requested_deadline: 'Fecha deseada',
};

export default function OrdersPage() {
  const [status, setStatus] = useState('');
  const orders = useApi<Order[]>(`/orders${status ? `?status=${status}` : ''}`, [status]);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function update(o: Order, value: string) {
    if (value === 'PAID' && !confirm(`¿Confirmas que verificaste el pago del pedido ${o.code}?`)) return;
    try {
      await api(`/orders/${o.id}`, { method: 'PATCH', body: JSON.stringify({ status: value }) });
      orders.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <PageHeader
        title="Pedidos"
        description="Pedidos registrados por el agente con su brief creativo. El pago lo verifica una persona."
        actions={
          <select className="input w-56" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todos los estados</option>
            {STATUS.map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
          </select>
        }
      />
      <ErrorBox message={error ?? orders.error} />
      <div className="card overflow-x-auto">
        {orders.data?.length === 0 ? (
          <Empty>No hay pedidos todavía.</Empty>
        ) : (
          <table className="table">
            <thead><tr><th>Código</th><th>Cliente</th><th>Producto</th><th>Total</th><th>Estado</th><th>Fecha</th><th></th></tr></thead>
            <tbody>
              {orders.data?.map((o) => (
                <Fragment key={o.id}>
                  <tr>
                    <td className="font-mono text-xs">{o.code}</td>
                    <td><div>{o.contact.name ?? '—'}</div><div className="text-xs text-zinc-500">+{o.contact.waId}</div></td>
                    <td>{o.product.name}</td>
                    <td className="tabular-nums">{money(o.amountCents, o.currency)}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <Badge tone={TONE[o.status]}>{LABEL[o.status]}</Badge>
                        <select className="input w-40 py-1 text-xs" value={o.status} onChange={(e) => update(o, e.target.value)}>
                          {STATUS.map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
                        </select>
                      </div>
                    </td>
                    <td className="text-xs text-zinc-500">{dateTime(o.createdAt)}</td>
                    <td><button className="text-xs text-brand-700 hover:underline dark:text-brand-500" onClick={() => setOpen(open === o.id ? null : o.id)}>{open === o.id ? 'Ocultar' : 'Ver brief'}</button></td>
                  </tr>
                  {open === o.id && (
                    <tr>
                      <td colSpan={7} className="bg-zinc-50 dark:bg-zinc-950/40">
                        <dl className="grid gap-x-6 gap-y-2 py-2 sm:grid-cols-2">
                          {Object.entries(o.brief).map(([k, v]) => (
                            <div key={k} className={k === 'story' ? 'sm:col-span-2' : ''}>
                              <dt className="text-xs text-zinc-500">{BRIEF_LABELS[k] ?? k}</dt>
                              <dd className="whitespace-pre-wrap">{v}</dd>
                            </div>
                          ))}
                        </dl>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
