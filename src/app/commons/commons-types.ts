/** The shapes scripts/build-commons.mjs writes. */

export interface CommonsPlace {
  code: string;
  name: string;
  /** False for the folders that are kinds of text, not places (contracts, …). */
  isPlace: boolean;
  /** 0 not on the map, 1 texts only, 2–4 encodings (more is darker). */
  level: number;
  encodings: number;
  lawsEncoded: number;
  laws: number;
  /** Encodings of laws of the whole place, not of a state or province. */
  national: number;
  nationalName: string;
  subs: { code: string; name: string; encodings: number }[];
  /** Where the place is on the map, in map pixels. */
  anchor: { x: number; y: number; europe: boolean } | null;
  label: { x: number; y: number; anchor: "start" | "middle" | "end" } | null;
  /** The place's glyphs as [row, column, length] runs, for hovering. */
  hit: [number, number, number][];
}

export interface CommonsPage {
  commit: { sha: string; date: string };
  totals: {
    placesWithEncodings: number;
    placesTextsOnly: number;
    encodings: number;
    lawsEncoded: number;
    laws: number;
    questions: number;
  };
  map: {
    width: number;
    height: number;
    cw: number;
    ch: number;
    callout: { x: number; y: number; step: number };
  };
  places: CommonsPlace[];
}

/** One encoding in the search index. */
export interface IndexEntry {
  /** The law's folder under subjects/. */
  l: string;
  /** The encoding's folder under encodings/. */
  e: string;
  t: string;
  c?: string;
  p: string;
  s?: string;
  v?: string;
  st: string;
  sc?: string;
  /** How many questions it answers, and the first few. */
  n: number;
  q: string[];
}

export interface IndexFile {
  commit: string;
  places: Record<string, string>;
  subs: Record<string, string>;
  encodings: IndexEntry[];
}

/** Each encoding's question words, in the index's order. */
export interface WordsFile {
  commit: string;
  words: string[];
}

export interface LawEncoding {
  /** Its name: the folder under encodings/, or its encoding.json id. */
  row: string;
  /** The folder under encodings/, when it has one of its own. */
  folder: string | null;
  dir: string;
  version: string | null;
  status: string;
  seat: string | null;
  scope: [string, string][];
  edition: string | null;
  madeBy: string | null;
  license: string | null;
  modules: number;
  tests: number;
  assertions: number;
  questions: string[];
  notes: string | null;
  open: string | null;
}

export interface LawFile {
  commit: string;
  id: string;
  dir: string;
  title: string;
  citation: string | null;
  place: string;
  sub: string | null;
  source: { provider: string | null; url: string | null; retrieved: string | null };
  files: number;
  bytes: number | null;
  sourceLicense: string | null;
  encodings: LawEncoding[];
}
