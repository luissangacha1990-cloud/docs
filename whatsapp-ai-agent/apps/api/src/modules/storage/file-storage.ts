import { Injectable } from '@nestjs/common';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import { dirname, resolve, sep } from 'path';
import { loadEnv } from '../../config/env';

/** Puerto de almacenamiento de archivos (entregables, en el futuro media). */
export abstract class FileStorage {
  abstract put(key: string, data: Buffer): Promise<void>;
  abstract get(key: string): Promise<Buffer>;
  abstract remove(key: string): Promise<void>;
}

/**
 * Disco local (en Docker, un volumen persistente). Suficiente para un solo servidor; para
 * varios servidores se añadirá un adaptador S3 compatible (ver ROADMAP).
 */
@Injectable()
export class LocalDiskStorage extends FileStorage {
  private readonly root = resolve(loadEnv().STORAGE_DIR);

  private path(key: string): string {
    if (!/^[A-Za-z0-9._\-/]+$/.test(key) || key.includes('..')) throw new Error('Clave de almacenamiento inválida');
    const full = resolve(this.root, key);
    if (!full.startsWith(this.root + sep)) throw new Error('Clave de almacenamiento inválida');
    return full;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const full = this.path(key);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, data);
  }

  get(key: string): Promise<Buffer> {
    return readFile(this.path(key));
  }

  async remove(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}
