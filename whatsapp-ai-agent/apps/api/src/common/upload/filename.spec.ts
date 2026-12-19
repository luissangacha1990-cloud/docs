import { uploadedFilename } from './filename';

describe('uploadedFilename', () => {
  it('recupera nombres UTF-8 decodificados como latin1', () => {
    expect(uploadedFilename(Buffer.from('Canción para Rosa.mp3', 'utf8').toString('latin1'))).toBe('Canción para Rosa.mp3');
  });
  it('deja intactos nombres ASCII y latin1 genuinos', () => {
    expect(uploadedFilename('cancion.mp3')).toBe('cancion.mp3');
    expect(uploadedFilename('Año.pdf')).toBe('Año.pdf');
  });
});
