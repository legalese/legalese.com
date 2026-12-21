#!/usr/bin/env node
/**
 * Build what legalese.com/commons shows from the checkout of legalese/commons
 * that scripts/fetch-commons.sh makes in .commons/:
 *
 *   public/commons/index.json       the search index, loaded on the first search
 *   public/commons/words.json       the words of every question each encoding
 *                                   answers, loaded just after the index
 *   public/commons/laws/<law>.json  a law and its encodings in full, loaded when
 *                                   one of them is opened
 *   public/commons/map.svg          the map's glyphs but its section signs
 *   public/commons/map-sections.svg its section signs, laid over map.svg
 *   public/commons/map-dots.svg     its dots alone, for the wave that darkens them
 *   .commons-build/page.json        what the page shows itself: the figures,
 *                                   the places and the map's labels
 *
 * Laws and encodings are found the way commons' own
 * .github/mcp-index/build-index.mjs finds them. File sizes come from GitHub's
 * trees API (with GITHUB_TOKEN when it is set); without them the page shows
 * file counts only.
 */

import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { geoNaturalEarth1, geoContains, geoBounds, geoCentroid } from "d3-geo";
import { feature } from "topojson-client";

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const SRC = join(ROOT, ".commons");
const OUT_PUBLIC = join(ROOT, "public", "commons");
const OUT_PAGE = join(ROOT, ".commons-build");
const REPO = "legalese/commons";

if (!existsSync(join(SRC, ".git"))) {
  console.error("build-commons: no .commons checkout; run scripts/fetch-commons.sh first");
  process.exit(1);
}

const git = (...args) =>
  execFileSync("git", ["-C", SRC, ...args], { encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });

const [sha, committed] = git("log", "-1", "--format=%H %cI").trim().split(" ");

// Every path in subjects/, from the tree alone (no file contents needed).
const paths = git("ls-tree", "-r", "--name-only", "-z", "HEAD", "subjects")
  .split("\0")
  .filter(Boolean);

const dirOf = (p) => p.slice(0, p.lastIndexOf("/"));
const baseOf = (p) => p.slice(p.lastIndexOf("/") + 1);
const read = (p) => readFileSync(join(SRC, p), "utf8");
const readJson = (p) => {
  try {
    return JSON.parse(read(p));
  } catch {
    return null;
  }
};
const clip = (s, n) => (s == null ? null : s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const oneLine = (s) => (s == null ? null : String(s).replace(/\s+/g, " ").trim());

/** A JSON value as text: strings as they are, lists joined, objects as "key: value". */
function text(v) {
  if (v == null) return null;
  if (typeof v === "string") return oneLine(v) || null;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map(text).filter(Boolean).join("; ") || null;
  return (
    Object.entries(v)
      .map(([k, x]) => (text(x) ? `${k.replace(/_/g, " ")}: ${text(x)}` : null))
      .filter(Boolean)
      .join("; ") || null
  );
}

/** Ancestors of a path inside subjects/, nearest first. */
function ancestors(p) {
  const out = [];
  for (let d = dirOf(p); d.includes("/"); d = dirOf(d)) out.push(d);
  return out;
}

// ── laws ───────────────────────────────────────────────────────────────
// A law is the shallowest directory holding a subject.json; an encoding filed
// without one belongs to the directory that holds its encodings/ folder.

const laws = new Set();
for (const d of paths
  .filter((p) => baseOf(p) === "subject.json")
  .map(dirOf)
  .sort((a, b) => a.length - b.length || (a < b ? -1 : 1))) {
  if (!ancestors(d + "/x").slice(1).some((a) => laws.has(a))) laws.add(d);
}

function lawOf(p) {
  let found = null;
  for (const a of ancestors(p)) if (laws.has(a)) found = a;
  return found;
}

// An encoding that targets unstable needs an l4 newer than the release, so
// it and its files are left out until it targets main.
const manifestDirs = paths.filter((p) => baseOf(p) === "encoding.json").map(dirOf);
const unstableDirs = manifestDirs.filter((d) => readJson(`${d}/encoding.json`)?.target === "unstable");
const isUnstable = (p) => unstableDirs.some((d) => p.startsWith(d + "/"));
const encodingDirs = manifestDirs.filter((d) => !unstableDirs.includes(d));
for (const d of encodingDirs) {
  if (lawOf(d + "/x")) continue;
  const i = d.indexOf("/encodings");
  laws.add(i > 0 ? d.slice(0, i) : d);
}

// Files per law and per encoding.
const lawFiles = new Map(); // law dir → paths
for (const p of paths) {
  const law = lawOf(p);
  if (!law || isUnstable(p)) continue;
  if (!lawFiles.has(law)) lawFiles.set(law, []);
  lawFiles.get(law).push(p);
}

// ── places ─────────────────────────────────────────────────────────────

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const PLACE_NAMES = { hk: "Hong Kong", mo: "Macao", uk: "United Kingdom", eu: "European Union", religious: "Religious law" };
const NATIONAL = { au: "Commonwealth", us: "Federal", ca: "Federal", de: "Federal", ch: "Federal", in: "Union" };
const SUBDIVISIONS = {
  au: { act: "Australian Capital Territory", nsw: "New South Wales", nt: "Northern Territory", qld: "Queensland", sa: "South Australia", tas: "Tasmania", vic: "Victoria", wa: "Western Australia" },
  ca: { ab: "Alberta", bc: "British Columbia", mb: "Manitoba", nb: "New Brunswick", nl: "Newfoundland and Labrador", ns: "Nova Scotia", nt: "Northwest Territories", nu: "Nunavut", on: "Ontario", pe: "Prince Edward Island", qc: "Quebec", sk: "Saskatchewan", yt: "Yukon" },
  us: { al: "Alabama", ak: "Alaska", az: "Arizona", ar: "Arkansas", ca: "California", co: "Colorado", ct: "Connecticut", de: "Delaware", dc: "District of Columbia", fl: "Florida", ga: "Georgia", hi: "Hawaii", id: "Idaho", il: "Illinois", in: "Indiana", ia: "Iowa", ks: "Kansas", ky: "Kentucky", la: "Louisiana", me: "Maine", md: "Maryland", ma: "Massachusetts", mi: "Michigan", mn: "Minnesota", ms: "Mississippi", mo: "Missouri", mt: "Montana", ne: "Nebraska", nv: "Nevada", nh: "New Hampshire", nj: "New Jersey", nm: "New Mexico", ny: "New York", nc: "North Carolina", nd: "North Dakota", oh: "Ohio", ok: "Oklahoma", or: "Oregon", pa: "Pennsylvania", ri: "Rhode Island", sc: "South Carolina", sd: "South Dakota", tn: "Tennessee", tx: "Texas", ut: "Utah", vt: "Vermont", va: "Virginia", wa: "Washington", wv: "West Virginia", wi: "Wisconsin", wy: "Wyoming" },
  uk: { eng: "England", sct: "Scotland", wls: "Wales", nir: "Northern Ireland", "england-and-wales": "England and Wales" },
};
const titleCase = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/[-_]/g, " ");

/** A place is a region code Intl can name (or eu, uk); the other top folders
 *  (contracts, comparative, …) are kinds of text, searchable but not mapped. */
function placeOf(code) {
  if (PLACE_NAMES[code] && code !== "religious") return { name: PLACE_NAMES[code], isPlace: true };
  if (/^[a-z]{2}$/.test(code)) {
    try {
      const n = regionNames.of(code.toUpperCase());
      if (n && n !== code.toUpperCase()) return { name: n, isPlace: true };
    } catch {}
  }
  return { name: PLACE_NAMES[code] ?? titleCase(code), isPlace: false };
}

const subName = (place, sub) => SUBDIVISIONS[place]?.[sub] ?? sub.toUpperCase();

/** "subjects/au/wa/some-act" → { place: "au", sub: "wa" }; a second folder is a
 *  state or province when the law sits a level deeper than the place. */
function whereOf(law) {
  const segs = law.split("/").slice(1);
  const place = segs[0];
  const sub = segs.length >= 3 && !segs[1].startsWith("_") ? segs[1] : null;
  return { place, sub };
}

// ── questions ──────────────────────────────────────────────────────────

const IDENT = String.raw`(\`[^\`]+\`|[A-Za-z_][\w']*)`;
const RE_DECIDE = new RegExp(String.raw`^\s*DECIDE\s+${IDENT}`);
const RE_HEAD = new RegExp(`^${IDENT}`);
const unquote = (s) => s.replace(/^`|`$/g, "");
const TEST_NAME = /(^|[-_.])(tests?|cases?|checks?)([-_.]|$)/i;

/** The questions a module answers: each `@export`'s text, else its @desc,
 *  else the name of what it defines. */
function questionsIn(src) {
  const lines = src.split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*@export\b\s*(.*)$/);
    if (!m) continue;
    let q = m[1].trim().replace(/^default\b\s*/i, "");
    for (let k = i - 1; !q && k >= 0 && k > i - 20; k--) {
      const d = lines[k].match(/^\s*@desc\s+(.*)$/);
      if (d) q = d[1].trim();
      else if (!/^\s*(@|--)/.test(lines[k])) break;
    }
    for (let k = i + 1; !q && k < lines.length && k < i + 80; k++) {
      const l = lines[k];
      const d = l.match(/^\s*@desc\s+(.*)$/);
      if (d) {
        q = d[1].trim();
        break;
      }
      const decide = l.match(RE_DECIDE);
      if (decide) {
        q = unquote(decide[1]);
        break;
      }
      const t = l.trim();
      if (!t || /^\s/.test(l) || /^(GIVEN|GIVETH|DECLARE|ASSUME|IMPORT|@|--)/.test(t)) continue;
      const head = l.match(RE_HEAD);
      if (head) {
        q = unquote(head[1]);
        break;
      }
    }
    if (q) out.push(clip(oneLine(q), 300));
  }
  return out;
}

// ── encodings ──────────────────────────────────────────────────────────

const lawInfo = new Map(); // law dir → { title, citation, source, … , encodings: [] }

function infoFor(law) {
  if (lawInfo.has(law)) return lawInfo.get(law);
  const sj = readJson(`${law}/subject.json`) ?? {};
  const slug = baseOf(law);
  const title = text(sj.display_name) ?? text(sj.title) ?? text(sj.name) ?? titleCase(slug);
  const citation = text(sj.citation);
  const src = sj.source ?? (Array.isArray(sj.sources) ? sj.sources[0] : null) ?? {};
  const files = lawFiles.get(law) ?? [];
  const info = {
    law,
    ...whereOf(law),
    title,
    citation: citation && citation !== title ? citation : null,
    source: {
      provider: text(src.provider) ?? text(src.publisher),
      url: typeof src.url === "string" && /^https?:\/\//.test(src.url) ? src.url : null,
      retrieved: text(src.retrieved_date) ?? text(src.retrieved),
    },
    files: files.length,
    sourceLicense: files.includes(`${law}/SOURCE-LICENSE.md`) ? `${law}/SOURCE-LICENSE.md` : null,
    encodings: [],
  };
  lawInfo.set(law, info);
  return info;
}

for (const law of laws) infoFor(law);

const allEncodings = [];
for (const dir of encodingDirs.sort()) {
  const law = lawOf(dir + "/x");
  if (!law) continue;
  const info = infoFor(law);
  const ej = readJson(`${dir}/encoding.json`) ?? {};
  const rel = dir.slice(law.length + 1);
  // The folder under encodings/; an encoding filed in encodings/ itself (or
  // elsewhere) goes by the id its encoding.json gives.
  const folder = rel.startsWith("encodings/") ? rel.slice("encodings/".length) : null;
  const row = folder ?? text(ej.id) ?? text(ej.encoder) ?? baseOf(dir);
  const files = (lawFiles.get(law) ?? []).filter((p) => p.startsWith(dir + "/"));
  const listedTests = new Set(
    [ej.tests, ej.cases].flat().filter((x) => typeof x === "string").map(baseOf)
  );
  const l4 = files.filter((p) => p.endsWith(".l4"));
  const isTest = (p) => TEST_NAME.test(baseOf(p).replace(/\.l4$/, "")) || listedTests.has(baseOf(p));
  const modules = l4.filter((p) => !isTest(p));
  // Questions from the seat first: the questions a reader would ask.
  const ordered = [...modules].sort((a, b) => /seat/i.test(baseOf(b)) - /seat/i.test(baseOf(a)));
  const questions = [];
  let assertions = 0;
  for (const p of ordered) {
    if (!existsSync(join(SRC, p))) continue;
    questions.push(...questionsIn(read(p)));
  }
  for (const p of l4) {
    if (!existsSync(join(SRC, p))) continue;
    assertions += (read(p).match(/^\s*#ASSERT\b/gm) ?? []).length;
  }
  const scopeText =
    typeof ej.scope === "string"
      ? oneLine(ej.scope)
      : ej.scope && typeof ej.scope === "object"
        ? text(ej.scope.encoded) ?? text(ej.scope)
        : null;
  const notes = files.includes(`${dir}/NOTES.md`)
    ? `${dir}/NOTES.md`
    : (lawFiles.get(law) ?? []).includes(`${law}/NOTES.md`)
      ? `${law}/NOTES.md`
      : null;
  const enc = {
    row,
    folder,
    dir,
    version: text(ej.version),
    status: text(ej.status) ?? "draft",
    seat: clip(text(ej.seat), 600),
    scope:
      ej.scope && typeof ej.scope === "object" && !Array.isArray(ej.scope)
        ? Object.entries(ej.scope)
            .map(([k, v]) => [k.replace(/_/g, " "), clip(text(v), 600)])
            .filter(([, v]) => v)
        : scopeText
          ? [["covers", clip(scopeText, 600)]]
          : [],
    scopeShort: clip(scopeText, 160),
    edition: clip(text(ej.edition) ?? text(ej.edition_encoded), 400),
    madeBy: clip(text(ej.encoder) ?? text(ej.method), 400),
    license: clip(text(ej.license), 300),
    modules: modules.length,
    tests: l4.length - modules.length,
    assertions,
    questions,
    notes,
    // The file the extension opens first.
    open: (ordered[0] ?? l4[0] ?? null)?.slice(law.length + 1) ?? null,
  };
  info.encodings.push(enc);
  allEncodings.push({ info, enc });
}

// ── file sizes, from GitHub's trees API ────────────────────────────────

async function fetchSizes(places) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "legalese-com-build" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const sizes = new Map();
  const queue = [...places];
  let failed = null;
  async function worker() {
    while (queue.length && !failed) {
      const place = queue.shift();
      try {
        const res = await fetch(
          `https://api.github.com/repos/${REPO}/git/trees/${sha}:subjects/${place}?recursive=1`,
          { headers, signal: AbortSignal.timeout(60_000) }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const tree = await res.json();
        if (tree.truncated) throw new Error("listing truncated");
        for (const e of tree.tree) if (e.type === "blob") sizes.set(`subjects/${place}/${e.path}`, e.size);
      } catch (err) {
        failed = `${place}: ${err.message}`;
      }
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (failed) {
    console.warn(`build-commons: no file sizes (${failed}); the page shows file counts only`);
    return null;
  }
  return sizes;
}

// Folders only: subjects/ also holds a few files of its own.
const topFolders = [...new Set(paths.filter((p) => p.split("/").length > 2).map((p) => p.split("/")[1]))].sort();
// Kept per commit in .commons-build/, so building again locally asks GitHub again
// only when commons has moved on.
const SIZES_CACHE = join(OUT_PAGE, "sizes.json");
let sizes = null;
if (existsSync(SIZES_CACHE)) {
  const cached = JSON.parse(readFileSync(SIZES_CACHE, "utf8"));
  if (cached.sha === sha) sizes = new Map(Object.entries(cached.sizes));
}
if (!sizes && !process.env.COMMONS_NO_SIZES) {
  sizes = await fetchSizes(topFolders);
  if (sizes) {
    mkdirSync(OUT_PAGE, { recursive: true });
    writeFileSync(SIZES_CACHE, JSON.stringify({ sha, sizes: Object.fromEntries(sizes) }));
  }
}

for (const info of lawInfo.values()) {
  info.bytes = sizes
    ? (lawFiles.get(info.law) ?? []).reduce((n, p) => n + (sizes.get(p) ?? 0), 0)
    : null;
}

// ── figures per place ──────────────────────────────────────────────────

const places = new Map(); // code → place
function placeEntry(code) {
  if (!places.has(code)) {
    const { name, isPlace } = placeOf(code);
    places.set(code, { code, name, isPlace, encodings: 0, lawsEncoded: 0, laws: 0, national: 0, subs: new Map() });
  }
  return places.get(code);
}
for (const info of lawInfo.values()) {
  const p = placeEntry(info.place);
  p.laws++;
  const n = info.encodings.length;
  if (!n) continue;
  p.encodings += n;
  p.lawsEncoded++;
  if (info.sub) p.subs.set(info.sub, (p.subs.get(info.sub) ?? 0) + n);
  else p.national += n;
}

const placeList = [...places.values()].sort(
  (a, b) => b.encodings - a.encodings || b.laws - a.laws || a.name.localeCompare(b.name)
);
const level = (p) => (!p.encodings ? 1 : p.encodings >= 200 ? 4 : p.encodings >= 20 ? 3 : 2);

const questionsTotal = allEncodings.reduce((n, { enc }) => n + enc.questions.length, 0);
const totals = {
  placesWithEncodings: placeList.filter((p) => p.isPlace && p.encodings).length,
  placesTextsOnly: placeList.filter((p) => p.isPlace && !p.encodings && p.laws).length,
  encodings: allEncodings.length,
  lawsEncoded: placeList.reduce((n, p) => n + p.lawsEncoded, 0),
  laws: lawInfo.size,
  questions: questionsTotal,
};

// ── the map ────────────────────────────────────────────────────────────
// A Natural Earth projection of world-atlas 50m, as a grid of glyphs: · for
// land, : for a place whose texts wait for an encoder, § for a place with
// encodings (darker with more of them).

const ISO_NUMERIC = JSON.parse(readFileSync(join(ROOT, "scripts", "commons-iso-numeric.json"), "utf8"));
const world = require("world-atlas/countries-50m.json");
const countries = feature(world, world.objects.countries).features;

// Where a place's label hangs (and its marker, when the place is too small
// for a glyph of its own): [lon, lat]. A place not listed here uses its
// country's centroid.
const ANCHORS = {
  sg: [103.82, 1.35], au: [134, -25], us: [-99, 39], il: [34.9, 31.5], uk: [-2, 53.5], ca: [-100, 57],
  nz: [172.5, -41.5], de: [10.4, 51.1], eu: [4.35, 50.85], br: [-51, -10], vn: [106, 16], je: [-2.13, 49.21],
  ch: [8.2, 46.8], pl: [19.4, 52.1], ie: [-8, 53.2], kr: [127.8, 36.4], jp: [138.5, 36.5], hk: [114.17, 22.32],
  ng: [8, 9.5], in: [79, 22], za: [24, -29], ph: [122, 12.5], ke: [37.9, 0.3], fr: [2.5, 46.6], nl: [5.3, 52.2],
};
// Label positions tuned by eye for this projection: [x, y, text-anchor].
const LABEL_AT = {
  au: [1185, 470, "middle"], sg: [1066, 362, "end"], us: [300, 200, "middle"], ca: [380, 96, "middle"],
  il: [818, 225, "start"], nz: [1316, 566, "start"], br: [480, 412, "middle"], vn: [1072, 296, "end"],
  jp: [1200, 200, "start"], kr: [1140, 178, "end"], in: [976, 262, "middle"], za: [763, 524, "middle"],
  hk: [1124, 252, "start"], ph: [1162, 318, "start"], ke: [834, 368, "start"], ng: [690, 326, "end"],
};
const inEurope = ([lon, lat]) => lon >= -25 && lon <= 40 && lat >= 35 && lat <= 72;

const W = 1440;
const proj = geoNaturalEarth1().rotate([-10, 0]);
proj.fitWidth(W - 20, { type: "Sphere" });
const [tx, ty] = proj.translate();
const yTop = proj([0, 83])[1];
const yBottom = proj([0, -56])[1];
const H = Math.round(yBottom - yTop + 16);
proj.translate([tx, ty - yTop + 8]);

const inside = (x, y) => {
  const p = proj.invert([x, y]);
  if (!p) return null;
  const q = proj(p);
  return q && Math.hypot(q[0] - x, q[1] - y) < 0.5 ? p : null;
};
const bounds = countries.map((f) => geoBounds(f));
function countryAt(lon, lat) {
  for (let i = 0; i < countries.length; i++) {
    const [[x0, y0], [x1, y1]] = bounds[i];
    if (lat < y0 || lat > y1) continue;
    if (x0 <= x1 ? lon < x0 || lon > x1 : lon < x0 && lon > x1) continue;
    if (geoContains(countries[i], [lon, lat])) return countries[i].id;
  }
  return null;
}

const mapped = placeList.filter((p) => p.isPlace && (p.encodings || p.laws));
const byNumeric = new Map();
for (const p of mapped) {
  const num = ISO_NUMERIC[p.code === "uk" ? "GB" : p.code.toUpperCase()];
  if (num) byNumeric.set(num, p);
}
function anchorOf(p) {
  if (ANCHORS[p.code]) return ANCHORS[p.code];
  const num = ISO_NUMERIC[p.code === "uk" ? "GB" : p.code.toUpperCase()];
  const f = countries.find((c) => c.id === num);
  return f ? geoCentroid(f) : null;
}

const CW = 7.2;
const CH = 12;
const COLS = Math.floor(W / CW);
const ROWS = Math.floor(H / CH);
const grid = []; // cells: null (sea), "" (other land) or a place code
for (let r = 0; r < ROWS; r++) {
  const row = [];
  for (let c = 0; c < COLS; c++) {
    const p = inside(c * CW + CW / 2, r * CH + CH / 2);
    let cell = null;
    if (p) {
      const id = countryAt(p[0], p[1]);
      if (id) cell = byNumeric.get(id)?.code ?? "";
    }
    row.push(cell);
  }
  grid.push(row);
}

// Every place gets at least its anchor cell, so small ones still show.
const marked = new Set(); // "r,c" cells drawn bold
for (const p of mapped) {
  const ll = anchorOf(p);
  if (!ll) continue;
  const [x, y] = proj(ll);
  const c = Math.floor(x / CW);
  const r = Math.floor(y / CH);
  p.anchor = { x: Math.round(x), y: Math.round(y), europe: inEurope(ll) };
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
  if (grid[r][c] !== p.code || p.code === "eu") {
    grid[r][c] = p.code;
    marked.add(`${r},${c}`);
  }
}

const levelOf = new Map(mapped.map((p) => [p.code, level(p)]));
const glyphOf = (cell) => (cell === "" ? "·" : levelOf.get(cell) === 1 ? ":" : "§");
const classOf = (cell, bold) => (cell === "" ? "g0" : `g${levelOf.get(cell)}`) + (bold ? " m" : "");
const fmtX = (n) => String(Math.round(n * 10) / 10);

const hits = new Map(); // place code → [[row, col, length], …]
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const cell = grid[r][c];
    if (!cell) continue;
    const runs = hits.get(cell) ?? [];
    const last = runs[runs.length - 1];
    if (last && last[0] === r && last[1] + last[2] === c) last[2]++;
    else runs.push([r, c, 1]);
    hits.set(cell, runs);
  }
}

/** The glyph rows of the cells `keep` lets through. */
function rowsOf(keep) {
  let rows = "";
  for (let r = 0; r < ROWS; r++) {
    const y = fmtX(r * CH + CH * 0.86);
    let spans = "";
    let cur = undefined;
    let xs = [];
    let gs = "";
    const flush = () => {
      if (cur != null && xs.length) spans += `<tspan class="${cur}" x="${xs.join(" ")}">${gs}</tspan>`;
      xs = [];
      gs = "";
    };
    for (let c = 0; c <= COLS; c++) {
      const g = c < COLS ? grid[r][c] : null;
      const cell = g != null && keep(g) ? g : null;
      const cls = cell == null ? null : classOf(cell, marked.has(`${r},${c}`));
      if (cls !== cur) {
        flush();
        cur = cls;
      }
      if (cell != null) {
        xs.push(fmtX(c * CW + CW / 2));
        gs += glyphOf(cell);
      }
    }
    if (spans) rows += `<text y="${y}">${spans}</text>\n`;
  }
  return rows;
}

const svgOf = (rows) => `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<style>text{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px}.g0{fill:#111827;fill-opacity:.5;font-weight:700}.g1{fill:#3A7A80;font-weight:700}.g2{fill:#C8376A;fill-opacity:.55}.g3{fill:#C8376A;fill-opacity:.8}.g4{fill:#C8376A}.m{font-weight:800}</style>
${rows}</svg>
`;
// Layers, so the page's wave can light the section signs and darken the dots.
const isSection = (cell) => glyphOf(cell) === "§";
const mapSvg = svgOf(rowsOf((cell) => !isSection(cell)));
const sectionsSvg = svgOf(rowsOf(isSection));
const dotsSvg = svgOf(rowsOf((cell) => cell === ""));

// ── write ──────────────────────────────────────────────────────────────

const lawId = (law) => law.slice("subjects/".length);
const SAFE_PATH = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

rmSync(OUT_PUBLIC, { recursive: true, force: true });
mkdirSync(join(OUT_PUBLIC, "laws"), { recursive: true });
mkdirSync(OUT_PAGE, { recursive: true });

const placeNames = Object.fromEntries(placeList.map((p) => [p.code, p.name]));
const subNames = {};
for (const p of placeList) for (const s of p.subs.keys()) subNames[`${p.code}/${s}`] = subName(p.code, s);

// Words that say nothing about what a question is about.
const STOP = new Set(
  ("a an the of to in on for by and or is are be was were it its at as with from that this which who whom what " +
    "when where how do does did i my me we our you your he she they them their his her any all no not if than then " +
    "there may must can shall will under s ss section sections act part parts per into out up about such each other " +
    "more most less least many much has have had been being so only also").split(" ")
);
/** An encoding's question words, most used first. */
function wordsOf(questions) {
  const counts = new Map();
  for (const q of questions) {
    const seen = new Set(
      q.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().match(/[a-z][a-z-]{2,}/g) ?? []
    );
    for (const w of seen) if (!STOP.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([w]) => w).join(" ");
}

const index = [];
const words = [];
let skipped = 0;
for (const { info, enc } of allEncodings) {
  const id = lawId(info.law);
  if (!SAFE_PATH.test(id)) {
    skipped++;
    continue;
  }
  index.push({
    l: id,
    e: enc.row,
    t: info.title,
    ...(info.citation ? { c: info.citation } : {}),
    p: info.place,
    ...(info.sub ? { s: info.sub } : {}),
    ...(enc.version ? { v: enc.version } : {}),
    st: enc.status,
    ...(enc.scopeShort ? { sc: enc.scopeShort } : {}),
    n: enc.questions.length,
    q: enc.questions.slice(0, 3).map((q) => clip(q, 140)),
  });
  words.push(wordsOf(enc.questions));
}
writeFileSync(
  join(OUT_PUBLIC, "index.json"),
  JSON.stringify({ commit: sha, places: placeNames, subs: subNames, encodings: index })
);
// In the index's order.
writeFileSync(join(OUT_PUBLIC, "words.json"), JSON.stringify({ commit: sha, words }));

for (const info of lawInfo.values()) {
  const id = lawId(info.law);
  if (!info.encodings.length || !SAFE_PATH.test(id)) continue;
  const file = join(OUT_PUBLIC, "laws", `${id}.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    JSON.stringify({
      commit: sha,
      id,
      dir: info.law,
      title: info.title,
      citation: info.citation,
      place: info.place,
      sub: info.sub,
      source: info.source,
      files: info.files,
      bytes: info.bytes,
      sourceLicense: info.sourceLicense,
      encodings: info.encodings
        .sort((a, b) => b.questions.length - a.questions.length || a.row.localeCompare(b.row))
        .map(({ scopeShort, ...e }) => e),
    })
  );
}

writeFileSync(join(OUT_PUBLIC, "map.svg"), mapSvg);
writeFileSync(join(OUT_PUBLIC, "map-sections.svg"), sectionsSvg);
writeFileSync(join(OUT_PUBLIC, "map-dots.svg"), dotsSvg);

const CALLOUT = { x: 628, y: 96, step: 16 };
const page = {
  commit: { sha, date: committed },
  totals,
  map: { width: W, height: H, cw: CW, ch: CH, callout: CALLOUT },
  places: placeList.map((p) => {
    const at = p.anchor && !p.anchor.europe ? LABEL_AT[p.code] ?? [p.anchor.x + 8, p.anchor.y + 4, "start"] : null;
    return {
      code: p.code,
      name: p.name,
      isPlace: p.isPlace,
      level: p.isPlace ? level(p) : 0,
      encodings: p.encodings,
      lawsEncoded: p.lawsEncoded,
      laws: p.laws,
      national: p.national,
      nationalName: NATIONAL[p.code] ?? "National",
      subs: [...p.subs.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([code, encodings]) => ({ code, name: subName(p.code, code), encodings })),
      anchor: p.anchor ?? null,
      label: at ? { x: at[0], y: at[1], anchor: at[2] } : null,
      hit: hits.get(p.code) ?? [],
    };
  }),
};
writeFileSync(join(OUT_PAGE, "page.json"), JSON.stringify(page));

console.log(
  `build-commons: ${sha.slice(0, 7)} (${committed.slice(0, 10)}): ${totals.encodings} encodings of ${totals.lawsEncoded} laws, ` +
    `${totals.laws} laws, ${totals.placesWithEncodings} places with encodings, ${totals.placesTextsOnly} with texts only, ` +
    `${totals.questions} questions${skipped ? `; ${skipped} encodings skipped for an unusual path` : ""}`
);
