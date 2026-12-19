'use client';
import { FormEvent, Fragment, useState } from 'react';
import { api } from '@/lib/api';
import { dateTime, money, useApi } from '@/lib/hooks';
import { Badge, Empty, ErrorBox, PageHeader } from '@/components/shell';

const STATUS = ['DRAFT', 'PENDING_PAYMENT', 'PAID', 'IN_PRODUCTION', 'DELIVERED', 'CANCELLED'] as const;
const LABEL: Record<string, string> = { DRAFT: 'Borrador', PENDING_PAYMENT: 'Pendiente de pago', PAID: 'Pagado', IN_PRODUCTION: 'En producción', DELIVERED: 'Entregado', CANCELLED: 'Cancelado' };
const TONE: Record<string, 'zinc' | 'amber' | 'green' | 'blue' | 'red'> = { DRAFT: 'zinc', PENDING_PAYMENT: 'amber', PAID: 'green', IN_PRODUCTION: 'blue', DELIVERED: 'green', CANCELLED: 'red' };

interface Order {
  id: string; code: string; status: string; amountCents: number; currency: string; createdAt: string;
  brief: Record<string, string>;
  deliverableName: string | null; deliverableMime: string | null; deliverableSize: number | null; deliveredAt: string | null;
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
  const [info, setInfo] = useState<string | null>(null);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);

  const NOTIFY_RESULT: Record<string, string> = {
    window_closed: 'no se avisó al cliente: pasaron más de 24 h desde su último mensaje (usa una plantilla)',
    no_conversation: 'no se avisó al cliente: no tiene conversación de WhatsApp',
    not_applicable: 'este estado no envía aviso',
  };

  async function update(o: Order, value: string) {
    if (value === 'PAID' && !confirm(`¿Confirmas que verificaste el pago del pedido ${o.code}?`)) return;
    setError(null);
    setInfo(null);
    try {
      const res = await api<{ notification: { notified: boolean; reason?: string } | null }>(`/orders/${o.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: value, notifyCustomer: notify }),
      });
      if (res.notification) setInfo(res.notification.notified ? `Pedido ${o.code}: se avisó al cliente por WhatsApp.` : `Pedido ${o.code}: ${NOTIFY_RESULT[res.notification.reason ?? ''] ?? 'sin aviso'}.`);
      orders.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function uploadFile(o: Order, e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = e.currentTarget.elements.namedItem('file') as HTMLInputElement;
    if (!input.files?.[0]) return;
    const fd = new FormData();
    fd.append('file', input.files[0]);
    setBusy(true);
    setError(null);
    try {
      await api(`/orders/${o.id}/deliverable`, { method: 'POST', body: fd });
      setInfo(`Archivo guardado en el pedido ${o.code}.`);
      orders.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function deliver(o: Order, e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const as = (form.elements.namedItem('as') as HTMLSelectElement).value;
    const caption = (form.elements.namedItem('caption') as HTMLInputElement).value.trim();
    if (!confirm(`¿Enviar "${o.deliverableName}" a +${o.contact.waId} por WhatsApp?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/orders/${o.id}/deliver`, { method: 'POST', body: JSON.stringify({ as, ...(caption ? { caption } : {}) }) });
      setInfo(`Pedido ${o.code}: archivo en cola de envío. Revisa su estado en la conversación.`);
      orders.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Pedidos"
        description="Pedidos registrados por el agente con su brief creativo. El pago lo verifica una persona."
        actions={
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
              Avisar al cliente al cambiar el estado
            </label>
            <select className="input w-56" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Todos los estados</option>
              {STATUS.map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
            </select>
          </div>
        }
      />
      <ErrorBox message={error ?? orders.error} />
      {info && <div className="mb-4 rounded-lg border border-green-300 bg-green-50 px-4 py-2 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/40 dark:text-green-300">{info}</div>}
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
                    <td><button className="text-xs text-brand-700 hover:underline dark:text-brand-500" onClick={() => setOpen(open === o.id ? null : o.id)}>{open === o.id ? 'Ocultar' : 'Brief y entrega'}</button></td>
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
                        <div className="mt-3 grid gap-4 border-t border-zinc-200 pt-3 sm:grid-cols-2 dark:border-zinc-800">
                          <form onSubmit={(e) => uploadFile(o, e)} className="space-y-2">
                            <div className="text-xs font-medium text-zinc-500">Archivo final</div>
                            <div className="text-sm">
                              {o.deliverableName ? <>{o.deliverableName} <span className="text-zinc-500">({((o.deliverableSize ?? 0) / 1024 / 1024).toFixed(1)} MB)</span></> : <span className="text-zinc-500">Sin archivo</span>}
                            </div>
                            <div className="flex gap-2">
                              <input name="file" type="file" accept=".mp3,.m4a,.aac,.ogg,.wav,.mp4,.pdf,.zip,audio/*" className="input py-1 text-xs" />
                              <button className="btn btn-ghost text-xs" disabled={busy}>{o.deliverableName ? 'Reemplazar' : 'Subir'}</button>
                            </div>
                          </form>
                          <form onSubmit={(e) => deliver(o, e)} className="space-y-2">
                            <div className="text-xs font-medium text-zinc-500">
                              Entregar por WhatsApp {o.deliveredAt && <>· último envío {dateTime(o.deliveredAt)}</>}
                            </div>
                            <input name="caption" className="input py-1 text-sm" placeholder="Mensaje para el cliente (opcional)" maxLength={1000} />
                            <div className="flex gap-2">
                              <select name="as" className="input w-40 py-1 text-xs" defaultValue="audio">
                                <option value="audio">Como audio</option>
                                <option value="document">Como documento</option>
                              </select>
                              <button className="btn btn-primary text-xs" disabled={busy || !o.deliverableName || !['PAID', 'IN_PRODUCTION', 'DELIVERED'].includes(o.status)}>
                                {o.status === 'DELIVERED' ? 'Reenviar' : 'Entregar'}
                              </button>
                            </div>
                            {!['PAID', 'IN_PRODUCTION', 'DELIVERED'].includes(o.status) && <p className="text-xs text-zinc-500">Disponible cuando el pago esté verificado.</p>}
                          </form>
                        </div>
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
