/**
 * Multer entrega el nombre de archivo multipart decodificado como latin1. Los navegadores lo
 * envían en UTF-8, así que "Canción.mp3" llega como "CanciÃ³n.mp3". Se recupera el UTF-8
 * solo si la re-decodificación es válida (si no, se deja el nombre tal cual).
 */
export function uploadedFilename(originalname: string): string {
  const bytes = Buffer.from(originalname, 'latin1');
  const utf8 = bytes.toString('utf8');
  return utf8.includes('\uFFFD') || Buffer.from(utf8, 'utf8').length !== bytes.length ? originalname : utf8;
}
