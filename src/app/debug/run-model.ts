// What the /debug page shows for a session, built from its event log.
//
// The same reducer serves a live session and one reopened later: a
// reopened session replays its log from the start.

import { reviewInstructions } from "./review-instructions";
import type { SessionEvent, SessionState } from "./sessions-client";

/** A version of the reviewed document: a file Legalese AI's review tool
 *  wrote in the session, by its path there. */
export interface DocVersion {
  turnId: string;
  /** In the session's files, e.g. `data/Lease-reviewed.docx`. */
  path: string;
  /** 1 for the first file the review tool wrote, and so on. */
  version: number;
  changes: number;
  comments: number;
  /** Replies to comments already in the file. */
  replies: number;
}

export interface TrailEntry {
  key: string;
  turnId: string;
  ts: number;
  text: string;
  /** Files with the message: the draft, or the reader's edited copy. */
  attachments: Array<{ name: string; size?: number }>;
  /** Sent from this page and not yet echoed by the session. */
  pending?: boolean;
}

export interface TurnEnd {
  turnId: string;
  /** The last version this turn wrote, or the latest one before it. */
  version?: DocVersion;
  error?: string;
  /** The turn stopped at a daily AI limit: the plan's credits, or the
   *  organization's own spend limit. */
  limit?: Limit;
  aborted?: boolean;
}

export type Limit = "credits" | "spend";

// The AI service's daily limits (HTTP 429, by their error codes). Both
// reset at midnight UTC.
const LIMITS: Record<string, Limit> = {
  daily_token_limit_exceeded: "credits",
  daily_ai_spend_limit_exceeded: "spend",
};

const LIMIT_TEXT: Record<Limit, string> = {
  credits:
    "You've used up today's AI credits. Upgrade to keep going now, or continue after midnight UTC, when they renew.",
  spend:
    "Your organization has reached its daily AI spend limit. An admin can raise it in the console; it resets at midnight UTC.",
};

export interface RunModel {
  entries: TrailEntry[];
  /** Ends of finished turns, in order. */
  ends: TurnEnd[];
  /** The turn the session is working on. */
  activeTurnId: string | null;
  /** The latest statement of Legalese AI and a counter that changes when a
   *  new one starts (the page fades between them). */
  statement: string;
  statementSeq: number;
  inText: boolean;
  latest: DocVersion | null;
  /** The last version the review tool wrote at each path. Legalese AI may
   *  delete a reviewed copy, so a later version can reuse its path. */
  written: Record<string, number>;
  question: { callId: string; question: string } | null;
  /** The session can't continue without a new sign-in. */
  authRequired: boolean;
  /** The session has a commit, so it can be cloned. */
  committed: boolean;
  state: SessionState | null;
}

export const EMPTY_RUN: RunModel = {
  entries: [],
  ends: [],
  activeTurnId: null,
  statement: "",
  statementSeq: 0,
  inText: false,
  latest: null,
  written: {},
  question: null,
  authRequired: false,
  committed: false,
  state: null,
};

// ── The reader's edits ──────────────────────────────────────────────
//
// When the reader has edited the document, their next message carries the
// edited file, uploaded to the session, and starts with a line naming it:
//   [Edited document: data/Lease-edited.docx]
// The trail shows the file as an attachment instead.

const EDITED_LINE = /^\[Edited document: ([^\]\n]{1,1024}\.docx)\]$/;

export function followUp(text: string, edited?: string): string {
  return edited ? `[Edited document: ${edited}]\n${text}` : text;
}

// ── The first message ───────────────────────────────────────────────
//
// The first message carries the review instructions ahead of the
// reader's words, between these tags. The trail shows only the words;
// Legalese AI in VS Code shows the label in their place.

const INSTRUCTIONS_OPEN = '<review-instructions label="Legalese Debug (beta)">';
const INSTRUCTIONS_CLOSE = "</review-instructions>";
// Sessions started before the label have the bare tag.
const INSTRUCTIONS_OPENED = /^<review-instructions(?:\s[^>]*)?>\n/;

export function firstMessage(text: string, opts: Parameters<typeof reviewInstructions>[0]): string {
  return `${INSTRUCTIONS_OPEN}\n${reviewInstructions(opts)}\n${INSTRUCTIONS_CLOSE}\n\n${text}`;
}

function withoutInstructions(text: string): string {
  if (!INSTRUCTIONS_OPENED.test(text)) return text;
  const end = text.indexOf(`\n${INSTRUCTIONS_CLOSE}`);
  if (end < 0) return text;
  return text.slice(end + INSTRUCTIONS_CLOSE.length + 1).replace(/^\n+/, "");
}

/** A message's own words, without the review instructions, and the
 *  edited file it names. */
export function parseMessage(text: string): { text: string; edited?: string } {
  const lines = withoutInstructions(text).split("\n");
  const m = EDITED_LINE.exec(lines[0] ?? "");
  if (!m) return { text: lines.join("\n") };
  return { text: lines.slice(1).join("\n"), edited: m[1] };
}

// ── The statement ───────────────────────────────────────────────────

/** The last paragraph of a block of model text, as plain text. */
export function lastParagraph(text: string): string {
  const paras = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const last = paras[paras.length - 1] ?? "";
  return last
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s*\n\s*/g, " ");
}

// ── The reducer ─────────────────────────────────────────────────────

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

/** The last part of a path. */
export function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

// The review tool's result starts with what it wrote, e.g.
//   Wrote data/Lease-reviewed.docx: 3 tracked changes and 2 comments by
//   Legalese AI, and 1 reply to comments in the file. data/Lease.docx is
//   unchanged.
const WROTE_RE =
  /^Wrote ([^\n]{1,1024}?\.docx): (\d+) tracked changes? and (\d+) comments? by Legalese AI(?:, and (\d+) repl(?:y|ies) to comments in the file)?\./;

/** A path inside the session's files: relative, with no `.` or `..`. */
function isSessionPath(p: string): boolean {
  return p.split("/").every((x) => x !== "" && x !== "." && x !== "..");
}

/** The version a finished review call wrote, if this event is one. */
function reviewVersion(m: RunModel, ev: SessionEvent): DocVersion | null {
  if (ev.name !== "docx__review" || ev.status !== "done" || !m.activeTurnId) return null;
  const w = WROTE_RE.exec(str(ev.result) ?? "");
  if (!w || !isSessionPath(w[1])) return null;
  return {
    turnId: m.activeTurnId,
    path: w[1],
    version: (m.latest?.version ?? 0) + 1,
    changes: Number(w[2]),
    comments: Number(w[3]),
    replies: Number(w[4] ?? 0),
  };
}

function endTurn(m: RunModel, turnId: string, patch: Partial<TurnEnd>): RunModel {
  if (m.ends.some((e) => e.turnId === turnId)) return m;
  // A turn that wrote nothing offers the latest version again.
  const own = m.latest && m.latest.turnId === turnId ? m.latest : null;
  const version = own ?? m.latest ?? undefined;
  return {
    ...m,
    ends: [...m.ends, { turnId, version, ...patch }],
    activeTurnId: m.activeTurnId === turnId ? null : m.activeTurnId,
    inText: false,
    question: null,
  };
}

export function applyEvent(m: RunModel, ev: SessionEvent): RunModel {
  switch (ev.type) {
    case "user-message": {
      const turnId = str(ev.turnId) ?? "";
      const raw = str(ev.text) ?? "";
      const { text, edited } = parseMessage(raw);
      const attachments = Array.isArray(ev.attachments)
        ? ev.attachments
            .filter((a): a is Record<string, unknown> => !!a && typeof a === "object")
            .map((a) => ({ name: str(a.name) ?? "", size: num(a.size) }))
            .filter((a) => a.name)
        : [];
      if (edited) attachments.push({ name: baseName(edited), size: undefined });
      // The session's echo of a message sent from this page replaces it.
      const pending = m.entries.findIndex(
        (e) => e.pending && e.turnId === turnId && e.text === text,
      );
      const entry: TrailEntry = {
        key: `e${ev.seq}`,
        turnId,
        ts: ev.ts,
        text,
        attachments,
      };
      const entries =
        pending >= 0
          ? m.entries.map((e, i) => (i === pending ? entry : e))
          : [...m.entries, entry];
      return { ...m, entries, activeTurnId: turnId || m.activeTurnId };
    }
    case "started": {
      const turnId = str(ev.turnId);
      return turnId ? { ...m, activeTurnId: turnId } : m;
    }
    case "text-delta": {
      const text = str(ev.text) ?? "";
      if (!text) return m;
      if (!m.inText) {
        return {
          ...m,
          inText: true,
          statement: text,
          statementSeq: m.statementSeq + 1,
        };
      }
      return { ...m, statement: m.statement + text };
    }
    case "tool-call": {
      const v = reviewVersion(m, ev);
      const next = m.inText ? { ...m, inText: false } : m;
      return v
        ? { ...next, latest: v, written: { ...next.written, [v.path]: v.version } }
        : next;
    }
    case "tool-activity":
    case "thinking-delta":
      return m.inText ? { ...m, inText: false } : m;
    case "done": {
      const turnId = m.activeTurnId;
      if (!turnId) return { ...m, inText: false };
      const aborted = str(ev.finishReason) === "aborted";
      return endTurn(m, turnId, aborted ? { aborted } : {});
    }
    case "error": {
      const turnId = m.activeTurnId;
      if (!turnId) return { ...m, inText: false };
      const limit = LIMITS[str(ev.code) ?? ""];
      if (limit) return endTurn(m, turnId, { error: LIMIT_TEXT[limit], limit });
      return endTurn(m, turnId, { error: str(ev.message) ?? "Something went wrong." });
    }
    case "ask-user": {
      const callId = str(ev.callId);
      const question = str(ev.question);
      return callId && question ? { ...m, question: { callId, question } } : m;
    }
    case "auth-required":
      // An MCP server's sign-in is for Legalese AI for VS Code to answer.
      return ev.reason === "mcp" ? m : { ...m, authRequired: true };
    case "git-committed":
      return m.committed ? m : { ...m, committed: true };
    case "session-state": {
      const state = str(ev.state) as SessionState | undefined;
      if (!state) return m;
      const next = { ...m, state };
      // A session that stopped mid-turn: close the turn so the page can
      // take a new message.
      if ((state === "sleeping" || state === "parked") && m.activeTurnId) {
        return endTurn(next, m.activeTurnId, {
          error:
            state === "parked"
              ? "The session stopped before it finished. Send a message to continue."
              : undefined,
        });
      }
      return next;
    }
    default:
      return m;
  }
}

/** Add a message sent from this page, until the session echoes it. */
export function addPending(
  m: RunModel,
  turnId: string,
  text: string,
  attachments: Array<{ name: string; size?: number }> = [],
): RunModel {
  return {
    ...m,
    entries: [
      ...m.entries,
      {
        key: `p${turnId}${m.entries.length}`,
        turnId,
        ts: Date.now(),
        text,
        attachments,
        pending: true,
      },
    ],
    activeTurnId: m.activeTurnId ?? turnId,
  };
}

/** The later version that took this version's path, if one did: the
 *  session no longer has this version's file. */
export function replacedBy(m: RunModel, v: DocVersion): number | null {
  const n = m.written[v.path];
  return n !== undefined && n > v.version ? n : null;
}

/** The sentence under a finished turn. */
export function doneText(end: TurnEnd): string {
  if (end.error) return end.error;
  if (end.aborted) return "Stopped. The document keeps the findings made so far.";
  const v = end.version;
  if (!v) return "Done. Nothing in the document needed a change or a comment.";
  if (v.turnId !== end.turnId) {
    return "Done. The document didn't change in this turn.";
  }
  const plural = (n: number, one: string, many: string) =>
    `${n} ${n === 1 ? one : many}`;
  const replies =
    v.replies > 0 ? `, and ${plural(v.replies, "reply", "replies")} to comments` : "";
  return `Done. ${plural(v.changes, "suggested change", "suggested changes")} and ${plural(v.comments, "comment", "comments")}${replies}, all in the document.`;
}
