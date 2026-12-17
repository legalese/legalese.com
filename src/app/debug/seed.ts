// A session's seed: a gzipped tar the Sessions API unpacks into the
// session's `data/` folder. The page seeds the draft, so Legalese AI has
// it as a file it can review in place.

const BLOCK = 512;

/** Longest name a plain ustar header holds. */
export const MAX_SEED_NAME_BYTES = 100;

function put(header: Uint8Array, at: number, len: number, value: string) {
  const bytes = new TextEncoder().encode(value);
  if (bytes.length > len) throw new Error("tar field too long");
  header.set(bytes, at);
}

function octal(value: number, len: number): string {
  return value.toString(8).padStart(len - 1, "0") + "\0";
}

/** A tar holding one file, `name`, at the top. */
export function tarOf(name: string, data: Uint8Array, mtime: number): Uint8Array {
  const header = new Uint8Array(BLOCK);
  put(header, 0, MAX_SEED_NAME_BYTES, name);
  put(header, 100, 8, octal(0o644, 8));
  put(header, 108, 8, octal(0, 8));
  put(header, 116, 8, octal(0, 8));
  put(header, 124, 12, octal(data.length, 12));
  put(header, 136, 12, octal(Math.floor(mtime / 1000), 12));
  header[156] = 0x30; // a regular file
  put(header, 257, 6, "ustar\0");
  put(header, 263, 2, "00");
  // The checksum counts its own field as spaces.
  header.fill(0x20, 148, 156);
  const sum = header.reduce((a, b) => a + b, 0);
  put(header, 148, 8, sum.toString(8).padStart(6, "0") + "\0 ");

  const padded = Math.ceil(data.length / BLOCK) * BLOCK;
  const tar = new Uint8Array(BLOCK + padded + 2 * BLOCK);
  tar.set(header, 0);
  tar.set(data, BLOCK);
  return tar;
}

/** The draft as a seed, ready for the session's seed upload. */
export async function seedOf(name: string, file: Blob): Promise<Blob> {
  const data = new Uint8Array(await file.arrayBuffer());
  const tar = tarOf(name, data, Date.now());
  const gz = new Blob([tar]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(gz).blob();
}
