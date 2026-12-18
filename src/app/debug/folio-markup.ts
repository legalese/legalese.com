import { ZipArchive } from "@stll/docx-core/zip";

// folio's editor saves a few attributes of its own (`folio:*`) on the
// changes the reader makes. The review tools take them out of every copy
// they write, and check a review against a draft without them, so the
// page takes them out too before the file leaves the editor. The rules
// are the review tools' own.

/** A tag, with quoted attribute values that may hold `>`. */
const TAG_RE = /<(?:[^<>"']|"[^"]*"|'[^']*')*>/g;
const FOLIO_ATTR_RE = /\s+folio:[A-Za-z_][\w.-]*\s*=\s*(?:"[^"]*"|'[^']*')/g;
const FOLIO_XMLNS_RE = /\s+xmlns:folio\s*=\s*(?:"[^"]*"|'[^']*')/g;
const IGNORABLE_RE = /(\s+)([\w.-]+:Ignorable)\s*=\s*"([^"]*)"/g;

/** A part without folio's attributes, its namespace and its `Ignorable` entry. */
export function stripFolioMarkup(xml: string): string {
  if (!xml.includes("folio")) return xml;
  return xml.replace(TAG_RE, (tag) =>
    tag.includes("folio")
      ? tag
          .replace(FOLIO_ATTR_RE, "")
          .replace(FOLIO_XMLNS_RE, "")
          .replace(
            IGNORABLE_RE,
            (_all, space: string, name: string, v: string) => {
              const rest = v
                .split(/\s+/)
                .filter((p) => p !== "" && p !== "folio");
              return rest.length === 0
                ? ""
                : `${space}${name}="${rest.join(" ")}"`;
            },
          )
      : tag,
  );
}

/** A part in UTF-16, which folio keeps as it was: left alone. */
function isUtf16(d: Uint8Array): boolean {
  return (
    (d[0] === 0xff && d[1] === 0xfe) ||
    (d[0] === 0xfe && d[1] === 0xff) ||
    (d[0] === 0x3c && d[1] === 0) ||
    (d[0] === 0 && d[1] === 0x3c)
  );
}

/**
 * The saved file without folio's own markup. A file with none comes back
 * as it is; otherwise only the parts that had markup are replaced.
 */
export async function withoutFolioMarkup(
  saved: ArrayBuffer,
): Promise<ArrayBuffer> {
  const archive = await ZipArchive.read(saved);
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  let changed = false;
  for (const entry of archive.entries()) {
    if (!/\.(xml|rels)$/i.test(entry.path)) continue;
    const data = await entry.bytes();
    if (isUtf16(data)) continue;
    const xml = decoder.decode(data);
    const clean = stripFolioMarkup(xml);
    if (clean !== xml) {
      archive.set(entry.path, clean);
      changed = true;
    }
  }
  if (!changed) return saved;
  return (await archive.generate()).slice().buffer;
}
