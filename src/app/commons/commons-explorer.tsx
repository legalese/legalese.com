"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CommonsPage,
  CommonsPlace,
  IndexEntry,
  IndexFile,
  LawEncoding,
  LawFile,
  WordsFile,
} from "./commons-types";
import { EXTENSION_URL, cloneLink } from "@/lib/vscode-clone";

const REPO_URL = "https://github.com/legalese/commons";
const FIRST_RESULTS = 8;
const MAX_RESULTS = 200;
// How many results scrolling brings into view when they first show up.
const REVEAL_RESULTS = 3;

const fmt = (n: number) => n.toLocaleString("en-GB");
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const count = (n: number) => (n < WORDS.length ? WORDS[n] : fmt(n));

/** Scroll the page by `by` pixels, smoothly unless the reader asks for less motion. */
function scrollPage(by: number) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollBy({ top: by, behavior: still ? "auto" : "smooth" });
}

function sizeText(bytes: number): string {
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(bytes >= 1e7 ? 0 : 1).replace(/\.0$/, "")} MB`;
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`;
  return `${bytes} bytes`;
}

const norm = (s: string | undefined) =>
  (s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

// ── search ────────────────────────────────────────────────────────────

interface Doc {
  entry: IndexEntry;
  key: string;
  title: string;
  cite: string;
  place: string;
  row: string;
  questions: string;
  words: string;
  scope: string;
}

const startsWord = (hay: string, t: string) =>
  hay.startsWith(t) || hay.includes(" " + t) || hay.includes("(" + t);

/** How well each word of the query matches: in the title counts most, then
 *  the citation, the place, the questions shown, the words of all its
 *  questions, the encoding's name, the scope. */
function scoreOf(doc: Doc, terms: string[]): { score: number; matched: number } {
  let score = 0;
  let matched = 0;
  for (const t of terms) {
    let best = 0;
    if (startsWord(doc.title, t)) best = 10;
    else if (doc.title.includes(t)) best = 6;
    if (best < 5 && doc.cite.includes(t)) best = 5;
    if (best < 4 && startsWord(doc.place, t)) best = 4;
    if (best < 3 && doc.questions.includes(t)) best = 3;
    if (best < 2 && startsWord(doc.words, t)) best = 2;
    if (best < 2 && doc.row.includes(t)) best = 2;
    if (best < 1 && doc.scope.includes(t)) best = 1;
    if (best) matched++;
    score += best;
  }
  return { score, matched };
}

const keyOf = (e: IndexEntry) => `${e.l}#${e.e}`;

let indexPromise: Promise<IndexFile> | null = null;
function loadIndex(): Promise<IndexFile> {
  indexPromise ??= fetch("/commons/index.json").then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json() as Promise<IndexFile>;
  });
  indexPromise.catch(() => (indexPromise = null));
  return indexPromise;
}

let wordsPromise: Promise<WordsFile> | null = null;
function loadWords(): Promise<WordsFile> {
  wordsPromise ??= fetch("/commons/words.json").then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json() as Promise<WordsFile>;
  });
  wordsPromise.catch(() => (wordsPromise = null));
  return wordsPromise;
}

const lawCache = new Map<string, Promise<LawFile>>();
function loadLaw(id: string): Promise<LawFile> {
  let p = lawCache.get(id);
  if (!p) {
    p = fetch(`/commons/laws/${id}.json`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<LawFile>;
    });
    p.catch(() => lawCache.delete(id));
    lawCache.set(id, p);
  }
  return p;
}

// ── the whole explorer: map, search, details ─────────────────────────

export function CommonsExplorer({ page, children }: { page: CommonsPage; children: React.ReactNode }) {
  const [place, setPlace] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  const choosePlace = useCallback((code: string) => {
    setPlace(code);
    searchRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <>
      <div className="bg-gradient-to-br from-white to-amber-50 to-60% pb-2">
        <div className="container mx-auto px-5">{children}</div>
        <CommonsMap page={page} onChoose={choosePlace} />
      </div>
      <Search page={page} place={place} setPlace={setPlace} inputRef={inputRef} rootRef={searchRef} />
    </>
  );
}

// ── map ───────────────────────────────────────────────────────────────

function CommonsMap({ page, onChoose }: { page: CommonsPage; onChoose: (code: string) => void }) {
  const { width: W, height: H, cw, ch, callout } = page.map;
  const [shown, setShown] = useState<{ code: string; x: number; y: number; callout: boolean } | null>(null);
  const hideTimer = useRef<number | null>(null);

  const onMap = page.places.filter((p) => p.isPlace && p.anchor);
  const europe = onMap
    .filter((p) => p.anchor!.europe)
    .sort((a, b) => b.encodings - a.encodings || b.laws - a.laws || a.name.localeCompare(b.name));
  const elsewhere = onMap.filter((p) => !p.anchor!.europe && p.label);
  const byCode = useMemo(() => new Map(page.places.map((p) => [p.code, p])), [page.places]);

  const show = (code: string, x: number, y: number, callout: boolean) => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    setShown({ code, x, y, callout });
  };
  const hideSoon = () => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setShown(null), 180);
  };
  const keep = () => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
  };

  const handlers = (p: CommonsPlace, x: number, y: number, callout = false) => ({
    onMouseEnter: () => show(p.code, x, y, callout),
    onMouseLeave: hideSoon,
    onFocus: () => show(p.code, x, y, callout),
    onBlur: hideSoon,
    onClick: () => p.encodings && onChoose(p.code),
    onKeyDown: (e: React.KeyboardEvent) => {
      if ((e.key === "Enter" || e.key === " ") && p.encodings) {
        e.preventDefault();
        onChoose(p.code);
      } else if (e.key === "Escape") setShown(null);
    },
  });

  const countText = (p: CommonsPlace) =>
    p.encodings ? (
      <tspan className="cmn-lc" dx="5">{fmt(p.encodings)}</tspan>
    ) : (
      <tspan className="cmn-ltc" dx="5">{fmt(p.laws)} texts</tspan>
    );
  const labelOf = (p: CommonsPlace) =>
    p.encodings
      ? `${p.name}: ${fmt(p.encodings)} encodings of ${fmt(p.lawsEncoded)} laws`
      : `${p.name}: ${fmt(p.laws)} texts, waiting for an encoder`;

  /** Where a place's card hangs from: its label, or its line in the Europe list. */
  const where = (p: CommonsPlace): [number, number, boolean] =>
    p.anchor!.europe
      ? [callout.x, callout.y + europe.indexOf(p) * callout.step, true]
      : [p.label?.x ?? p.anchor!.x, p.label?.y ?? p.anchor!.y, false];

  const card = shown && byCode.get(shown.code);
  const lastY = callout.y + (europe.length - 1) * callout.step;

  return (
    <div className="relative mx-auto max-w-[1440px] -mt-2 md:-mt-8">
      <div className="cmn-mapfade relative">
        <div className="cmn-wave-glint" aria-hidden="true" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/commons/map.svg" alt="" width={W} height={H} className="block h-auto w-full" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/commons/map-sections.svg" alt="" width={W} height={H} className="absolute inset-0 h-full w-full" />
        <div className="cmn-wave absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/commons/map-dots.svg" alt="" width={W} height={H} className="cmn-wave-dots absolute inset-0 h-full w-full" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/commons/map-sections.svg" alt="" width={W} height={H} className="cmn-wave-sections absolute inset-0 h-full w-full" />
        </div>
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox={`0 0 ${W} ${H}`}
          role="group"
          aria-label="Places the Commons holds law from: section signs mark places with encodings, colons places whose texts wait for an encoder"
        >
          {onMap.map((p) => (
            <g key={p.code} className="cmn-hit" {...handlers(p, ...where(p))} aria-hidden="true">
              {p.hit.map(([r, c, n]) => (
                <rect key={`${r},${c}`} x={c * cw} y={r * ch} width={n * cw} height={ch} />
              ))}
            </g>
          ))}
          <g className="cmn-labels">
            {elsewhere.map((p) => (
              <g key={p.code} tabIndex={0} role="button" aria-label={labelOf(p)} className="cmn-place" {...handlers(p, p.label!.x, p.label!.y)}>
                <text className={p.encodings ? "cmn-lb" : "cmn-lt"} x={p.label!.x} y={p.label!.y} textAnchor={p.label!.anchor}>
                  {p.name}
                  {countText(p)}
                </text>
              </g>
            ))}
            {europe.map((p, i) => (
              <g key={p.code} tabIndex={0} role="button" aria-label={labelOf(p)} className="cmn-place" {...handlers(p, callout.x, callout.y + i * callout.step, true)}>
                <text className={p.encodings ? "cmn-lb" : "cmn-lt"} x={callout.x} y={callout.y + i * callout.step} textAnchor="end">
                  {p.name}
                  {countText(p)}
                </text>
              </g>
            ))}
            {europe.length > 0 && (
              <path
                d={`M${callout.x + 8} ${callout.y - 6} V${lastY + 2} M${callout.x + 8} ${Math.round((callout.y - 6 + lastY + 2) / 2)} H${callout.x + 26}`}
                fill="none"
                stroke="#111827"
                strokeOpacity={0.35}
              />
            )}
          </g>
        </svg>
      </div>

      {card && shown && (
        <PlaceCard
          place={card}
          style={cardPlace(shown, W, H, callout.x)}
          onEnter={keep}
          onLeave={hideSoon}
          onChoose={onChoose}
        />
      )}

      {/* On a phone the labels are too small to read: a list follows the map. */}
      <div className="container mx-auto flex flex-wrap gap-2 px-5 pt-3 md:hidden">
        {onMap.map((p) =>
          p.encodings ? (
            <button key={p.code} type="button" className="cmn-chip" onClick={() => onChoose(p.code)}>
              {p.name} <span className="font-bold text-accent">{fmt(p.encodings)}</span>
            </button>
          ) : null
        )}
      </div>
    </div>
  );
}

/** Beside the Europe list; elsewhere centred on the label, below it in the
 *  north and above it in the south, so the label stays readable. */
function cardPlace(
  at: { x: number; y: number; callout: boolean },
  W: number,
  H: number,
  calloutX: number
): React.CSSProperties {
  const pct = (n: number, of: number) => `${(n / of) * 100}%`;
  if (at.callout) return { left: pct(calloutX + 34, W), top: pct(at.y - 16, H) };
  return {
    left: `clamp(8px, calc(${pct(at.x, W)} - 105px), calc(100% - 218px))`,
    ...(at.y < H * 0.45 ? { top: pct(at.y + 12, H) } : { bottom: pct(H - at.y + 20, H) }),
  };
}

function PlaceCard({
  place: p,
  style,
  onEnter,
  onLeave,
  onChoose,
}: {
  place: CommonsPlace;
  style: React.CSSProperties;
  onEnter: () => void;
  onLeave: () => void;
  onChoose: (code: string) => void;
}) {
  const parts: [string, number][] = [];
  if (p.national && p.subs.length) parts.push([p.nationalName, p.national]);
  for (const s of p.subs) parts.push([s.code.toUpperCase(), s.encodings]);
  const shown = parts.slice(0, 5);
  const rest = parts.slice(5);

  return (
    <div className="cmn-card" style={style} onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <div className="text-[15px] font-bold">{p.name}</div>
      {p.encodings ? (
        <>
          <div className="mb-1.5 text-gray-600">
            <span className="font-bold text-accent">{fmt(p.encodings)}</span>{" "}
            {p.encodings === 1 ? "encoding" : "encodings"} of {fmt(p.lawsEncoded)}{" "}
            {p.lawsEncoded === 1 ? "law" : "laws"}
          </div>
          {shown.length > 1 && (
            <div className="text-gray-700">
              {shown.map(([n, c]) => `${n} ${fmt(c)}`).join(" · ")}
              {rest.length > 0 &&
                ` · ${count(rest.length)} more ${fmt(rest.reduce((n, [, c]) => n + c, 0))}`}
            </div>
          )}
          <button type="button" className="cmn-link mt-1.5 block font-semibold" onClick={() => onChoose(p.code)}>
            Search these →
          </button>
        </>
      ) : (
        <>
          <div className="mb-1.5 text-gray-600">
            <span className="font-bold text-[#2f6469]">{fmt(p.laws)}</span>{" "}
            {p.laws === 1 ? "law" : "laws"} deposited, waiting for an encoder
          </div>
          <a className="cmn-link mt-1.5 block font-semibold" href="#get-involved">
            Encode one →
          </a>
        </>
      )}
    </div>
  );
}

// ── search ────────────────────────────────────────────────────────────

function Search({
  page,
  place,
  setPlace,
  inputRef,
  rootRef,
}: {
  page: CommonsPage;
  place: string;
  setPlace: (code: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  rootRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState<IndexFile | null>(null);
  const [words, setWords] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [mac, setMac] = useState(true);

  const ensureIndex = useCallback(() => {
    if (index) return;
    loadIndex().then(
      (i) => {
        setIndex(i);
        setFailed(false);
        // Questions beyond the first few: searchable a moment later.
        loadWords().then(
          (w) => w.commit === i.commit && w.words.length === i.encodings.length && setWords(w.words),
          () => {}
        );
      },
      () => setFailed(true)
    );
  }, [index]);

  useEffect(() => {
    if (place) ensureIndex();
  }, [place, ensureIndex]);

  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        inputRef.current?.focus({ preventScroll: true });
        ensureIndex();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ensureIndex, inputRef, rootRef]);

  const docs = useMemo<Doc[]>(() => {
    if (!index) return [];
    return index.encodings.map((e, i) => ({
      entry: e,
      key: keyOf(e),
      title: norm(e.t),
      cite: norm(e.c),
      place: norm(
        [index.places[e.p], e.s ? index.subs[`${e.p}/${e.s}`] : "", e.p, e.s].filter(Boolean).join(" ")
      ),
      row: norm(e.e),
      questions: norm(e.q.join(" ")),
      words: words?.[i] ?? "",
      scope: norm(e.sc),
    }));
  }, [index, words]);

  // Encodings that match every word; when none does, those that match the
  // most words (`partial`).
  const { results, partial } = useMemo<{ results: IndexEntry[]; partial: boolean }>(() => {
    const terms = norm(query).split(/\s+/).filter(Boolean);
    if (!terms.length && !place) return { results: [], partial: false };
    const inPlace = place ? docs.filter((d) => d.entry.p === place) : docs;
    if (!terms.length) {
      return {
        results: inPlace.map((d) => d.entry).sort((a, b) => b.n - a.n || a.t.localeCompare(b.t)),
        partial: false,
      };
    }
    const scored = inPlace.map((d) => ({ d, ...scoreOf(d, terms) })).filter((x) => x.matched > 0);
    const most = Math.max(0, ...scored.map((x) => x.matched));
    return {
      results: scored
        .filter((x) => x.matched === most)
        .sort((a, b) => b.score - a.score || b.d.entry.n - a.d.entry.n || a.d.entry.t.localeCompare(b.d.entry.t))
        .map((x) => x.d.entry),
      partial: most > 0 && most < terms.length,
    };
  }, [docs, query, place]);

  useEffect(() => {
    setActive(0);
    setAll(false);
  }, [query, place]);

  const visible = results.slice(0, all ? MAX_RESULTS : FIRST_RESULTS);

  // When typing first brings up results, scroll just enough to show the
  // first few, keeping the search field on screen. Once per query: clearing
  // the field starts over.
  const listRef = useRef<HTMLUListElement>(null);
  const revealed = useRef(false);
  const typed = query.trim() !== "";
  useEffect(() => {
    if (!typed) {
      revealed.current = false;
      return;
    }
    if (revealed.current || !visible.length) return;
    revealed.current = true;
    const list = listRef.current;
    const card = rootRef.current;
    const last = list?.children[Math.min(list.children.length, REVEAL_RESULTS) - 1];
    if (!last || !card) return;
    const view = window.visualViewport?.height ?? window.innerHeight;
    const want = last.getBoundingClientRect().bottom + 24 - view;
    const room = card.getBoundingClientRect().top - 24;
    const by = Math.min(want, room);
    if (by > 0) scrollPage(by);
  }, [typed, visible.length, rootRef]);

  // Once an opened result's details are in, bring them on screen, but no
  // further than keeps the result above it (or, for the first, the count
  // line) in view.
  const revealOpened = (i: number) => {
    const list = listRef.current;
    const box = list?.children[i];
    if (!list || !box) return;
    const above = i > 0 ? list.children[i - 1] : list.previousElementSibling;
    const view = window.visualViewport?.height ?? window.innerHeight;
    const room = (above ?? box).getBoundingClientRect().top - 16;
    const want = box.getBoundingClientRect().bottom + 24 - view;
    if (room < 0) scrollPage(room);
    else if (want > 0) scrollPage(Math.min(want, room));
  };

  const placeName = (e: IndexEntry) =>
    index
      ? [e.s ? index.subs[`${e.p}/${e.s}`] : null, index.places[e.p]].filter(Boolean).join(", ")
      : e.p;

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, visible.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && visible[active]) {
      e.preventDefault();
      const k = keyOf(visible[active]);
      setOpen((o) => (o === k ? null : k));
    } else if (e.key === "Escape") {
      if (open) setOpen(null);
      else setQuery("");
    }
  };

  const places = page.places.filter((p) => p.encodings > 0);
  const hasQuery = query.trim() !== "" || place !== "";

  return (
    <div ref={rootRef} className="relative mx-auto mt-4 max-w-[800px] scroll-mt-6 px-4 md:-mt-[84px] md:px-5">
      <div className="cmn-search">
        <div className="mb-2 ml-1 flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="commons-q" className="text-sm font-semibold text-gray-700">
            Find an encoding
          </label>
          <select
            className="cmn-select text-sm"
            aria-label="Place"
            value={place}
            onChange={(e) => setPlace(e.target.value)}
            onFocus={ensureIndex}
          >
            <option value="">All places</option>
            {places.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name} ({fmt(p.encodings)})
              </option>
            ))}
          </select>
        </div>
        <div className="cmn-field">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#6b7280" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-5-5" />
          </svg>
          <input
            id="commons-q"
            ref={inputRef}
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="A law, a place or a question, e.g. notice period"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={ensureIndex}
            onKeyDown={onKeyDown}
            aria-controls="commons-results"
            aria-describedby="commons-count"
          />
          <kbd className="hidden md:inline">{mac ? "⌘ K" : "Ctrl K"}</kbd>
        </div>

        {!hasQuery && (
          <p className="mx-1 mt-3 text-[15px] text-gray-600">
            Try{" "}
            {["employment", "privacy", "long service leave"].map((t, i) => (
              <span key={t}>
                {i > 0 && (i === 2 ? " or " : ", ")}
                <button type="button" className="cmn-link" onClick={() => { setQuery(t); ensureIndex(); inputRef.current?.focus(); }}>
                  {t}
                </button>
              </span>
            ))}
            , or pick a place on the map.
          </p>
        )}

        <div id="commons-count" aria-live="polite" className="mx-1 mt-3 text-sm text-gray-600">
          {hasQuery &&
            (failed
              ? "The index didn’t load. Check your connection and try again."
              : !index
                ? "Loading the index…"
                : !results.length
                  ? "No encoding matches. Try other words, or another place."
                  : partial
                    ? `No encoding matches every word. ${fmt(results.length)} match some of them:`
                    : `${fmt(results.length)} ${results.length === 1 ? "encoding matches" : "encodings match"}`)}
        </div>

        {visible.length > 0 && (
          <ul ref={listRef} id="commons-results" className="mt-2 flex flex-col gap-1.5">
            {visible.map((e, i) => {
              const k = keyOf(e);
              const isOpen = open === k;
              return (
                <li key={k} className={`cmn-result${i === active ? " on" : ""}${isOpen ? " open" : ""}`}>
                  <button
                    type="button"
                    className="cmn-result-head"
                    aria-expanded={isOpen}
                    onClick={() => {
                      setActive(i);
                      setOpen(isOpen ? null : k);
                    }}
                  >
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="text-base font-semibold text-gray-900">{e.t}</span>
                      <span className="text-sm text-gray-500">{placeName(e)}</span>
                    </span>
                    {!isOpen && (e.n > 0 || e.sc) && (
                      <span className="mt-0.5 block text-sm text-gray-600">
                        {[e.n > 0 && `${fmt(e.n)} ${e.n === 1 ? "question" : "questions"}`, e.sc]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    )}
                  </button>
                  {isOpen && <Detail entry={e} onReady={() => revealOpened(i)} />}
                </li>
              );
            })}
          </ul>
        )}
        {results.length > visible.length && (
          <button type="button" className="cmn-link mx-1 mt-3 text-[15px] font-semibold" onClick={() => setAll(true)}>
            {all
              ? `Showing ${fmt(visible.length)} of ${fmt(results.length)}: add a word to narrow it`
              : `Show all ${fmt(results.length)} →`}
          </button>
        )}
      </div>
    </div>
  );
}

// ── an encoding's details ─────────────────────────────────────────────

function Detail({ entry, onReady }: { entry: IndexEntry; onReady?: () => void }) {
  const [law, setLaw] = useState<LawFile | null>(null);
  const [failed, setFailed] = useState(false);
  const [row, setRow] = useState(entry.e);
  const [allQuestions, setAllQuestions] = useState(false);

  // Tell the list once the details have rendered, so it can scroll to them.
  const ready = useRef(onReady);
  ready.current = onReady;
  const told = useRef(false);
  useEffect(() => {
    if ((law || failed) && !told.current) {
      told.current = true;
      ready.current?.();
    }
  }, [law, failed]);

  useEffect(() => {
    let live = true;
    loadLaw(entry.l).then(
      (l) => live && setLaw(l),
      () => live && setFailed(true)
    );
    return () => {
      live = false;
    };
  }, [entry.l]);

  useEffect(() => setAllQuestions(false), [row]);

  if (failed) return <div className="cmn-detail text-gray-600">The details didn’t load. Check your connection and try again.</div>;
  if (!law) return <div className="cmn-detail text-gray-500">Loading…</div>;

  const enc: LawEncoding | undefined = law.encodings.find((e) => e.row === row) ?? law.encodings[0];
  if (!enc) return null;
  const others = law.encodings.filter((e) => e !== enc);
  const l4 = enc.modules + enc.tests;
  const questions = allQuestions ? enc.questions : enc.questions.slice(0, 5);

  return (
    <div className="cmn-detail">
      {law.citation && <div className="text-[15px] text-gray-500">{law.citation}</div>}

      {enc.seat && (
        <p className="mt-4 text-[15px] leading-relaxed text-gray-700">
          <span className="font-semibold text-gray-900">Written for </span>
          {enc.seat}
        </p>
      )}

      <div className="cmn-figures">
        {enc.questions.length > 0 && <Fig n={fmt(enc.questions.length)} what={enc.questions.length === 1 ? "question it answers" : "questions it answers"} />}
        {enc.assertions > 0 && <Fig n={fmt(enc.assertions)} what="test assertions" />}
        {l4 > 0 && <Fig n={fmt(l4)} what={`L4 files, ${fmt(enc.tests)} of them tests`} />}
        <Fig
          n={law.bytes != null ? sizeText(law.bytes) : fmt(law.files)}
          what={law.bytes != null ? `to open, ${fmt(law.files)} files` : "files to open"}
        />
      </div>

      {enc.scope.length > 0 && (
        <dl className="cmn-dl">
          {enc.scope.map(([k, v]) => (
            <div key={k}>
              <dt>{k === "covers" ? "What it covers" : k.charAt(0).toUpperCase() + k.slice(1)}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {enc.questions.length > 0 && (
        <div className="mt-5">
          <div className="mb-1.5 text-sm font-semibold text-gray-900">Questions it answers</div>
          <ul className={`cmn-questions${allQuestions ? " all" : ""}`}>
            {questions.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
          {enc.questions.length > 5 && (
            <button type="button" className="cmn-link mt-1.5 text-sm font-semibold" onClick={() => setAllQuestions((a) => !a)}>
              {allQuestions ? "Fewer questions" : `All ${fmt(enc.questions.length)} questions →`}
            </button>
          )}
        </div>
      )}

      <dl className="cmn-dl">
        {(law.source.provider || law.source.url) && (
          <div>
            <dt>Source</dt>
            <dd>
              {law.source.url ? (
                <a className="cmn-link" href={law.source.url} target="_blank" rel="noopener noreferrer">
                  {law.source.provider ?? new URL(law.source.url).host}
                </a>
              ) : (
                law.source.provider
              )}
              {enc.edition && <>, {enc.edition}</>}
            </dd>
          </div>
        )}
        <div>
          <dt>Encoding</dt>
          <dd>
            {enc.row}
            {enc.version && <>, version {enc.version}</>}
          </dd>
        </div>
        {others.length > 0 && (
          <div>
            <dt>Other encodings</dt>
            <dd>
              {others.map((o, i) => (
                <span key={o.row}>
                  {i > 0 && " · "}
                  <button type="button" className="cmn-link" onClick={() => setRow(o.row)}>
                    {o.row}
                  </button>
                  {o.version && <span className="text-gray-500">, {o.version}</span>}
                </span>
              ))}
            </dd>
          </div>
        )}
      </dl>

      <p className="cmn-status">
        Legalese Commons encodings, like all rules-as-code formalizations, are interpretations of the
        original text and might not be generally applicable. Always check with a lawyer before basing
        decisions on them. See the{" "}
        <a
          className="cmn-link"
          href={`${REPO_URL}/blob/main/${law.sourceLicense ?? "LICENSE"}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {law.sourceLicense ? "source license" : "license"}
        </a>
        .
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <OpenInVSCode law={law} />
        <a className="cmn-btn ghost" href={`${REPO_URL}/tree/main/${enc.dir}`} target="_blank" rel="noopener noreferrer">
          View on GitHub
        </a>
        {enc.notes && (
          <a className="cmn-link text-[15px] font-semibold" href={`${REPO_URL}/blob/main/${enc.notes}`} target="_blank" rel="noopener noreferrer">
            Read its NOTES.md →
          </a>
        )}
      </div>
    </div>
  );
}

function Fig({ n, what }: { n: string; what: string }) {
  return (
    <div>
      <div className="font-merriweather text-2xl font-black leading-tight tracking-tight">{n}</div>
      <div className="text-sm text-gray-600">{what}</div>
    </div>
  );
}

function OpenInVSCode({ law }: { law: LawFile }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        className="cmn-btn"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
      >
        Open in VS Code
      </button>
      {open && (
        <div className="cmn-popover" role="dialog" aria-label="Open in VS Code">
          <p>Clones only this encoding into a folder with the L4 extension for VS Code.</p>
          <a className="cmn-btn" href={cloneLink(`${REPO_URL}.git`, law.dir)} onClick={() => setOpen(false)}>
            Open in VS Code
          </a>
          <p className="mt-2.5 text-[13px] text-gray-500">
            Not set up yet? Get{" "}
            <a className="cmn-link" href="https://code.visualstudio.com/" target="_blank" rel="noopener noreferrer">
              VS Code
            </a>{" "}
            and{" "}
            <a className="cmn-link" href={EXTENSION_URL} target="_blank" rel="noopener noreferrer">
              the L4 extension
            </a>
            .
          </p>
        </div>
      )}
    </div>
  );
}
