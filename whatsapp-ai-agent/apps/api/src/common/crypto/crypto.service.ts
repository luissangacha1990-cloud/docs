import { Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { loadEnv } from '../../config/env';

/** Cifrado de secretos en reposo (AES-256-GCM) y utilidades de hash/HMAC. */
@Injectable()
export class CryptoService {
  private readonly key: Buffer;

  constructor(keyBase64?: string) {
    this.key = Buffer.from(keyBase64 ?? loadEnv().ENCRYPTION_KEY, 'base64');
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return ['v1', iv.toString('base64'), tag.toString('base64'), enc.toString('base64')].join(':');
  }

  decrypt(payload: string): string {
    const [version, iv, tag, data] = payload.split(':');
    if (version !== 'v1' || !iv || !tag || !data) throw new Error('Formato de secreto cifrado inválido');
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  }

  sha256(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  randomToken(bytes = 48): string {
    return randomBytes(bytes).toString('base64url');
  }

  /** Verifica X-Hub-Signature-256 de Meta: "sha256=<hex>" sobre el cuerpo crudo. */
  static verifyMetaSignature(rawBody: Buffer, header: string | undefined, appSecret: string): boolean {
    if (!header || !header.startsWith('sha256=')) return false;
    const expected = createHmac('sha256', appSecret).update(rawBody).digest();
    let received: Buffer;
    try {
      received = Buffer.from(header.slice('sha256='.length), 'hex');
    } catch {
      return false;
    }
    return received.length === expected.length && timingSafeEqual(received, expected);
  }
}
