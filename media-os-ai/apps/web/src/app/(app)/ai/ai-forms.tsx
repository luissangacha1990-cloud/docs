"use client";

import { useActionState, useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import { LANGUAGE_LABELS, LANGUAGES, PLATFORM_LABELS, PLATFORMS } from "@media-os/core";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/forms";
import { generatePackAction, translateAction, updateAiBudget, type PackState, type TranslationState } from "./actions";

export interface BrandOption {
  id: string;
  name: string;
  audience: string;
}

export interface AssetOption {
  id: string;
  brandId: string;
  label: string;
  context: string;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted hover:text-fg"
      aria-label="Copiar"
    >
      {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      {copied ? "Copiado" : "Copiar"}
    </button>
  );
}

/** Campo de resultado editable con botón de copiar. */
function EditableResult({ label, value, rows = 3 }: { label: string; value: string; rows?: number }) {
  const [text, setText] = useState(value);
  const id = `res-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label} <span className="text-xs font-normal text-muted">({text.length} caracteres)</span>
        </label>
        <CopyButton text={text} />
      </div>
      <Textarea id={id} rows={rows} value={text} onChange={(e) => setText(e.target.value)} className="min-h-0" />
    </div>
  );
}

function MetaLine({ meta }: { meta?: { demo: boolean; model: string; costUsd: number } }) {
  if (!meta) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
      {meta.demo ? <Badge tone="warning">Demostración: no lo generó una IA</Badge> : <Badge tone="info">{meta.model}</Badge>}
      {!meta.demo ? <span>Costo: {meta.costUsd.toFixed(4)} USD</span> : null}
    </div>
  );
}

export function PackForm({ brands, assets, disabled }: { brands: BrandOption[]; assets: AssetOption[]; disabled: boolean }) {
  const [state, action] = useActionState<PackState, FormData>(generatePackAction, initialFormState);
  const [brandId, setBrandId] = useState(brands[0]?.id ?? "");
  const [context, setContext] = useState("");
  const e = state.fieldErrors ?? {};
  const brandAssets = assets.filter((a) => a.brandId === brandId);
  const kids = brands.find((b) => b.id === brandId)?.audience === "kids";

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <form action={action}>
        <Card className="space-y-4">
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-gold" aria-hidden /> Paquete editorial
          </CardTitle>
          <p className="text-xs text-muted">
            Títulos, texto, hashtags, gancho, CTA y palabras clave para una red, con el perfil editorial de la marca. Todo es editable.
          </p>
          <fieldset disabled={disabled} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Marca" htmlFor="brand_id" errors={e.brand_id}>
                <Select id="brand_id" name="brand_id" value={brandId} onChange={(ev) => setBrandId(ev.target.value)}>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Red" htmlFor="platform" errors={e.platform}>
                <Select id="platform" name="platform" defaultValue="youtube">
                  {PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {PLATFORM_LABELS[p]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Idioma" htmlFor="language" errors={e.language}>
                <Select id="language" name="language" defaultValue="es">
                  {LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {LANGUAGE_LABELS[l]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {brandAssets.length ? (
              <Field label="Partir de un archivo de la biblioteca (opcional)" htmlFor="asset_pick">
                <Select
                  id="asset_pick"
                  defaultValue=""
                  onChange={(ev) => {
                    const a = brandAssets.find((x) => x.id === ev.target.value);
                    if (a) setContext(a.context);
                  }}
                >
                  <option value="">— Escribir el contexto a mano —</option>
                  {brandAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <Field
              label="¿De qué trata el contenido?"
              htmlFor="context"
              hint="Cuanto más concreto (tema, datos verificados, a quién va dirigido), mejor. La IA no inventa lo que no le digas."
              errors={e.context}
            >
              <Textarea id="context" name="context" rows={6} value={context} onChange={(ev) => setContext(ev.target.value)} required />
            </Field>
            {kids ? (
              <p className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
                Marca infantil: se aplican las reglas de contenido dirigido a niños. Revisa siempre el resultado antes de publicar.
              </p>
            ) : null}
          </fieldset>
          <FormMessage ok={state.ok} message={state.message} />
          {!disabled ? <SubmitButton pendingLabel="Generando… (puede tardar unos segundos)">Generar paquete</SubmitButton> : null}
        </Card>
      </form>

      <Card className="space-y-4" aria-live="polite">
        <CardTitle>Resultado</CardTitle>
        {state.pack ? (
          <div key={JSON.stringify(state.pack).length + state.pack.description.slice(0, 20)} className="space-y-4">
            <MetaLine meta={state.meta} />
            {state.warnings?.length ? (
              <ul className="list-disc space-y-1 rounded-lg border border-warning/30 bg-warning/10 p-3 pl-6 text-xs text-warning">
                {state.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            ) : null}
            {state.pack.titles.map((t, i) => (
              <EditableResult key={`t${i}`} label={`Título ${i + 1}`} value={t} rows={2} />
            ))}
            <EditableResult label="Texto / descripción" value={state.pack.description} rows={8} />
            <EditableResult label="Hashtags" value={state.pack.hashtags.join(" ")} rows={2} />
            <EditableResult label="Gancho" value={state.pack.hook} rows={2} />
            <EditableResult label="Llamada a la acción" value={state.pack.cta} rows={2} />
            <EditableResult label="Palabras clave SEO" value={state.pack.seo_keywords.join(", ")} rows={2} />
            {state.pack.notes ? (
              <p className="rounded-lg border border-border bg-bg p-3 text-xs text-muted">
                <strong className="text-fg">Notas para el revisor:</strong> {state.pack.notes}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted">Aquí aparecerán los textos generados. Nada se publica automáticamente.</p>
        )}
      </Card>
    </div>
  );
}

export function TranslateForm({ brands, disabled }: { brands: BrandOption[]; disabled: boolean }) {
  const [state, action] = useActionState<TranslationState, FormData>(translateAction, initialFormState);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action}>
      <Card className="space-y-4">
        <CardTitle>Traducción ES ↔ EN</CardTitle>
        <fieldset disabled={disabled} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Marca" htmlFor="t_brand" errors={e.brand_id}>
              <Select id="t_brand" name="brand_id">
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Traducir al" htmlFor="target" errors={e.target}>
              <Select id="target" name="target" defaultValue="en">
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {LANGUAGE_LABELS[l]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Texto" htmlFor="text" errors={e.text}>
            <Textarea id="text" name="text" rows={5} required />
          </Field>
        </fieldset>
        <FormMessage ok={state.ok} message={state.message} />
        {!disabled ? (
          <SubmitButton pendingLabel="Traduciendo…" variant="secondary">
            Traducir
          </SubmitButton>
        ) : null}
        {state.text !== undefined ? (
          <div key={state.text.slice(0, 30)} className="space-y-3">
            <MetaLine meta={state.meta} />
            <EditableResult label="Traducción" value={state.text} rows={5} />
            {state.notes ? <p className="text-xs text-muted">{state.notes}</p> : null}
          </div>
        ) : null}
      </Card>
    </form>
  );
}

export function BudgetForm({ budget, canEdit }: { budget: number; canEdit: boolean }) {
  const [state, action] = useActionState(updateAiBudget, initialFormState);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <Field label="Presupuesto mensual (USD)" htmlFor="ai_monthly_budget_usd" hint="0 desactiva la IA." errors={state.fieldErrors?.ai_monthly_budget_usd}>
        <Input
          id="ai_monthly_budget_usd"
          name="ai_monthly_budget_usd"
          type="number"
          min={0}
          max={100000}
          step="0.01"
          defaultValue={budget}
          disabled={!canEdit}
          className="w-40"
        />
      </Field>
      {canEdit ? (
        <SubmitButton variant="secondary" className="mb-5">
          Guardar
        </SubmitButton>
      ) : null}
      <FormMessage ok={state.ok} message={state.message} />
    </form>
  );
}
