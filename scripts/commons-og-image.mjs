#!/usr/bin/env node
/**
 * The link preview (Open Graph image) of legalese.com/commons: the page's
 * heading over its map, photographed by headless Chrome into
 * public/opengraph/commons.png (1800 × 945). It names no figures, so it is
 * made by hand, not on every build: `npm run commons && npm run commons-og`
 * when the map has changed enough to be worth a new picture.
 *
 * Chrome is found at CHROME_PATH, on the PATH (google-chrome, chromium) or
 * where macOS installs it.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const PAGE = join(ROOT, ".commons-build", "page.json");
const MAP = join(ROOT, "public", "commons", "map.svg");
const SECTIONS = join(ROOT, "public", "commons", "map-sections.svg");
const LOGO = join(ROOT, "public", "assets", "logos", "legalese-logo.png");
const OUT = join(ROOT, "public", "opengraph", "commons.png");

function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    try {
      return execFileSync("which", [name], { encoding: "utf8" }).trim();
    } catch {}
  }
  const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  return existsSync(mac) ? mac : null;
}

const chrome = findChrome();
if (!chrome) {
  console.error("commons-og-image: no Chrome found; set CHROME_PATH");
  process.exit(1);
}
if (!existsSync(PAGE) || !existsSync(MAP) || !existsSync(SECTIONS)) {
  console.error("commons-og-image: no Commons build; run npm run commons first");
  process.exit(1);
}

const page = JSON.parse(readFileSync(PAGE, "utf8"));
const { width: W, height: H, callout } = page.map;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// The map's labels as the page draws them, names only: counts would go stale.
const onMap = page.places.filter((p) => p.isPlace && p.anchor);
const europe = onMap
  .filter((p) => p.anchor.europe)
  .sort((a, b) => b.encodings - a.encodings || b.laws - a.laws || a.name.localeCompare(b.name));
let labels = "";
for (const p of onMap.filter((p) => !p.anchor.europe && p.label)) {
  labels += `<text class="${p.encodings ? "lb" : "lt"}" x="${p.label.x}" y="${p.label.y}" text-anchor="${p.label.anchor}">${esc(p.name)}</text>`;
}
europe.forEach((p, i) => {
  labels += `<text class="${p.encodings ? "lb" : "lt"}" x="${callout.x}" y="${callout.y + i * callout.step}" text-anchor="end">${esc(p.name)}</text>`;
});
if (europe.length) {
  const last = callout.y + (europe.length - 1) * callout.step;
  labels += `<path d="M${callout.x + 8} ${callout.y - 6} V${last + 2} M${callout.x + 8} ${Math.round((callout.y - 6 + last + 2) / 2)} H${callout.x + 26}" fill="none" stroke="#111827" stroke-opacity=".35"/>`;
}

const html = `<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Merriweather:wght@700;900&display=block">
<style>
html,body{margin:0;width:1200px;height:630px;overflow:hidden}
body{background:linear-gradient(135deg,#fff 0%,#fffbeb 62%);font-family:Inter,system-ui,sans-serif;color:#111827;position:relative}
.brand{position:absolute;left:44px;top:34px;display:flex;align-items:center;gap:6px;font:700 22px Merriweather,Georgia,serif;letter-spacing:-.02em}
.brand img{width:34px;height:34px;border-radius:4px}
.head{position:relative;z-index:1;text-align:center;padding-top:38px;text-shadow:0 0 14px #fffdf6,0 0 4px #fffdf6}
h1{margin:0 0 12px;font:900 62px/1.05 Merriweather,Georgia,serif;letter-spacing:-.04em}
p{margin:0;font-size:22px;line-height:1.5;color:#4b5563}
p b{color:#C8376A;font-weight:700}
.map{position:absolute;left:50%;top:180px;width:1020px;transform:translateX(-50%);
  -webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 110px);mask-image:linear-gradient(to bottom,transparent 0,#000 110px)}
.map img,.map svg{display:block;width:100%;height:auto}
.map svg,.map .over{position:absolute;inset:0;height:100%}
text{font-family:Inter,system-ui,sans-serif;paint-order:stroke;stroke:#fffcf3;stroke-width:5px;stroke-linejoin:round}
.lb{font-size:16px;font-weight:600;fill:#111827}
.lt{font-size:14px;font-weight:500;fill:#2f6469}
</style></head>
<body>
<div class="brand"><img src="${pathToFileURL(LOGO)}" alt="">Legalese</div>
<div class="head">
<h1>Legalese Commons</h1>
<p>Open rules-as-code encodings of laws and public policy</p>
<p><b>Thousands</b> of encodings from all over the world, free to use and build on</p>
</div>
<div class="map"><img src="${pathToFileURL(MAP)}" alt=""><img class="over" src="${pathToFileURL(SECTIONS)}" alt=""><svg viewBox="0 0 ${W} ${H}">${labels}</svg></div>
</body></html>
`;

const dir = mkdtempSync(join(tmpdir(), "commons-og-"));
try {
  const file = join(dir, "og.html");
  writeFileSync(file, html);
  execFileSync(
    chrome,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--hide-scrollbars",
      "--allow-file-access-from-files",
      `--user-data-dir=${join(dir, "profile")}`,
      "--window-size=1200,630",
      "--force-device-scale-factor=1.5",
      "--virtual-time-budget=10000",
      `--screenshot=${OUT}`,
      pathToFileURL(file).href,
    ],
    { stdio: "ignore", timeout: 60_000 }
  );
} catch (err) {
  console.error(`commons-og-image: Chrome failed (${err.message})`);
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
if (!process.exitCode) console.log("commons-og-image: public/opengraph/commons.png");
