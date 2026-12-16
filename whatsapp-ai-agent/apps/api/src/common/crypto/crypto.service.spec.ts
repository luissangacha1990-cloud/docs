import { createHmac } from 'crypto';
import { CryptoService } from './crypto.service';

describe('CryptoService', () => {
  const crypto = new CryptoService(Buffer.alloc(32, 1).toString('base64'));

  it('cifra y descifra (AES-256-GCM) con IV aleatorio', () => {
    const a = crypto.encrypt('EAAG-token-secreto');
    const b = crypto.encrypt('EAAG-token-secreto');
    expect(a).not.toEqual(b);
    expect(a).not.toContain('EAAG');
    expect(crypto.decrypt(a)).toBe('EAAG-token-secreto');
  });

  it('detecta manipulación del texto cifrado', () => {
    const parts = crypto.encrypt('valor').split(':');
    parts[3] = Buffer.from('otro').toString('base64');
    expect(() => crypto.decrypt(parts.join(':'))).toThrow();
  });

  it('verifica la firma X-Hub-Signature-256 de Meta', () => {
    const body = Buffer.from('{"a":1}');
    const sig = 'sha256=' + createHmac('sha256', 'app-secret').update(body).digest('hex');
    expect(CryptoService.verifyMetaSignature(body, sig, 'app-secret')).toBe(true);
    expect(CryptoService.verifyMetaSignature(body, sig, 'otro-secret')).toBe(false);
    expect(CryptoService.verifyMetaSignature(Buffer.from('{"a":2}'), sig, 'app-secret')).toBe(false);
    expect(CryptoService.verifyMetaSignature(body, undefined, 'app-secret')).toBe(false);
    expect(CryptoService.verifyMetaSignature(body, 'sha256=zz', 'app-secret')).toBe(false);
  });
});
