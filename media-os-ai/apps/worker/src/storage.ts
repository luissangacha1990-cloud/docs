import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, mkdir, rm } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Acceso al almacenamiento de archivos. El worker nunca carga archivos completos en memoria. */
export interface StorageAdapter {
  download(bucket: string, path: string, destination: string): Promise<void>;
  upload(bucket: string, path: string, source: string, contentType: string): Promise<void>;
  remove(bucket: string, paths: string[]): Promise<void>;
}

/** Supabase Storage con la clave secreta (sólo servidor). */
export class SupabaseStorage implements StorageAdapter {
  private client: SupabaseClient;

  constructor(url: string, secretKey: string) {
    this.client = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  async download(bucket: string, path: string, destination: string): Promise<void> {
    const { data, error } = await this.client.storage.from(bucket).createSignedUrl(path, 15 * 60);
    if (error || !data) throw new Error(`No se pudo firmar la descarga: ${error?.message ?? "sin datos"}`);
    const res = await fetch(data.signedUrl);
    if (!res.ok || !res.body) throw new Error(`Descarga fallida (${res.status})`);
    await pipeline(Readable.fromWeb(res.body as WebReadableStream), createWriteStream(destination));
  }

  async upload(bucket: string, path: string, source: string, contentType: string): Promise<void> {
    const { error } = await this.client.storage
      .from(bucket)
      .upload(path, createReadStream(source), { contentType, upsert: true, duplex: "half", cacheControl: "3600" });
    if (error) throw new Error(`Subida fallida: ${error.message}`);
  }

  async remove(bucket: string, paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    const { error } = await this.client.storage.from(bucket).remove(paths);
    if (error) throw new Error(`No se pudo eliminar: ${error.message}`);
  }
}

/** Almacenamiento en disco local: pruebas y desarrollo sin Supabase. */
export class LocalStorage implements StorageAdapter {
  constructor(private root: string) {}

  private resolve(bucket: string, path: string): string {
    const base = resolve(this.root, bucket);
    const full = resolve(base, path);
    if (!full.startsWith(base + sep)) throw new Error("Ruta fuera del almacenamiento");
    return full;
  }

  async download(bucket: string, path: string, destination: string): Promise<void> {
    await copyFile(this.resolve(bucket, path), destination);
  }

  async upload(bucket: string, path: string, source: string): Promise<void> {
    const target = this.resolve(bucket, path);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(source, target);
  }

  async remove(bucket: string, paths: string[]): Promise<void> {
    for (const p of paths) await rm(this.resolve(bucket, p), { force: true });
  }

  pathOf(bucket: string, path: string): string {
    return this.resolve(bucket, path);
  }
}
