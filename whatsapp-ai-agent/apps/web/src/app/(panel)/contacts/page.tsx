'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { dateTime, useApi } from '@/lib/hooks';
import { Badge, Empty, ErrorBox, PageHeader } from '@/components/shell';

const STAGES = ['NEW', 'CONTACTED', 'QUALIFIED', 'INTERESTED', 'PROPOSAL_SENT', 'NEGOTIATION', 'WON', 'LOST'] as const;
const STAGE_LABEL: Record<string, string> = {
  NEW: 'Nuevo', CONTACTED: 'Contactado', QUALIFIED: 'Calificado', INTERESTED: 'Interesado',
  PROPOSAL_SENT: 'Propuesta enviada', NEGOTIATION: 'Negociación', WON: 'Ganado', LOST: 'Perdido',
};

interface Contact {
  id: string; name: string | null; waId: string; stage: string; tags: string[]; interests: string[];
  marketingConsent: boolean; optedOut: boolean; lastInteractionAt: string; firstContactAt: string;
}

export default function ContactsPage() {
  const [stage, setStage] = useState('');
  const [q, setQ] = useState('');
  const pipeline = useApi<Array<{ stage: string; count: number }>>('/pipeline');
  const contacts = useApi<Contact[]>(`/contacts?${new URLSearchParams({ ...(stage ? { stage } : {}), ...(q ? { q } : {}) })}`, [stage, q]);
  const [error, setError] = useState<string | null>(null);

  async function changeStage(id: string, value: string) {
    try {
      await api(`/contacts/${id}`, { method: 'PATCH', body: JSON.stringify({ stage: value }) });
      contacts.reload();
      pipeline.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function erase(c: Contact) {
    if (!confirm(`¿Eliminar definitivamente todos los datos de ${c.name ?? c.waId}? Esta acción no se puede deshacer.`)) return;
    try {
      await api(`/contacts/${c.id}`, { method: 'DELETE' });
      contacts.reload();
      pipeline.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <PageHeader title="Contactos y CRM" description="Pipeline comercial y ficha de cada cliente." />
      <ErrorBox message={error ?? contacts.error} />
      <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        {pipeline.data?.map((p) => (
          <button key={p.stage} onClick={() => setStage(stage === p.stage ? '' : p.stage)} className={`card p-3 text-left ${stage === p.stage ? 'ring-2 ring-brand-500' : ''}`}>
            <div className="text-[11px] text-zinc-500">{STAGE_LABEL[p.stage]}</div>
            <div className="text-xl font-semibold tabular-nums">{p.count}</div>
          </button>
        ))}
      </div>
      <div className="card">
        <div className="border-b border-zinc-200 p-3 dark:border-zinc-800">
          <input className="input max-w-xs" placeholder="Buscar por nombre o número" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {contacts.data?.length === 0 ? (
          <Empty>No hay contactos con este filtro.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Contacto</th><th>Etapa</th><th>Intereses / etiquetas</th><th>Consentimiento</th><th>Última interacción</th><th></th></tr></thead>
              <tbody>
                {contacts.data?.map((c) => (
                  <tr key={c.id}>
                    <td><div className="font-medium">{c.name ?? '—'}</div><div className="text-xs text-zinc-500">+{c.waId}</div></td>
                    <td>
                      <select className="input py-1" value={c.stage} onChange={(e) => changeStage(c.id, e.target.value)}>
                        {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
                      </select>
                    </td>
                    <td><div className="flex flex-wrap gap-1">{[...c.interests, ...c.tags].map((t) => <Badge key={t}>{t}</Badge>)}</div></td>
                    <td>{c.optedOut ? <Badge tone="red">Dado de baja</Badge> : c.marketingConsent ? <Badge tone="green">Acepta marketing</Badge> : <Badge>Sin consentimiento</Badge>}</td>
                    <td className="text-xs text-zinc-500">{dateTime(c.lastInteractionAt)}</td>
                    <td><button className="text-xs text-red-600 hover:underline" onClick={() => erase(c)}>Eliminar datos</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
