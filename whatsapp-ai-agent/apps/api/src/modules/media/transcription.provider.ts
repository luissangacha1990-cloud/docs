import { Injectable, Logger } from '@nestjs/common';
import { loadEnv } from '../../config/env';

/** Puerto de transcripción de notas de voz. Anthropic no ofrece STT; se usa un proveedor externo. */
export abstract class TranscriptionProvider {
  abstract readonly enabled: boolean;
  abstract transcribe(audio: Buffer, mimeType: string): Promise<string>;
}

/** ElevenLabs Speech-to-Text (Scribe). Requiere ELEVENLABS_API_KEY. */
@Injectable()
export class ElevenLabsTranscriptionProvider extends TranscriptionProvider {
  private readonly logger = new Logger(ElevenLabsTranscriptionProvider.name);
  private readonly apiKey = loadEnv().ELEVENLABS_API_KEY;
  readonly enabled = Boolean(this.apiKey);

  async transcribe(audio: Buffer, mimeType: string): Promise<string> {
    if (!this.apiKey) throw new Error('Transcripción no configurada (ELEVENLABS_API_KEY)');
    const form = new FormData();
    form.append('model_id', 'scribe_v1');
    form.append('file', new Blob([new Uint8Array(audio)], { type: mimeType }), 'voice-note');
    const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
      method: 'POST',
      headers: { 'xi-api-key': this.apiKey },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      this.logger.warn(`Transcripción falló: HTTP ${res.status}`);
      throw new Error(`Transcripción falló (${res.status})`);
    }
    const json = (await res.json()) as { text?: string };
    return (json.text ?? '').trim();
  }
}
