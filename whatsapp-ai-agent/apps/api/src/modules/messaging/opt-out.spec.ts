import { detectConsentChange } from './opt-out';

describe('detectConsentChange', () => {
  it.each([['STOP', 'opt_out'], ['Baja', 'opt_out'], ['no más mensajes', 'opt_out'], ['ALTA', 'opt_in'], ['hola', null], ['quiero dar de baja mi pedido', null]])(
    '%s → %s',
    (text, expected) => expect(detectConsentChange(text)).toBe(expected),
  );
});
