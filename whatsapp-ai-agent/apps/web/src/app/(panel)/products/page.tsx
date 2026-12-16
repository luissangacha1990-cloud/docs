'use client';
import { FormEvent, useState } from 'react';
import { api } from '@/lib/api';
import { money, useApi } from '@/lib/hooks';
import { Badge, Empty, ErrorBox, PageHeader } from '@/components/shell';

interface Product { id: string; sku: string; name: string; description: string; priceCents: number; currency: string; deliveryDays: number | null; active: boolean }
const EMPTY = { sku: '', name: '', description: '', price: '', currency: 'USD', deliveryDays: '' };

export default function ProductsPage() {
  const products = useApi<Product[]>('/products');
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    const priceCents = Math.round(Number(form.price.replace(',', '.')) * 100);
    if (!Number.isFinite(priceCents) || priceCents < 0) return setError('Precio inválido');
    const body = { sku: form.sku, name: form.name, description: form.description, priceCents, currency: form.currency.toUpperCase(), deliveryDays: form.deliveryDays ? Number(form.deliveryDays) : null };
    try {
      await api(editing ? `/products/${editing}` : '/products', { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      setForm(EMPTY);
      setEditing(null);
      setError(null);
      products.reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function toggle(p: Product) {
    await api(`/products/${p.id}`, { method: 'PATCH', body: JSON.stringify({ active: !p.active }) }).catch((e) => setError(e.message));
    products.reload();
  }

  function edit(p: Product) {
    setEditing(p.id);
    setForm({ sku: p.sku, name: p.name, description: p.description, price: (p.priceCents / 100).toFixed(2), currency: p.currency, deliveryDays: p.deliveryDays?.toString() ?? '' });
  }

  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <PageHeader title="Productos y servicios" description="El agente solo cotiza con estos precios y plazos. Mantenlos actualizados." />
      <ErrorBox message={error ?? products.error} />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="card overflow-x-auto">
          {products.data?.length === 0 ? <Empty>Sin productos. Crea el primero.</Empty> : (
            <table className="table">
              <thead><tr><th>Producto</th><th>Precio</th><th>Plazo</th><th>Estado</th><th></th></tr></thead>
              <tbody>
                {products.data?.map((p) => (
                  <tr key={p.id}>
                    <td><div className="font-medium">{p.name}</div><div className="text-xs text-zinc-500">{p.sku} · {p.description.slice(0, 80)}</div></td>
                    <td className="tabular-nums">{money(p.priceCents, p.currency)}</td>
                    <td>{p.deliveryDays ? `${p.deliveryDays} días` : '—'}</td>
                    <td><button onClick={() => toggle(p)}>{p.active ? <Badge tone="green">Activo</Badge> : <Badge>Inactivo</Badge>}</button></td>
                    <td><button className="text-xs text-brand-700 hover:underline dark:text-brand-500" onClick={() => edit(p)}>Editar</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <form onSubmit={save} className="card space-y-3 p-5">
          <h2 className="text-sm font-semibold">{editing ? 'Editar producto' : 'Nuevo producto'}</h2>
          <div><label className="label">SKU</label><input className="input" required value={form.sku} onChange={set('sku')} /></div>
          <div><label className="label">Nombre</label><input className="input" required value={form.name} onChange={set('name')} /></div>
          <div><label className="label">Descripción</label><textarea className="input" rows={3} required value={form.description} onChange={set('description')} /></div>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2"><label className="label">Precio</label><input className="input" required inputMode="decimal" value={form.price} onChange={set('price')} /></div>
            <div><label className="label">Moneda</label><input className="input" maxLength={3} value={form.currency} onChange={set('currency')} /></div>
          </div>
          <div><label className="label">Plazo de entrega (días)</label><input className="input" type="number" min={1} value={form.deliveryDays} onChange={set('deliveryDays')} /></div>
          <div className="flex gap-2">
            <button className="btn-primary flex-1">{editing ? 'Guardar' : 'Crear'}</button>
            {editing && <button type="button" className="btn-ghost" onClick={() => { setEditing(null); setForm(EMPTY); }}>Cancelar</button>}
          </div>
        </form>
      </div>
    </>
  );
}
