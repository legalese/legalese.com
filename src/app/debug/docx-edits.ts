// The reader's own changes to a reviewed .docx, made in the browser.
//
// Today that is one change: marking comments resolved, or open again. Word
// keeps that as the `w15:done` flag on the comment's entry in
// word/commentsExtended.xml, keyed by the paraId of the comment's last
// paragraph. Only the parts that need it are edited, as text; every other
// part keeps its bytes.

import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";

/** Comment id (`w:id`) → resolved. */
export type CommentEdits = Readonly<Record<string, boolean>>;

const NS = {
  w: "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  w14: "http://schemas.microsoft.com/office/word/2010/wordml",
  w15: "http://schemas.microsoft.com/office/word/2012/wordml",
  mc: "http://schemas.openxmlformats.org/markup-compatibility/2006",
};
const REL = {
  officeDocument: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument",
  comments: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments",
  commentsExtended: "http://schemas.microsoft.com/office/2011/relationships/commentsExtended",
};
const EXT_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml";

/** The .docx with the edits applied. Edits for comments the file doesn't
 *  have are left out. */
export function applyCommentEdits(bytes: ArrayBuffer, edits: CommentEdits): ArrayBuffer {
  const ids = Object.keys(edits);
  if (ids.length === 0) return bytes;
  const files = unzipSync(new Uint8Array(bytes));
  const text = (path: string) => (files[path] ? strFromU8(files[path]) : null);
  const changed = new Map<string, string>();

  const mainPath = relTarget(text("_rels/.rels"), "", REL.officeDocument) ?? "word/document.xml";
  const mainRelsPath = relsPathFor(mainPath);
  let mainRels = text(mainRelsPath);
  const commentsPath = relTarget(mainRels, dirOf(mainPath), REL.comments);
  let comments = commentsPath ? text(commentsPath) : null;
  if (!commentsPath || comments === null) return bytes;

  // The paraId of each edited comment's last paragraph, minted if missing.
  const w = prefixFor(comments, NS.w) ?? "w";
  const done = new Map<string, boolean>();
  for (const id of ids) {
    const found = lastParagraphOf(comments, w, id);
    if (!found) continue;
    let paraId = found.paraId;
    if (!paraId) {
      if (!edits[id]) continue; // no entry, so it is already open
      const minted = mintParaId(comments, text(mainPath) ?? "");
      comments = withW14(comments);
      const w14 = prefixFor(comments, NS.w14) ?? "w14";
      // Declaring the namespace moved everything after the root tag.
      const at = (lastParagraphOf(comments, w, id)?.tagStart ?? found.tagStart) + `<${w}:p`.length;
      comments = `${comments.slice(0, at)} ${w14}:paraId="${minted}"${comments.slice(at)}`;
      changed.set(commentsPath, comments);
      paraId = minted;
    }
    done.set(paraId, edits[id]);
  }
  if (done.size === 0) return bytes;

  const extPath =
    relTarget(mainRels, dirOf(mainPath), REL.commentsExtended) ?? `${dirOf(commentsPath)}commentsExtended.xml`;
  let ext = text(extPath);
  if (ext === null) {
    if (![...done.values()].some(Boolean)) return bytes;
    ext =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n` +
      `<w15:commentsEx xmlns:mc="${NS.mc}" xmlns:w15="${NS.w15}" mc:Ignorable="w15"></w15:commentsEx>`;
    mainRels = addRelationship(mainRels ?? emptyRels(), REL.commentsExtended, relativeTo(dirOf(mainPath), extPath));
    changed.set(mainRelsPath, mainRels);
    const types = text("[Content_Types].xml");
    if (types !== null) changed.set("[Content_Types].xml", addOverride(types, `/${extPath}`, EXT_CONTENT_TYPE));
  }
  changed.set(extPath, setDone(ext, done));

  const out: Zippable = {};
  for (const [path, data] of Object.entries(files)) {
    const edited = changed.get(path);
    out[path] = edited === undefined ? data : strToU8(edited);
  }
  for (const [path, edited] of changed) if (!(path in out)) out[path] = strToU8(edited);
  const zipped = zipSync(out, { level: 6 });
  return zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength) as ArrayBuffer;
}

// ── commentsExtended ────────────────────────────────────────────────

function setDone(xml: string, done: Map<string, boolean>): string {
  const w15 = prefixFor(xml, NS.w15) ?? "w15";
  const added: string[] = [];
  for (const [paraId, on] of done) {
    const flag = on ? "1" : "0";
    const entry = new RegExp(`<${w15}:commentEx\\b[^>]*?\\s${w15}:paraId="${paraId}"[^>]*>`, "i").exec(xml);
    if (!entry) {
      if (on) added.push(`<${w15}:commentEx ${w15}:paraId="${paraId}" ${w15}:done="1"/>`);
      continue;
    }
    const tag = entry[0];
    const doneAttr = new RegExp(`(\\s${w15}:done=")[^"]*(")`);
    const next = doneAttr.test(tag)
      ? tag.replace(doneAttr, `$1${flag}$2`)
      : tag.replace(`<${w15}:commentEx`, `<${w15}:commentEx ${w15}:done="${flag}"`);
    xml = xml.slice(0, entry.index) + next + xml.slice(entry.index + tag.length);
  }
  if (added.length === 0) return xml;
  const close = `</${w15}:commentsEx>`;
  const end = xml.lastIndexOf(close);
  if (end >= 0) return xml.slice(0, end) + added.join("") + xml.slice(end);
  // A root written as an empty element: open it up.
  return xml.replace(new RegExp(`(<${w15}:commentsEx\\b[^>]*?)\\s*/>`), `$1>${added.join("")}${close}`);
}

// ── comments.xml ────────────────────────────────────────────────────

function lastParagraphOf(
  xml: string,
  w: string,
  id: string,
): { tagStart: number; paraId: string | null } | null {
  const start = new RegExp(`<${w}:comment\\b[^>]*?\\s${w}:id="${escapeRe(id)}"[^>]*>`).exec(xml);
  if (!start) return null;
  const bodyStart = start.index + start[0].length;
  const bodyEnd = xml.indexOf(`</${w}:comment>`, bodyStart);
  if (bodyEnd < 0) return null;
  const para = new RegExp(`<${w}:p(?=[\\s/>])[^>]*>`, "g");
  para.lastIndex = bodyStart;
  let last: RegExpExecArray | null = null;
  for (let m = para.exec(xml); m && m.index < bodyEnd; m = para.exec(xml)) last = m;
  if (!last) return null;
  const w14 = prefixFor(xml, NS.w14);
  const paraId = w14 ? new RegExp(`\\s${w14}:paraId="([0-9A-Fa-f]{8})"`).exec(last[0])?.[1] ?? null : null;
  return { tagStart: last.index, paraId };
}

/** comments.xml with the w14 namespace declared on its root. */
function withW14(xml: string): string {
  if (prefixFor(xml, NS.w14)) return xml;
  return xml.replace(/<([A-Za-z0-9_]+:)?comments\b/, (tag) => `${tag} xmlns:w14="${NS.w14}"`);
}

/** A paraId used nowhere in the file. Word's must be below 0x80000000. */
function mintParaId(...xml: string[]): string {
  for (;;) {
    const id = Math.floor(Math.random() * 0x7fffffff)
      .toString(16)
      .toUpperCase()
      .padStart(8, "0");
    if (!xml.some((x) => x.includes(`"${id}"`))) return id;
  }
}

// ── Package plumbing ────────────────────────────────────────────────

function prefixFor(xml: string, uri: string): string | null {
  return new RegExp(`xmlns:([A-Za-z0-9_]+)="${escapeRe(uri)}"`).exec(xml)?.[1] ?? null;
}

function relTarget(rels: string | null, baseDir: string, type: string): string | null {
  if (!rels) return null;
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const tag = m[0];
    if (attr(tag, "Type") !== type || attr(tag, "TargetMode") === "External") continue;
    const target = attr(tag, "Target");
    if (target) return resolvePath(baseDir, target);
  }
  return null;
}

function addRelationship(rels: string, type: string, target: string): string {
  const used = new Set([...rels.matchAll(/\sId="([^"]*)"/g)].map((m) => m[1]));
  let n = used.size + 1;
  while (used.has(`rId${n}`)) n++;
  const rel = `<Relationship Id="rId${n}" Type="${type}" Target="${target}"/>`;
  return rels.replace(/<\/Relationships>\s*$/, `${rel}</Relationships>`);
}

function addOverride(types: string, partName: string, contentType: string): string {
  if (types.includes(`PartName="${partName}"`)) return types;
  return types.replace(
    /<\/Types>\s*$/,
    `<Override PartName="${partName}" ContentType="${contentType}"/></Types>`,
  );
}

function emptyRels(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`
  );
}

function attr(tag: string, name: string): string | null {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
}

function dirOf(path: string): string {
  return path.slice(0, path.lastIndexOf("/") + 1);
}

function relsPathFor(part: string): string {
  return `${dirOf(part)}_rels/${part.slice(dirOf(part).length)}.rels`;
}

function resolvePath(baseDir: string, target: string): string {
  const parts = (target.startsWith("/") ? target.slice(1) : baseDir + target).split("/");
  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p !== "." && p !== "") out.push(p);
  }
  return out.join("/");
}

function relativeTo(baseDir: string, path: string): string {
  return path.startsWith(baseDir) ? path.slice(baseDir.length) : `/${path}`;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
