"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { PLATFORM_LABELS, PLATFORMS, type Platform } from "@media-os/core";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/forms";
import { createPublicationAction } from "./actions";

export interface PublishBrand {
  id: string;
  name: string;
  audience: string;
}
export interface PublishAsset {
  id: string;
  brandId: string;
  label: string;
  durationLabel: string | null;
}
export interface PublishAccount {
  id: string;
  brandId: string;
  platform: Platform;
  label: string;
  status: string;
}

const LIMITS: Record<Platform, { title: number; text: number }> = {
  youtube: { title: 100, text: 5000 },
  instagram: { title: 200, text: 2200 },
  facebook: { title: 200, text: 5000 },
  tiktok: { title: 200, text: 2200 },
};

// Categorías habituales de YouTube (IDs de videoCategories).
const YT_CATEGORIES = [
  ["22", "Personas y blogs"],
  ["24", "Entretenimiento"],
  ["27", "Educación"],
  ["10", "Música"],
  ["25", "Noticias y política"],
  ["28", "Ciencia y tecnología"],
  ["1", "Cine y animación"],
] as const;

export function PublishForm({
  brands,
  assets,
  accounts,
  timezone,
}: {
  brands: PublishBrand[];
  assets: PublishAsset[];
  accounts: PublishAccount[];
  timezone: string;
}) {
  const [state, action] = useActionState(createPublicationAction, initialFormState);
  const [brandId, setBrandId] = useState(brands[0]?.id ?? "");
  const [platforms, setPlatforms] = useState<Platform[]>(["youtube"]);
  const [lengths, setLengths] = useState<Record<string, number>>({});
  const brand = brands.find((b) => b.id === brandId);
  const isKids = brand?.audience === "kids";
  const brandAssets = useMemo(() => assets.filter((a) => a.brandId === brandId), [assets, brandId]);
  const brandAccounts = (p: Platform) => accounts.filter((a) => a.brandId === brandId && a.platform === p);

  const toggle = (p: Platform) => setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  const track = (key: string) => (e: { currentTarget: { value: string } }) =>
    setLengths((l) => ({ ...l, [key]: e.currentTarget.value.length }));

  return (
    <form action={action} className="space-y-6">
      <Card className="space-y-4">
        <CardTitle>1. Contenido</CardTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Marca" htmlFor="brand_id">
            <Select id="brand_id" name="brand_id" value={brandId} onChange={(e) => setBrandId(e.target.value)}>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Video (de la biblioteca, listo)" htmlFor="source_asset_id">
            <Select id="source_asset_id" name="source_asset_id" required key={brandId}>
              {brandAssets.length === 0 ? <option value="">No hay videos listos de esta marca</option> : null}
              {brandAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                  {a.durationLabel ? ` · ${a.durationLabel}` : ""}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Título interno" htmlFor="title">
            <Input id="title" name="title" required maxLength={200} placeholder="Episodio 12 — versión larga" />
          </Field>
          <Field label={`Fecha prevista (${timezone}, opcional)`} htmlFor="scheduled_local" hint="Se confirma al programar.">
            <Input id="scheduled_local" name="scheduled_local" type="datetime-local" />
          </Field>
        </div>
        <Field label="Notas para el equipo" htmlFor="notes">
          <Textarea id="notes" name="notes" maxLength={2000} className="min-h-16" />
        </Field>
        {isKids ? (
          <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
            Marca infantil: en YouTube se declarará «creado para niños» (COPPA). Sin comentarios personalizados ni
            llamadas a interactuar con desconocidos.
          </p>
        ) : null}
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>2. Redes y textos</CardTitle>
          <Link href="/ai" className="text-xs text-primary underline">
            Generar textos con IA (se abren en otra sección)
          </Link>
        </div>
        <fieldset className="flex flex-wrap gap-3">
          <legend className="sr-only">Redes</legend>
          {PLATFORMS.map((p) => (
            <label key={p} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
              <input type="checkbox" name="platforms" value={p} checked={platforms.includes(p)} onChange={() => toggle(p)} />
              {PLATFORM_LABELS[p]}
              {p === "youtube" ? <Badge tone="success">Automática</Badge> : <Badge tone="info">Asistida</Badge>}
            </label>
          ))}
        </fieldset>

        {platforms.map((p) => {
          const accs = brandAccounts(p);
          return (
            <div key={p} className="space-y-3 rounded-lg border border-border p-4">
              <h3 className="text-sm font-semibold">{PLATFORM_LABELS[p]}</h3>
              {p !== "youtube" ? (
                <p className="text-xs text-muted">
                  Publicación asistida: cuando llegue la hora quedará en «Requiere acción manual» con el archivo y los
                  textos listos para publicarlos desde la app oficial.
                </p>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={`Título (${lengths[`${p}_title`] ?? 0}/${LIMITS[p].title})`} htmlFor={`${p}_title`}>
                  <Input id={`${p}_title`} name={`${p}_title`} maxLength={LIMITS[p].title} onInput={track(`${p}_title`)} />
                </Field>
                {p === "youtube" ? (
                  <Field label="Canal" htmlFor="youtube_account">
                    <Select id="youtube_account" name="youtube_account" key={brandId}>
                      {accs.length === 0 ? <option value="">Sin canal conectado (se conecta en Distribución)</option> : null}
                      {accs.map((a) => (
                        <option key={a.id} value={a.id} disabled={a.status !== "connected"}>
                          {a.label}
                          {a.status !== "connected" ? ` (${a.status})` : ""}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
              </div>
              <Field label={`Descripción (${lengths[`${p}_description`] ?? 0}/${LIMITS[p].text})`} htmlFor={`${p}_description`}>
                <Textarea
                  id={`${p}_description`}
                  name={`${p}_description`}
                  maxLength={LIMITS[p].text}
                  onInput={track(`${p}_description`)}
                />
              </Field>
              <Field label="Hashtags (separados por espacios o comas)" htmlFor={`${p}_hashtags`}>
                <Input id={`${p}_hashtags`} name={`${p}_hashtags`} placeholder="#historia #misterio" />
              </Field>
              {p === "youtube" ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Visibilidad" htmlFor="youtube_privacy" hint="Proyectos de Google sin auditar: YouTube fuerza «privado».">
                    <Select id="youtube_privacy" name="youtube_privacy" defaultValue="private">
                      <option value="private">Privado</option>
                      <option value="unlisted">No listado</option>
                      <option value="public">Público</option>
                    </Select>
                  </Field>
                  <Field label="Categoría" htmlFor="youtube_category_id">
                    <Select id="youtube_category_id" name="youtube_category_id" defaultValue={isKids ? "27" : "22"} key={brandId}>
                      {YT_CATEGORIES.map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <label className="mt-7 flex items-center gap-2 text-sm">
                    <input type="checkbox" name="youtube_made_for_kids" defaultChecked={isKids} key={`kids-${brandId}`} disabled={isKids} />
                    {isKids ? <input type="hidden" name="youtube_made_for_kids" value="on" /> : null}
                    Creado para niños
                  </label>
                </div>
              ) : null}
            </div>
          );
        })}
      </Card>

      <FormMessage ok={state.ok} message={state.message} />
      <div className="flex items-center gap-3">
        <SubmitButton pendingLabel="Creando…">Crear borrador</SubmitButton>
        <p className="text-xs text-muted">Nada se publica sin revisión y aprobación.</p>
      </div>
    </form>
  );
}
