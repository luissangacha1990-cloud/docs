"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { CheckCircle2, CircleAlert, Upload } from "lucide-react";
import {
  MEDIA_KINDS,
  MEDIA_KIND_LABELS,
  checkFileMetadata,
  checkFileSignature,
  formatBytes,
  kindFromFilename,
  type MediaKind,
} from "@media-os/core";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Label, Select } from "@/components/ui/form";
import { cn } from "@/components/ui/cn";
import { completeUpload, requestUpload } from "./actions";

type ItemState =
  | { phase: "checking" | "verifying" }
  | { phase: "uploading"; pct: number }
  | { phase: "done" }
  | { phase: "error"; message: string };

interface Item {
  key: string;
  name: string;
  size: number;
  state: ItemState;
}

function putWithProgress(url: string, file: File, mime: string, apiKey: string, onProgress: (pct: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    // Mismas cabeceras que usa supabase-js (uploadToSignedUrl) con un cuerpo binario.
    xhr.setRequestHeader("content-type", mime);
    xhr.setRequestHeader("cache-control", "max-age=3600");
    xhr.setRequestHeader("x-upsert", "false");
    if (apiKey) xhr.setRequestHeader("apikey", apiKey);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(uploadError(xhr))));
    xhr.onerror = () => reject(new Error("Error de red durante la subida."));
    xhr.onabort = () => reject(new Error("Subida cancelada."));
    xhr.send(file);
  });
}

function uploadError(xhr: XMLHttpRequest): string {
  if (xhr.status === 413) return "El archivo supera el límite de tamaño del almacenamiento.";
  if (xhr.status === 415) return "Tipo de archivo no admitido por el almacenamiento.";
  return `El almacenamiento rechazó la subida (${xhr.status}).`;
}

export function UploadPanel({
  brands,
  maxBytes,
  defaultBrandId,
}: {
  brands: { id: string; name: string }[];
  maxBytes: number;
  defaultBrandId?: string;
}) {
  const router = useRouter();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [brandId, setBrandId] = useState(defaultBrandId ?? brands[0]?.id ?? "");
  const [kindChoice, setKindChoice] = useState<"auto" | MediaKind>("auto");
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  const update = (key: string, state: ItemState) => setItems((all) => all.map((i) => (i.key === key ? { ...i, state } : i)));

  async function uploadOne(file: File, key: string) {
    const kind = kindChoice === "auto" ? kindFromFilename(file.name) : kindChoice;
    if (!kind) return update(key, { phase: "error", message: "Formato no permitido." });
    const meta = checkFileMetadata(kind, file.name, file.size, maxBytes);
    if (!meta.ok) return update(key, { phase: "error", message: meta.error });
    const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
    const sig = checkFileSignature(kind, file.name, head);
    if (!sig.ok) return update(key, { phase: "error", message: sig.error });

    const ticket = await requestUpload({ brandId, kind, filename: file.name, size: file.size });
    if (!ticket.ok) return update(key, { phase: "error", message: ticket.message });
    update(key, { phase: "uploading", pct: 0 });
    try {
      await putWithProgress(ticket.signedUrl, file, ticket.mime, ticket.apiKey, (pct) => update(key, { phase: "uploading", pct }));
    } catch (e) {
      return update(key, { phase: "error", message: (e as Error).message });
    }
    update(key, { phase: "verifying" });
    const done = await completeUpload(ticket.assetId);
    update(key, done.ok ? { phase: "done" } : { phase: "error", message: done.message ?? "No se pudo verificar." });
  }

  async function handleFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (list.length === 0 || busy) return;
    if (!brandId) return;
    const added = list.map((f) => ({ key: `${f.name}-${f.size}-${crypto.randomUUID()}`, name: f.name, size: f.size, state: { phase: "checking" } as ItemState }));
    setItems((all) => [...added, ...all].slice(0, 20));
    setBusy(true);
    try {
      // En serie: no satura la conexión y respeta mejor la cuota.
      for (let i = 0; i < list.length; i++) {
        try {
          await uploadOne(list[i]!, added[i]!.key);
        } catch {
          update(added[i]!.key, { phase: "error", message: "Error inesperado. Inténtalo de nuevo." });
        }
      }
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
      router.refresh();
    }
  }

  return (
    <Card className="space-y-4">
      <CardTitle>Subir archivos</CardTitle>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${inputId}-brand`}>Marca</Label>
          <Select id={`${inputId}-brand`} value={brandId} onChange={(e) => setBrandId(e.target.value)} disabled={busy}>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor={`${inputId}-kind`}>Tipo</Label>
          <Select
            id={`${inputId}-kind`}
            value={kindChoice}
            onChange={(e) => setKindChoice(e.target.value as "auto" | MediaKind)}
            disabled={busy}
          >
            <option value="auto">Automático (por extensión)</option>
            {MEDIA_KINDS.map((k) => (
              <option key={k} value={k}>
                {MEDIA_KIND_LABELS[k]}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-bg px-4 py-8 text-center text-sm transition-colors hover:border-primary/60",
          dragging && "border-primary bg-primary/5",
          (busy || !brandId) && "pointer-events-none opacity-60",
        )}
      >
        <Upload className="size-6 text-muted" aria-hidden="true" />
        <span className="font-medium">Arrastra archivos aquí o haz clic para elegirlos</span>
        <span className="text-xs text-muted">
          Video (mp4, mov, webm, mkv) · Imagen (jpg, png, webp) · Audio (mp3, m4a, wav, ogg) · Subtítulos (srt, vtt) — máx.{" "}
          {formatBytes(maxBytes)} por archivo
        </span>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple
          className="sr-only"
          disabled={busy || !brandId}
          onChange={(e) => e.target.files && void handleFiles(e.target.files)}
        />
      </label>

      {items.length ? (
        <ul className="space-y-2" aria-live="polite">
          {items.map((item) => (
            <li key={item.key} className="rounded-lg border border-border bg-bg px-3 py-2 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate">{item.name}</span>
                <span className="shrink-0 text-xs text-muted">{formatBytes(item.size)}</span>
              </div>
              <ItemStatus state={item.state} />
            </li>
          ))}
        </ul>
      ) : null}
      {items.some((i) => i.state.phase === "done" || i.state.phase === "error") && !busy ? (
        <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => setItems([])}>
          Limpiar lista
        </Button>
      ) : null}
    </Card>
  );
}

function ItemStatus({ state }: { state: ItemState }) {
  switch (state.phase) {
    case "checking":
      return <p className="mt-1 text-xs text-muted">Validando…</p>;
    case "uploading":
      return (
        <div className="mt-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-card" role="progressbar" aria-valuenow={state.pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-primary transition-[width]" style={{ width: `${state.pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted">Subiendo… {state.pct}%</p>
        </div>
      );
    case "verifying":
      return <p className="mt-1 text-xs text-muted">Verificando el archivo en el servidor…</p>;
    case "done":
      return (
        <p className="mt-1 flex items-center gap-1 text-xs text-success">
          <CheckCircle2 className="size-3.5" aria-hidden="true" /> Subido. El análisis técnico continúa en segundo plano.
        </p>
      );
    case "error":
      return (
        <p className="mt-1 flex items-center gap-1 text-xs text-danger" role="alert">
          <CircleAlert className="size-3.5" aria-hidden="true" /> {state.message}
        </p>
      );
  }
}
