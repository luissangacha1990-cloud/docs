import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";

/** SHA-256 en streaming (no carga el archivo en memoria). Sirve para detectar duplicados. */
export async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}
