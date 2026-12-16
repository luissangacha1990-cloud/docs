import { isConfirmationGenuine } from './confirmation';

describe('isConfirmationGenuine', () => {
  const recent = ['Quiero la canción completa para mi mamá', 'Sí, confirmo el pedido!'];
  it('acepta una cita literal presente en mensajes del cliente (ignorando tildes y signos)', () => {
    expect(isConfirmationGenuine('si, confirmo el pedido', recent)).toBe(true);
    expect(isConfirmationGenuine('Sí, confirmo el pedido!', recent)).toBe(true);
  });
  it('rechaza confirmaciones que el cliente no escribió', () => {
    expect(isConfirmationGenuine('sí, adelante', recent)).toBe(false);
    expect(isConfirmationGenuine('', recent)).toBe(false);
    expect(isConfirmationGenuine('ok', [])).toBe(false);
  });
});
