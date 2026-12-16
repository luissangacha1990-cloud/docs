import { estimateCostMicroUsd } from './pricing';

describe('estimateCostMicroUsd', () => {
  it('calcula coste de Opus 5.5 incluyendo caché', () => {
    // 1M entrada ($4) + 100k salida ($2) + 1M lectura caché ($0.20) + 100k escritura ($0.50)
    const r = estimateCostMicroUsd('claude-opus-5-5', { input_tokens: 1_000_000, output_tokens: 100_000, cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 100_000 });
    expect(r).toEqual({ micro: 6_700_000, known: true });
  });
  it('no inventa precios para modelos desconocidos', () => {
    expect(estimateCostMicroUsd('modelo-x', { input_tokens: 10, output_tokens: 10 })).toEqual({ micro: 0, known: false });
  });
});
