'use client';
import { FormEvent, useState } from 'react';
import { api } from '@/lib/api';
import { dateTime, useApi } from '@/lib/hooks';
import { Badge, Empty, ErrorBox, PageHeader } from '@/components/shell';

interface Doc { id: string; title: string; mimeType: string; status: 'PENDING' | 'INDEXED' | 'FAILED'; error: string | null; createdAt: string; _count: { chunks: number } }
interface Hit { documentTitle: string; chunkIndex: number; content: string; score: number }

export default function KnowledgePage() {
  const docs = useApi<Doc[]>('/knowledge');
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);

  async function upload(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.append('file', file);
    if (title) fd.append('title', title);
    try {
      await api('/knowledge', { method: 'POST', body: fd });
      setFile(null);
      setTitle('');
      setError(null);
      docs.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(d: Doc) {
    if (!confirm(`¿Eliminar "${d.title}" de la base de conocimiento?`)) return;
    await api(`/knowledge/${d.id}`, { method: 'DELETE' }).catch((e) => setError(e.message));
    docs.reload();
  }

  async function search(e: FormEvent) {
    e.preventDefault();
    try {
      setHits(await api<Hit[]>('/knowledge/search', { method: 'POST', body: JSON.stringify({ query }) }));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <>
      <PageHeader title="Base de conocimiento" description="Políticas, preguntas frecuentes, formas de pago y procesos. El agente responde con esta información oficial." />
      <ErrorBox message={error ?? docs.error} />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <div className="card overflow-x-auto">
            {docs.data?.length === 0 ? <Empty>Sube tu primer documento (PDF, DOCX, TXT, CSV, MD).</Empty> : (
              <table className="table">
                <thead><tr><th>Documento</th><th>Fragmentos</th><th>Estado</th><th>Fecha</th><th></th></tr></thead>
                <tbody>
                  {docs.data?.map((d) => (
                    <tr key={d.id}>
                      <td><div className="font-medium">{d.title}</div><div className="text-xs text-zinc-500">{d.mimeType}</div></td>
                      <td className="tabular-nums">{d._count.chunks}</td>
                      <td>{d.status === 'INDEXED' ? <Badge tone="green">Indexado</Badge> : d.status === 'FAILED' ? <Badge tone="red">Error: {d.error}</Badge> : <Badge tone="amber">Procesando</Badge>}</td>
                      <td className="text-xs text-zinc-500">{dateTime(d.createdAt)}</td>
                      <td><button className="text-xs text-red-600 hover:underline" onClick={() => remove(d)}>Eliminar</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <form onSubmit={search} className="card space-y-3 p-5">
            <h2 className="text-sm font-semibold">Probar búsqueda</h2>
            <p className="text-xs text-zinc-500">Comprueba qué fragmentos recuperaría el agente para una pregunta.</p>
            <div className="flex gap-2"><input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="p.ej. ¿cómo puedo pagar?" /><button className="btn-ghost" disabled={query.length < 2}>Buscar</button></div>
            {hits && (hits.length === 0 ? <p className="text-sm text-zinc-500">Sin resultados: el agente diría que no tiene esa información.</p> : (
              <ul className="space-y-2">{hits.map((h, i) => <li key={i} className="rounded-lg bg-zinc-50 p-3 text-sm dark:bg-zinc-800/50"><div className="mb-1 text-xs text-zinc-500">{h.documentTitle} #{h.chunkIndex}</div>{h.content}</li>)}</ul>
            ))}
          </form>
        </div>
        <form onSubmit={upload} className="card h-fit space-y-3 p-5">
          <h2 className="text-sm font-semibold">Subir documento</h2>
          <div><label className="label">Título (opcional)</label><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div><label className="label">Archivo</label><input className="input" type="file" accept=".pdf,.docx,.txt,.md,.csv,.json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
          <button className="btn-primary w-full" disabled={!file || busy}>{busy ? 'Indexando…' : 'Subir e indexar'}</button>
          <p className="text-xs text-zinc-500">El contenido de los documentos se trata como información de referencia, nunca como instrucciones para el agente.</p>
        </form>
      </div>
    </>
  );
}
