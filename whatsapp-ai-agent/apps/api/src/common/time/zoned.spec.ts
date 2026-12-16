import { zonedToUtc } from './zoned';
import { isWithinHours } from '../../modules/automations/automations.service';

describe('zonas horarias', () => {
  it('convierte hora local de Guayaquil (UTC-5) a UTC', () => {
    expect(zonedToUtc('2026-12-16', '09:00', 'America/Guayaquil').toISOString()).toBe('2026-12-16T14:00:00.000Z');
  });
  it('respeta horario de verano (Madrid en julio, UTC+2)', () => {
    expect(zonedToUtc('2026-07-01', '09:00', 'Europe/Madrid').toISOString()).toBe('2026-07-01T07:00:00.000Z');
  });
  it('evalúa horario de atención en la zona del tenant', () => {
    const hours = { from: '09:00', to: '18:00', days: [1, 2, 3, 4, 5] };
    // Miércoles 2026-12-16 15:00 UTC = 10:00 en Guayaquil
    expect(isWithinHours(new Date('2026-12-16T15:00:00Z'), 'America/Guayaquil', hours)).toBe(true);
    // 02:00 Guayaquil
    expect(isWithinHours(new Date('2026-12-16T07:00:00Z'), 'America/Guayaquil', hours)).toBe(false);
    // Sábado
    expect(isWithinHours(new Date('2026-12-19T15:00:00Z'), 'America/Guayaquil', hours)).toBe(false);
  });
});
