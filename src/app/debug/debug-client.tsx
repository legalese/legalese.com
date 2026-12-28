"use client";

import "./debug.css";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useConsole } from "../console/console-context";
import { OrgSetup } from "../console/org-setup";
import { SectionSpinner } from "../console/section-spinner";
import { startLogin } from "@/lib/auth-login";
import { EXTENSION_URL, cloneLink } from "@/lib/vscode-clone";
import { HowItWorks } from "./how-it-works";
import { DocView, type DocHandle } from "./doc-view";
import { saveForm, takeForm } from "./draft-store";
import {
  CLOUD_SESSIONS_PERMISSION,
  DOCX_TYPE,
  MAX_DRAFT_BYTES,
  SESSIONS_API_URL,
  SessionsClient,
  SessionsError,
  describeError,
  newTurnId,
  type SessionState,
  type SessionSummary,
} from "./sessions-client";
import {
  EMPTY_RUN,
  addPending,
  applyEvent,
  baseName,
  doneText,
  firstMessage,
  followUp,
  lastParagraph,
  replacedBy,
  type DocVersion,
  type Limit,
  type RunModel,
  type TrailEntry,
  type TurnEnd,
} from "./run-model";
import { COMMONS_MCP } from "./review-instructions";
import { MAX_SEED_NAME_BYTES, seedOf } from "./seed";

const KIND = "debug";

/** Opens VS Code, which hands the link to the extension (and offers to
 *  install the extension first when it isn't installed): clone the
 *  session's files. */
function sessionCloneLink(sid: string): string {
  return cloneLink(`${SESSIONS_API_URL}/git/${sid}.git`);
}
const SID_RE = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

function saveBytes(bytes: ArrayBuffer, name: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: DOCX_TYPE }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const client = new SessionsClient();

const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});
const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

function errorText(err: unknown): string {
  if (err instanceof SessionsError) return err.message;
  return "Something went wrong. Try again.";
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isDocx(file: File): boolean {
  return /\.docx$/i.test(file.name);
}

/** What Legalese AI reads as an attachment, by extension, with the media
 *  type each is uploaded as. */
const CONTEXT_TYPES: Record<string, string> = {
  ".docx": DOCX_TYPE,
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".csv": "text/csv",
  ".json": "application/json",
  ".xml": "application/xml",
  ".html": "text/html",
  ".htm": "text/html",
  ".l4": "text/plain",
  ".yaml": "application/yaml",
  ".yml": "application/yaml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};
const CONTEXT_ACCEPT = Object.keys(CONTEXT_TYPES).join(",");

/** At most this many files go with a review, the draft included. */
const MAX_FILES = 10;

function extensionOf(name: string): string {
  return /\.[^.]+$/.exec(name)?.[0].toLowerCase() ?? "";
}

/** A file's name in the session, as its attachment and, for a Word file,
 *  as its file in `data/`: safe for the Sessions API, short enough for a
 *  plain tar header, and none of the names in `taken`. */
function sessionName(file: File, taken: string[]): string {
  const ext = extensionOf(file.name);
  let stem = file.name
    .slice(0, file.name.length - ext.length)
    .replace(/[/\\\u0000-\u001f\u007f]/g, "_")
    .replace(/^[.\s]+/, "")
    .trim();
  if (!stem) stem = isDocx(file) ? "Draft" : "Attachment";
  const used = new Set(taken.map((n) => n.toLowerCase()));
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? "" : ` (${i})`;
    let s = stem;
    while (bytes(`${s}${suffix}${ext}`) > MAX_SEED_NAME_BYTES) s = Array.from(s).slice(0, -1).join("");
    const name = `${s}${suffix}${ext}`;
    if (!used.has(name.toLowerCase())) return name;
  }
}

/** The names of a review's files in the session: the draft's first. */
function sessionNames(draft: File, extras: File[]): string[] {
  const names: string[] = [];
  for (const f of [draft, ...extras]) names.push(sessionName(f, names));
  return names;
}

function titleFor(file: File): string {
  return file.name.replace(/\.docx$/i, "").slice(0, 200) || "Draft";
}

// ── Icons ───────────────────────────────────────────────────────────

function DocIcon({ size = 11 }: { size?: number }) {
  return (
    <svg width={size} height={(size * 16) / 14} viewBox="0 0 14 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M2 1.5h6.5L12.5 5.5V14a.5.5 0 0 1-.5.5H2a.5.5 0 0 1-.5-.5V2a.5.5 0 0 1 .5-.5Z" />
      <path d="M8.5 1.5V5.5h4" />
    </svg>
  );
}

function CloneIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="4.5" cy="3.5" r="1.6" />
      <circle cx="4.5" cy="12.5" r="1.6" />
      <circle cx="11.5" cy="5.5" r="1.6" />
      <path d="M4.5 5.1v5.8M11.5 7.1c0 2.6-2.2 3.4-5.6 4.4" />
    </svg>
  );
}

/** The turn's version, and the outline button that offers to clone the
 *  session in VS Code. The version downloads only while the pane shows it
 *  untouched; otherwise the button brings it back into the pane. */
function TurnActions({
  sid,
  version,
  shown,
  canClone,
  onDownload,
  onShow,
}: {
  sid: string | null;
  version?: DocVersion;
  shown: boolean;
  canClone: boolean;
  onDownload: (v: DocVersion) => void;
  onShow: (v: DocVersion) => void;
}) {
  const clone = canClone && !!sid;
  if (!version && !clone) return null;
  return (
    <div className="dlwrap">
      <div className="dlrow">
        {version &&
          (shown ? (
            <button type="button" className="btn" onClick={() => onDownload(version)}>
              <DownloadIcon />
              Download .docx
            </button>
          ) : (
            <button type="button" className="ghost" onClick={() => onShow(version)}>
              <EyeIcon />
              Show this version
            </button>
          ))}
        {clone && sid && <ClonePopover sid={sid} />}
      </div>
    </div>
  );
}

/** Under a turn that stopped at a daily AI limit: where to lift it. */
function LimitAction({ limit }: { limit?: Limit }) {
  if (!limit) return null;
  return (
    <div className="dlwrap">
      {limit === "credits" ? (
        <Link className="btn" href="/console/billing/upgrade/metered">
          Upgrade your plan
        </Link>
      ) : (
        <Link className="btn" href="/console/organization">
          Open the console
        </Link>
      )}
    </div>
  );
}

function ClonePopover({ sid }: { sid: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    popRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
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
    <div className="clonewrap" ref={rootRef}>
      <button
        type="button"
        className={`iconbtn${open ? " on" : ""}`}
        title="Clone in VS Code"
        aria-label="Clone this session in VS Code"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
      >
        <CloneIcon />
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label="Clone in VS Code" ref={popRef}>
          <div className="poptitle">Clone in VS Code</div>
          <p>
            Clone the repository of artifacts created in this process with the
            encoded rules in L4.
          </p>
          <a className="btn" href={sessionCloneLink(sid)} onClick={() => setOpen(false)}>
            <CloneIcon />
            Clone in VS Code
          </a>
          <p className="popfoot">
            Don&apos;t have them yet? Download{" "}
            <a href="https://code.visualstudio.com/" target="_blank" rel="noopener noreferrer">
              VS Code
            </a>{" "}
            and the{" "}
            <a href={EXTENSION_URL} target="_blank" rel="noopener noreferrer">
              L4 VS Code extension
            </a>
            .
          </p>
        </div>
      )}
    </div>
  );
}

function EyeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1.2 7S3.4 2.8 7 2.8 12.8 7 12.8 7 10.6 11.2 7 11.2 1.2 7 1.2 7Z" />
      <circle cx="7" cy="7" r="1.8" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
    </svg>
  );
}

/** Time since the turn started, counting up each second, so a long step
 *  doesn't look like a page that stopped. Without a start, it counts from
 *  when it first shows. */
function Elapsed({ since }: { since?: number }) {
  const [shownAt] = useState(() => Date.now());
  const [now, setNow] = useState(shownAt);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const total = Math.max(0, Math.floor((now - (since ?? shownAt)) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  const text = h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
  return (
    <div className="elapsed" role="timer">
      {text}
    </div>
  );
}

/** The § outline at rest, where the spinner was. */
function RestMark() {
  return (
    <svg width="64" height="64" viewBox="0 0 72 72" overflow="visible" style={{ display: "block" }} aria-hidden="true">
      <text
        x="50%"
        y="58%"
        textAnchor="middle"
        dominantBaseline="middle"
        transform="rotate(90, 36, 36)"
        style={{
          fontFamily: "'Merriweather', Georgia, serif",
          fontWeight: 900,
          fontSize: "3rem",
          fill: "none",
          stroke: "#9ca3af",
          strokeWidth: 0.9,
          strokeLinejoin: "round",
        }}
      >
        §
      </text>
    </svg>
  );
}

// ── The page ────────────────────────────────────────────────────────

interface Form {
  file: File | null;
  /** Files attached with the draft as context. */
  extras: File[];
  prompt: string;
  commons: boolean;
}

const EMPTY_FORM: Form = { file: null, extras: [], prompt: "", commons: false };

/** A run that this page is starting: the form as it was submitted. */
interface Launch {
  file: File;
  extras: File[];
  prompt: string;
  commons: boolean;
  turnId: string;
}

function sessionFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const s = new URL(window.location.href).searchParams.get("session");
  return s && SID_RE.test(s) ? s : null;
}

export function DebugClient({ discordUrl }: { discordUrl?: string | null }) {
  const { session, loading } = useConsole();
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [sid, setSid] = useState<string | null>(null);
  const [launch, setLaunch] = useState<Launch | null>(null);
  const [autorun, setAutorun] = useState(false);

  const signedIn = !!session;
  const needsOrg = !!session && !session.organizationId;
  const allowed =
    !session || session.permissions.includes(CLOUD_SESSIONS_PERMISSION);

  // Open the session named in the address, and follow back/forward.
  useEffect(() => {
    setSid(sessionFromUrl());
    const onPop = () => {
      setLaunch(null);
      setSid(sessionFromUrl());
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // A form kept across the sign-in redirect comes back, and runs.
  useEffect(() => {
    if (loading || !session || needsOrg) return;
    let cancelled = false;
    void takeForm().then((stored) => {
      if (cancelled || !stored) return;
      setForm({
        file: stored.file,
        extras: (stored.extras ?? []).filter((x) => x instanceof Blob),
        prompt: stored.prompt,
        commons: stored.commons,
      });
      setAutorun(true);
    });
    return () => {
      cancelled = true;
    };
  }, [loading, session, needsOrg]);

  // Another account: forget the access token of the last one.
  const owner = session ? `${session.user.id}/${session.organizationId ?? ""}` : null;
  useEffect(() => {
    client.reset();
  }, [owner]);

  function openRun(id: string | null, run: Launch | null) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("session", id);
    else url.searchParams.delete("session");
    window.history.pushState({ debug: true }, "", url.pathname + url.search);
    setLaunch(run);
    setSid(id);
  }

  function submit(f: Form) {
    if (!f.file) return;
    if (!signedIn) {
      void saveForm({ file: f.file, extras: f.extras, prompt: f.prompt, commons: f.commons })
        .catch(() => {})
        .finally(() => void startLogin(window.location.href));
      return;
    }
    openRun(null, {
      file: f.file,
      extras: f.extras,
      prompt: f.prompt.trim(),
      commons: f.commons,
      turnId: newTurnId(),
    });
    // The next draft starts from an empty form.
    setForm(EMPTY_FORM);
  }

  useEffect(() => {
    if (!autorun || !form.file || !signedIn) return;
    setAutorun(false);
    submit(form);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autorun, form, signedIn]);

  // The run started: its session id goes in the address, without a new
  // history entry (the run view is already one).
  function onSessionCreated(id: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("session", id);
    window.history.replaceState({ debug: true }, "", url.pathname + url.search);
    setSid(id);
  }

  function back() {
    if (window.history.state?.debug) {
      window.history.back();
    } else {
      openRun(null, null);
    }
  }

  // The console's own loading spinner, as on its other pages.
  if (loading) {
    return (
      <div className="flex items-center justify-center py-24" role="status" aria-label="Loading">
        <svg
          className="animate-spin h-8 w-8 text-gray-400"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      </div>
    );
  }

  if (needsOrg) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-6 text-center px-4">
        <h1 className="text-2xl font-bold font-merriweather">
          Create an organization to debug a draft
        </h1>
        <p className="text-gray-600 max-w-md">
          Legalese AI sessions run under your organization on Legalese Cloud.
          Create one now, or ask your administrator for an invite if your team
          already has one.
        </p>
        <OrgSetup returnTo="/debug" />
      </div>
    );
  }

  if (sid || launch) {
    return (
      <RunView
        key={launch ? launch.turnId : sid ?? ""}
        sid={sid}
        launch={launch}
        author={readerName(session?.user)}
        onSessionCreated={onSessionCreated}
        onBack={back}
        onLaunchFailed={() => {
          // The draft comes back, to try again.
          if (launch) {
            const { file, extras, prompt, commons } = launch;
            setForm({ file, extras, prompt, commons });
          }
          setLaunch(null);
          setSid(null);
          const url = new URL(window.location.href);
          url.searchParams.delete("session");
          window.history.replaceState({}, "", url.pathname + url.search);
        }}
      />
    );
  }

  return (
    <StartView
      form={form}
      setForm={setForm}
      signedIn={signedIn}
      allowed={allowed}
      discordUrl={discordUrl}
      owner={owner}
      onSubmit={() => submit(form)}
      onOpen={(id) => openRun(id, null)}
    />
  );
}

// ── Start view ──────────────────────────────────────────────────────

function StartView({
  form,
  setForm,
  signedIn,
  allowed,
  discordUrl,
  owner,
  onSubmit,
  onOpen,
}: {
  form: Form;
  setForm: (f: Form | ((f: Form) => Form)) => void;
  signedIn: boolean;
  allowed: boolean;
  discordUrl?: string | null;
  owner: string | null;
  onSubmit: () => void;
  onOpen: (sid: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const extrasRef = useRef<HTMLInputElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [over, setOver] = useState(false);
  const [boxOver, setBoxOver] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [settled, setSettled] = useState(!!form.file);

  /** The draft, from a pick or a drop: its first Word file. Any other
   *  files dropped with it go with it as context. */
  function pickDraft(list: FileList | File[] | null | undefined) {
    const files = Array.from(list ?? []);
    if (files.length === 0) return;
    const file = files.find(isDocx);
    if (!file) {
      setFileError("The draft must be a Word document (.docx).");
      return;
    }
    if (file.size > MAX_DRAFT_BYTES) {
      setFileError("The draft is too large. Drafts can be up to 10 MB.");
      return;
    }
    setFileError(null);
    setForm((f) => ({ ...f, file }));
    addExtras(files.filter((x) => x !== file));
    window.setTimeout(() => promptRef.current?.focus({ preventScroll: true }), 300);
  }

  /** Files to go with the draft as context, as far as they can. */
  function addExtras(list: FileList | File[] | null | undefined) {
    const files = Array.from(list ?? []);
    if (files.length === 0) return;
    const have = [form.file, ...form.extras].filter((x): x is File => !!x);
    const same = (a: File, b: File) =>
      a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
    const added: File[] = [];
    const problems: string[] = [];
    for (const x of files) {
      if ([...have, ...added].some((h) => same(h, x))) continue;
      if (!CONTEXT_TYPES[extensionOf(x.name)]) {
        problems.push(`${x.name} isn't a kind of file Legalese AI reads.`);
      } else if (x.size > MAX_DRAFT_BYTES) {
        problems.push(`${x.name} is too large. Files can be up to 10 MB.`);
      } else if (1 + form.extras.length + added.length >= MAX_FILES) {
        problems.push(`Up to ${MAX_FILES} files in all.`);
        break;
      } else {
        added.push(x);
      }
    }
    setFileError(problems.length > 0 ? problems.join(" ") : null);
    if (added.length > 0) setForm((f) => ({ ...f, extras: [...f.extras, ...added] }));
  }

  useEffect(() => {
    if (!form.file) {
      setSettled(false);
      return;
    }
    const t = window.setTimeout(() => setSettled(true), 460);
    return () => window.clearTimeout(t);
  }, [form.file]);

  const canSubmit = !!form.file && allowed;

  return (
    <div className="dbg">
      <div className="start-in">
        <div className="hero">
          <h1>
            Debug a draft <span className="beta">(beta)</span>
          </h1>
          <p>
            Legalese AI finds the gaps and inconsistencies in your legal draft
            using L4 and its powerful tools to work with and solve rules
            problems.
          </p>
        </div>

        <div className="card">
          <HowItWorks />
          <div className={`reveal${form.file ? "" : " open"}`} inert={!!form.file}>
            <div className="reveal-in">
              <div
                className={`drop${over ? " over" : ""}`}
                role="button"
                tabIndex={0}
                aria-label="Upload a legal draft (.docx)"
                onClick={() => inputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    inputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(true);
                }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(false);
                  pickDraft(e.dataTransfer.files);
                }}
              >
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 15V4" />
                  <path d="M7.5 8.5 12 4l4.5 4.5" />
                  <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
                </svg>
                <span className="dt">Upload a legal draft</span>
              </div>
            </div>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept={`.docx,${DOCX_TYPE}`}
            hidden
            onChange={(e) => {
              pickDraft(e.target.files);
              e.target.value = "";
            }}
          />
          <input
            ref={extrasRef}
            type="file"
            accept={CONTEXT_ACCEPT}
            multiple
            hidden
            onChange={(e) => {
              addExtras(e.target.files);
              e.target.value = "";
            }}
          />
          {fileError && <p className="droperr">{fileError}</p>}

          <div className={`reveal${form.file ? " open" : ""}${settled ? " settled" : ""}`}>
            <div className="reveal-in">
              <div style={{ paddingTop: 14 }}>
                <div
                  className={`pbox${boxOver ? " over" : ""}`}
                  onDragOver={(e) => {
                    if (!e.dataTransfer.types.includes("Files")) return;
                    e.preventDefault();
                    setBoxOver(true);
                  }}
                  onDragLeave={() => setBoxOver(false)}
                  onDrop={(e) => {
                    if (e.dataTransfer.files.length === 0) return;
                    e.preventDefault();
                    setBoxOver(false);
                    addExtras(e.dataTransfer.files);
                  }}
                >
                  <div className="pills">
                    {form.file && (
                      <span className="pill" title="The draft Legalese AI reviews">
                        <DocIcon />
                        <span className="pname">
                          {form.file.name} · {formatSize(form.file.size)}
                        </span>
                        <button
                          type="button"
                          aria-label="Remove the draft"
                          onClick={() => setForm((f) => ({ ...f, file: null }))}
                        >
                          ✕
                        </button>
                      </span>
                    )}
                    {form.extras.map((x, i) => (
                      <span
                        className="pill"
                        key={`${x.name}:${x.size}:${x.lastModified}`}
                        title="Context for the review"
                      >
                        <DocIcon />
                        <span className="pname">
                          {x.name} · {formatSize(x.size)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${x.name}`}
                          onClick={() =>
                            setForm((f) => ({ ...f, extras: f.extras.filter((_, j) => j !== i) }))
                          }
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                    {1 + form.extras.length < MAX_FILES && (
                      <button
                        type="button"
                        className="pill add"
                        onClick={() => extrasRef.current?.click()}
                      >
                        + Add attachment
                      </button>
                    )}
                  </div>
                  <textarea
                    ref={promptRef}
                    className="prompt"
                    value={form.prompt}
                    maxLength={20_000}
                    onChange={(e) => setForm((f) => ({ ...f, prompt: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canSubmit) {
                        e.preventDefault();
                        onSubmit();
                      }
                    }}
                    placeholder="What should we look for? Your side of the deal, the scope, the context, and what the document is for…"
                  />
                </div>
                <div className="formfoot">
                  <div className="opts">
                    <div className="opt">
                      <label>
                        <input
                          type="checkbox"
                          checked={form.commons}
                          onChange={(e) => setForm((f) => ({ ...f, commons: e.target.checked }))}
                        />
                        Check against law already encoded in Legalese Commons
                      </label>
                      <span className="info" tabIndex={0} aria-label="About this option">
                        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
                          <circle cx="8" cy="8" r="6.5" />
                          <path d="M8 7.2v4" strokeLinecap="round" />
                          <circle cx="8" cy="4.9" r=".7" fill="currentColor" stroke="none" />
                        </svg>
                        <span className="tip" role="tooltip">
                          Finds the Acts and regulations your draft relies on,
                          where Commons has them, and checks the draft against
                          them.
                        </span>
                      </span>
                    </div>
                  </div>
                  <button type="button" className="btn" disabled={!canSubmit} onClick={onSubmit}>
                    {signedIn ? "Debug draft" : "Sign in and debug"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {!allowed && (
          <p className="notice">
            Your account can&apos;t run Legalese AI sessions yet. Ask us on
            Discord to turn them on for your organization.
          </p>
        )}

        {discordUrl && (
          <p className="feedback">
            Feedback?{" "}
            <a href={discordUrl} target="_blank" rel="noopener noreferrer">
              Join our Discord
            </a>
          </p>
        )}

        {signedIn && allowed && <History owner={owner} onOpen={onOpen} />}
      </div>
    </div>
  );
}

function stateLabel(state: SessionState): ReactNode {
  switch (state) {
    case "starting":
    case "running":
    case "busy":
    case "waiting":
      return (
        <span className="st-run">
          <i />
          Working
        </span>
      );
    case "parked":
      return <span className="st-stop">Stopped</span>;
    default:
      return "Finished";
  }
}

function History({ owner, onOpen }: { owner: string | null; onOpen: (sid: string) => void }) {
  const [items, setItems] = useState<SessionSummary[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    client
      .listSessions()
      .then((res) => {
        if (cancelled) return;
        setItems(
          res.sessions
            .filter((s) => s.kind === KIND)
            .sort((a, b) => b.lastActivity - a.lastActivity)
            .slice(0, 30),
        );
      })
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
    };
  }, [owner]);

  async function remove(item: SessionSummary) {
    if (!window.confirm(`Delete “${item.title}”? Its reviewed document is deleted too.`)) return;
    setItems((list) => list?.filter((s) => s.sessionId !== item.sessionId) ?? null);
    try {
      await client.deleteSession(item.sessionId);
    } catch {
      setItems((list) => (list ? [item, ...list] : [item]));
    }
  }

  if (!items || items.length === 0) return null;
  return (
    <div className="hist">
      <h2>Previous sessions</h2>
      <ul>
        {items.map((s) => (
          <li key={s.sessionId}>
            <button type="button" className="hopen" onClick={() => onOpen(s.sessionId)}>
              <div className="htitle">{s.title}</div>
              <div className="hmeta">
                {dateFormat.format(new Date(s.created))} · {stateLabel(s.state)}
              </div>
            </button>
            <button
              type="button"
              className="hdel"
              aria-label={`Delete ${s.title}`}
              title="Delete"
              onClick={() => void remove(s)}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── Run view ────────────────────────────────────────────────────────

const ACTIVE: SessionState[] = ["starting", "running", "busy", "waiting"];

/** The reader's name, as Word shows it on their changes and replies. */
function readerName(
  user: { email: string; firstName: string | null; lastName: string | null } | undefined,
): string {
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim();
  return name || user?.email.split("@")[0] || "Reader";
}

function RunView({
  sid,
  launch,
  author,
  onSessionCreated,
  onBack,
  onLaunchFailed,
}: {
  sid: string | null;
  launch: Launch | null;
  author: string;
  onSessionCreated: (sid: string) => void;
  onBack: () => void;
  onLaunchFailed: () => void;
}) {
  const [model, setModel] = useState<RunModel>(() =>
    launch
      ? addPending(
          EMPTY_RUN,
          launch.turnId,
          launch.prompt,
          sessionNames(launch.file, launch.extras).map((name, i) => ({
            name,
            size: [launch.file, ...launch.extras][i]!.size,
          })),
        )
      : EMPTY_RUN,
  );
  const [launchStatus, setLaunchStatus] = useState<string | null>(
    launch ? (launch.extras.length > 0 ? "Uploading your files…" : "Uploading your draft…") : null,
  );
  const [fatal, setFatal] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [state, setState] = useState<SessionState | null>(launch ? "starting" : null);
  const [info, setInfo] = useState<{ title: string; commons: boolean }>(
    launch ? { title: titleFor(launch.file), commons: launch.commons } : { title: "", commons: false },
  );
  /** Set when the task couldn't start; the page offers to try again. */
  const [startError, setStartError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  // The document pane
  const [doc, setDoc] = useState<{ version: number; bytes: ArrayBuffer } | null>(null);
  const [docOpen, setDocOpen] = useState(false);
  const [docLoading, setDocLoading] = useState(false);
  /** Each version's file, by version number: a later version can reuse
   *  an earlier one's path. */
  const bytesCache = useRef(new Map<number, ArrayBuffer>());
  const replayed = useRef(false);
  /** A version the reader chose to look at; null follows the latest. */
  const [pinned, setPinned] = useState<DocVersion | null>(null);
  /** The pane differs from the version it shows: the reader edited it. */
  const [edited, setEdited] = useState(false);
  /** Edits Legalese AI hasn't had yet: they go with the next message. */
  const [unsent, setUnsent] = useState(false);
  /** Bumped to load the shown version again, without the reader's edits. */
  const [docKey, setDocKey] = useState(0);
  const docHandle = useRef<DocHandle | null>(null);

  const cursorRef = useRef("0");
  /** True while this page is starting the task: a sleeping state is
   *  expected then, and doesn't end the turn. */
  const holdRef = useRef(!!launch);
  const wakeRef = useRef<() => void>(() => {});
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // ── Launch: create, upload, init, queue the first message, start ──
  const launched = useRef(false);
  useEffect(() => {
    if (!launch || sid || launched.current) return;
    launched.current = true;
    (async () => {
      try {
        const files = [launch.file, ...launch.extras];
        const names = sessionNames(launch.file, launch.extras);
        const name = names[0]!;
        // Each file is an attachment of the first message, so Legalese AI
        // reads it at once. The draft, and any other Word file, is also in
        // the seed: a file in the session that the review tool can write
        // tracked changes into, or the Word tools can open.
        const seed = await seedOf(
          files.flatMap((file, i) => (isDocx(file) ? [{ name: names[i]!, file }] : [])),
        );
        const created = await client.createSession({
          title: titleFor(launch.file),
          kind: KIND,
          ...(launch.commons ? { options: { commons: true }, mcpServers: [COMMONS_MCP] } : {}),
          seedSize: seed.size,
          attachments: files.map((file, i) => ({
            name: names[i]!,
            size: file.size,
            contentType: CONTEXT_TYPES[extensionOf(file.name)] ?? "application/octet-stream",
          })),
        });
        const targets = names.map((n) => created.uploads.attachments.find((u) => u.name === n));
        if (targets.some((t) => !t)) throw new SessionsError(0, "bad_response");
        await Promise.all([
          client.upload(created.uploads.seed, seed),
          ...files.map((file, i) => client.upload(targets[i]!, file)),
        ]);
        await client.initSession(created.sessionId);
        await client.postCommand(created.sessionId, {
          type: "message",
          turnId: launch.turnId,
          text: firstMessage(launch.prompt || "Find the gaps and inconsistencies in this draft.", {
            commons: launch.commons,
            path: `data/${name}`,
            context: launch.extras.map((file, i) => ({
              name: names[i + 1]!,
              ...(isDocx(file) ? { path: `data/${names[i + 1]!}` } : {}),
            })),
          }),
          attachments: names,
        });
        setLaunchStatus("Starting Legalese AI…");
        onSessionCreated(created.sessionId);
        try {
          const res = await client.startSession(created.sessionId);
          setState(res.state);
        } catch (err) {
          setStartError(errorText(err));
        }
        setLaunchStatus(null);
        holdRef.current = false;
        wakeRef.current();
      } catch (err) {
        setLaunchStatus(null);
        holdRef.current = false;
        setFatal(errorText(err));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── The session's title and options ──
  useEffect(() => {
    if (!sid || launch) return;
    let cancelled = false;
    client
      .getSession(sid)
      .then((res) => {
        if (cancelled) return;
        setInfo((i) => ({
          ...i,
          title: res.session.title ?? i.title,
          commons: res.session.options?.commons === true,
        }));
        setState(res.state);
      })
      .catch((err) => !cancelled && setFatal(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [sid, launch]);

  // ── Polling ──
  useEffect(() => {
    if (!sid) return;
    let cancelled = false;
    let timer: number | undefined;
    let failures = 0;

    const tick = async () => {
      window.clearTimeout(timer);
      if (cancelled) return;
      let delay: number | null = 5000;
      try {
        const res = await client.events([{ sessionId: sid, cursor: cursorRef.current }]);
        if (cancelled) return;
        failures = 0;
        const s = res.sessions[0];
        if (!s || s.error) {
          setFatal(describeError(404, s?.error ?? "not_found"));
          return;
        }
        if (s.events && s.events.length > 0) {
          const events = s.events;
          setModel((m) => events.reduce(applyEvent, m));
        }
        if (s.cursor) cursorRef.current = s.cursor;
        if (s.state) setState(s.state);
        setNotice(null);
        // The task stopped with a turn open (it was stopped, or it failed):
        // close the turn, so the page takes a new message.
        const stopped = s.state === "sleeping" || s.state === "parked";
        if (stopped && !s.more && !holdRef.current) {
          const st = s.state as SessionState;
          setModel((m) =>
            m.activeTurnId
              ? applyEvent(m, { seq: 0, ts: Date.now(), type: "session-state", state: st })
              : m,
          );
        }
        if (s.more) delay = 0;
        else if (holdRef.current) delay = 1000;
        else if (s.state === "busy" || s.state === "starting") delay = 1000;
        else if (s.state && ACTIVE.includes(s.state)) delay = 2500;
        else delay = null;
      } catch (err) {
        if (cancelled) return;
        failures++;
        if (failures >= 3) setNotice(errorText(err));
        delay = Math.min(30_000, 2000 * 2 ** failures);
      }
      if (cancelled || delay === null) {
        replayed.current = true;
        return;
      }
      if (delay > 0) replayed.current = true;
      if (document.hidden) delay = Math.max(delay, 5000);
      timer = window.setTimeout(() => void tick(), delay);
    };
    wakeRef.current = () => void tick();
    void tick();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      wakeRef.current = () => {};
    };
  }, [sid]);

  // ── The shown version of the document ──
  const latestN = model.latest?.version ?? null;
  const shownVersion = pinned ?? model.latest;
  const shownN = shownVersion?.version ?? null;

  // New work from Legalese AI shows as it lands, unless the reader has
  // edits it hasn't had yet: then the pane keeps the version they edit
  // (onEdit pinned it), and the turn's button offers the new one.
  const lastLatest = useRef(latestN);
  useEffect(() => {
    if (lastLatest.current === latestN) return;
    lastLatest.current = latestN;
    if (pinned && !unsent) setPinned(null);
  }, [latestN, pinned, unsent]);

  // A newly loaded document has no edits.
  useEffect(() => {
    setEdited(false);
    setUnsent(false);
  }, [doc, docKey]);

  const onDocHandle = useCallback((h: DocHandle | null) => {
    docHandle.current = h;
  }, []);

  const shownVersionRef = useRef(shownVersion);
  shownVersionRef.current = shownVersion;
  const onDocEdit = useCallback(() => {
    setEdited(true);
    setUnsent(true);
    setPinned((p) => p ?? shownVersionRef.current);
  }, []);

  const modelRef = useRef(model);
  modelRef.current = model;
  const shownRef = useRef(shownVersion);
  shownRef.current = shownVersion;
  useEffect(() => {
    const v = shownRef.current;
    if (!sid || !v) return;
    let cancelled = false;
    setDocOpen(true);
    const cached = bytesCache.current.get(v.version);
    if (cached) {
      setDoc({ version: v.version, bytes: cached });
      return;
    }
    // While a reopened session replays its log, only its last version is
    // fetched.
    const wait = replayed.current ? 0 : 400;
    setDocLoading(true);
    const t = window.setTimeout(() => {
      versionBytes(v)
        .then((bytes) => {
          if (!cancelled) setDoc({ version: v.version, bytes });
        })
        .catch((err) => {
          if (cancelled) return;
          setNotice(errorText(err));
          // The pane goes back to the latest version.
          setPinned((p) => (p?.version === v.version ? null : p));
        })
        .finally(() => !cancelled && setDocLoading(false));
    }, wait);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
    // The shown version and the model are read through refs: a new
    // version number is what loads a document.
  }, [sid, shownN]);

  // ── Derived state ──
  const busy = !fatal && !startError && (launchStatus !== null || model.activeTurnId !== null);
  const lastEnd: TurnEnd | null = !busy && model.ends.length > 0 ? model.ends[model.ends.length - 1] : null;
  const statement = fatal
    ? fatal
    : startError
      ? startError
      : model.question
      ? model.question.question
      : busy
        ? (model.statementSeq > 0 ? lastParagraph(model.statement) : launchStatus ?? "Reading your draft…")
        : lastEnd
          ? doneText(lastEnd)
          : model.authRequired
            ? "The session stopped because its sign-in ran out. Send a message to continue."
            : "";
  const statementKey = fatal
    ? "fatal"
    : startError
      ? "start-error"
      : model.question
      ? `q${model.question.callId}`
      : busy
        ? model.statementSeq > 0
          ? `s${model.statementSeq}`
          : `l${launchStatus}`
        : `e${model.ends.length}`;
  // What Legalese AI says while it works shows in three lines at most; a
  // question, an error or the end of a turn shows whole.
  const statementClamp = busy && !fatal && !startError && !model.question;
  // The turn's own message dates its start, so a reload keeps counting.
  const turnStart = model.activeTurnId
    ? model.entries.find((e) => e.turnId === model.activeTurnId)?.ts
    : undefined;
  const fileEntry = model.entries.find((e) => e.attachments.length > 0);
  const fileName =
    fileEntry?.attachments[0]?.name ?? (info.title ? `${info.title}.docx` : "Draft.docx");

  // Fade between statements.
  const [shown, setShown] = useState({ key: statementKey, text: statement, clamp: statementClamp });
  const [fading, setFading] = useState(false);
  useEffect(() => {
    if (statementKey === shown.key) {
      if (statement !== shown.text || statementClamp !== shown.clamp) {
        setShown({ key: statementKey, text: statement, clamp: statementClamp });
      }
      return;
    }
    setFading(true);
    const t = window.setTimeout(() => {
      setShown({ key: statementKey, text: statement, clamp: statementClamp });
      setFading(false);
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statementKey, statement, statementClamp]);

  // Keep the newest part of the trail in view.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [model.entries.length, model.ends.length]);

  // Grow the composer with its text.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text]);

  // ── Actions ──
  /** Start the session's task again (a new agent key, a new run). */
  async function ensureRunning(force = false) {
    if (!sid) return;
    if (!force && !(state === "sleeping" || state === "parked" || model.authRequired)) return;
    holdRef.current = true;
    try {
      const res = await client.startSession(sid);
      setState(res.state);
      setStartError(null);
      setModel((m) => ({ ...m, authRequired: false }));
    } catch (err) {
      setStartError(errorText(err));
    } finally {
      holdRef.current = false;
      wakeRef.current();
    }
  }

  /** The reader's edited copy, saved by the editor and put in the
   *  session's files for the next turn; its path there. */
  async function uploadEdits(): Promise<string | undefined> {
    if (!sid || !unsent) return undefined;
    const bytes = await docHandle.current?.save();
    if (!bytes) throw new SessionsError(0, "save_failed", "Your edits couldn't be saved. Try again.");
    const path = `data/${fileName.replace(/\.docx$/i, "")}-edited.docx`;
    await client.addFile(sid, path, new Blob([bytes], { type: DOCX_TYPE }));
    return path;
  }

  async function send() {
    const body = text.trim();
    if (!sid || !body || sending) return;
    setSending(true);
    setNotice(null);
    try {
      if (model.question) {
        await client.postCommand(sid, { type: "answer", callId: model.question.callId, answer: body });
        setModel((m) => addPending({ ...m, question: null }, m.activeTurnId ?? "", body));
      } else if (model.activeTurnId) {
        // The reader's edits wait for the next turn: the file is read at
        // the start of one.
        await client.postCommand(sid, { type: "inject", turnId: model.activeTurnId, text: body });
        setModel((m) => addPending(m, m.activeTurnId ?? "", body));
      } else {
        const turnId = newTurnId();
        const editedPath = await uploadEdits();
        const needsStart = state === "sleeping" || state === "parked" || model.authRequired;
        if (needsStart) holdRef.current = true;
        try {
          await client.postCommand(sid, { type: "message", turnId, text: followUp(body, editedPath) });
        } catch (err) {
          holdRef.current = false;
          throw err;
        }
        if (editedPath) setUnsent(false);
        const files = editedPath ? [{ name: baseName(editedPath) }] : [];
        setModel((m) => addPending({ ...m, activeTurnId: turnId }, turnId, body, files));
        if (needsStart) await ensureRunning(true);
      }
      setText("");
      wakeRef.current();
    } catch (err) {
      setNotice(errorText(err));
    } finally {
      setSending(false);
    }
  }

  async function stop() {
    if (!sid || !model.activeTurnId) return;
    try {
      await client.postCommand(sid, { type: "abort", turnId: model.activeTurnId });
      wakeRef.current();
    } catch (err) {
      setNotice(errorText(err));
    }
  }

  /** Shows a version exactly as Legalese AI wrote it. */
  function showVersion(v: DocVersion) {
    const gone = goneReason(v);
    if (gone) {
      setNotice(gone);
      return;
    }
    setPinned(v.version === latestN ? null : v);
    setDocKey((k) => k + 1);
  }

  /** Why a version can't be fetched any more, if it can't. */
  function goneReason(v: DocVersion): string | null {
    if (bytesCache.current.has(v.version)) return null;
    const later = replacedBy(modelRef.current, v);
    return later === null
      ? null
      : `Version ${v.version} is no longer in the session: Legalese AI wrote version ${later} in its place.`;
  }

  async function versionBytes(v: DocVersion): Promise<ArrayBuffer> {
    const cached = bytesCache.current.get(v.version);
    if (cached) return cached;
    const gone = goneReason(v);
    if (gone) throw new SessionsError(410, "replaced", gone);
    let bytes: ArrayBuffer;
    try {
      bytes = await client.download(sid ?? "", v.path);
    } catch (err) {
      // Legalese AI deleted the file.
      if (err instanceof SessionsError && err.status === 404) {
        throw new SessionsError(404, "deleted", `Version ${v.version} is no longer in the session.`);
      }
      throw err;
    }
    bytesCache.current.set(v.version, bytes);
    return bytes;
  }

  function reviewName(v: DocVersion | null, edits: boolean): string {
    const base = fileName.replace(/\.docx$/i, "");
    const n = v?.version ? ` ${v.version}` : "";
    return `${base} (Legalese review${n}${edits ? ", edited" : ""}).docx`;
  }

  async function downloadVersion(v: DocVersion) {
    if (!sid) return;
    try {
      saveBytes(await versionBytes(v), reviewName(v, false));
    } catch (err) {
      setNotice(errorText(err));
    }
  }

  /** The pane's document, with the reader's edits. */
  async function downloadEdited() {
    try {
      const bytes = await docHandle.current?.save();
      if (!bytes) throw new Error("save");
      saveBytes(bytes, reviewName(shownVersion, true));
    } catch {
      setNotice("The edited document couldn't be saved. Try again.");
    }
  }

  // ── Render ──
  const showStop = busy && !!model.activeTurnId && !text.trim() && !model.question;
  const canSend = !!sid && !!text.trim() && !sending && !fatal && launchStatus === null;
  const counts = shownVersion;

  // Turns in order, with the end of each finished turn after its messages;
  // the last end shows in the status area instead.
  const timeline: Array<{ kind: "entry"; entry: TrailEntry } | { kind: "end"; end: TurnEnd }> = [];
  const endsShown = new Set<string>();
  const lastEndId = lastEnd?.turnId ?? null;
  for (let i = 0; i < model.entries.length; i++) {
    const entry = model.entries[i];
    timeline.push({ kind: "entry", entry });
    const next = model.entries[i + 1];
    if (next && next.turnId === entry.turnId) continue;
    const end = model.ends.find((e) => e.turnId === entry.turnId);
    if (end && end.turnId !== lastEndId && !endsShown.has(end.turnId)) {
      endsShown.add(end.turnId);
      timeline.push({ kind: "end", end });
    }
  }

  return (
    <div className={`dbg run${docOpen ? " with-doc" : ""}`}>
      <div className="docpane" aria-hidden={!docOpen}>
        <div className="dtool">
          <span className="dname">
            <DocIcon size={14} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{fileName}</span>
          </span>
          {shownVersion && shownVersion.version > 0 && (
            <span className="dver">
              Version {shownVersion.version}
              {model.latest && shownVersion.version < model.latest.version ? ` of ${model.latest.version}` : ""}
            </span>
          )}
          {counts && (
            <span className="dcount">
              {counts.changes} change{counts.changes === 1 ? "" : "s"} · {counts.comments} comment
              {counts.comments === 1 ? "" : "s"}
            </span>
          )}
          <span className="spacer" />
          {edited && (
            <button type="button" className="btn ddl" onClick={() => void downloadEdited()}>
              <DownloadIcon />
              Download .docx
            </button>
          )}
        </div>
        <div className="dcanvas">
          <div className={`dopen${docLoading && !doc ? " show" : ""}`}>
            <SectionSpinner size={40} />
            Opening the document…
          </div>
          {doc && (
            <DocView
              key={`${doc.version}#${docKey}`}
              bytes={doc.bytes}
              author={author}
              onHandle={onDocHandle}
              onEdit={onDocEdit}
              onError={(message) => setNotice(`The document couldn't be shown: ${message}`)}
              loading={
                <div className="dopen show">
                  <SectionSpinner size={40} />
                  Opening the document…
                </div>
              }
            />
          )}
        </div>
      </div>

      <div className="trail">
        <div className="tscroll" ref={scrollRef}>
          <div className="tinner">
            <button type="button" className="back" onClick={onBack}>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 3 5 8l5 5" />
              </svg>
              Debug another draft
            </button>
            {timeline.map((item, i) =>
              item.kind === "entry" ? (
                <Entry
                  key={item.entry.key}
                  entry={item.entry}
                  first={i === 0}
                  commons={info.commons}
                />
              ) : (
                <div className="turnend" key={`end-${item.end.turnId}`}>
                  <div className="tetext">{doneText(item.end)}</div>
                  <LimitAction limit={item.end.limit} />
                  <TurnActions
                    sid={sid}
                    version={item.end.version}
                    shown={item.end.version?.version === shownN && !edited}
                    canClone={model.committed}
                    onDownload={(v) => void downloadVersion(v)}
                    onShow={showVersion}
                  />
                </div>
              ),
            )}
            <div className="status">
              {busy ? <SectionSpinner size={64} /> : <RestMark />}
              <div
                className={`statement${shown.clamp ? " clamp" : ""}${fading ? " out" : ""}${fatal || (lastEnd?.error && !lastEnd.limit && !busy) ? " error" : ""}`}
                aria-live="polite"
              >
                {shown.text}
              </div>
              {busy && !model.question && (
                <Elapsed key={model.activeTurnId ?? "launch"} since={turnStart} />
              )}
              {!busy && lastEnd && <LimitAction limit={lastEnd.limit} />}
              {!busy && lastEnd && (
                <TurnActions
                  sid={sid}
                  version={lastEnd.version}
                  shown={lastEnd.version?.version === shownN && !edited}
                  canClone={model.committed}
                  onDownload={(v) => void downloadVersion(v)}
                  onShow={showVersion}
                />
              )}
              {startError && !fatal && (
                <div className="dlwrap">
                  <button type="button" className="btn" onClick={() => void ensureRunning(true)}>
                    Try again
                  </button>
                </div>
              )}
              {fatal && !sid && (
                <div className="dlwrap">
                  <button type="button" className="btn" onClick={onLaunchFailed}>
                    Back to the form
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="cwrap">
          {notice && <div className="chint" style={{ color: "#b45309", marginBottom: 6 }}>{notice}</div>}
          {unsent && !notice && (
            <div className="chint" style={{ marginBottom: 6 }}>
              {busy
                ? "Your edits to the document go to Legalese AI with your next message, once it has finished."
                : "Your edits to the document go to Legalese AI with your next message."}
            </div>
          )}
          <div className="composer">
            <div className="cmain">
              <textarea
                ref={boxRef}
                rows={1}
                value={text}
                maxLength={20_000}
                disabled={!!fatal}
                placeholder={model.question ? "Your answer…" : "Add a comment or a follow-up…"}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
            </div>
            {showStop ? (
              <button type="button" className="submit-btn stop" aria-label="Stop" title="Stop" onClick={() => void stop()}>
                <svg viewBox="0 0 16 16" fill="currentColor">
                  <rect x="4" y="4" width="8" height="8" rx="1.5" />
                </svg>
              </button>
            ) : (
              <button
                type="button"
                className="submit-btn"
                aria-label="Send"
                title="Send"
                disabled={!canSend}
                onClick={() => void send()}
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M8 13V3.5M3.5 7.5L8 3l4.5 4.5" />
                </svg>
              </button>
            )}
          </div>
          <div className="chint">Legalese AI is really good, but never rely on its work unchecked</div>
        </div>
      </div>
    </div>
  );
}

function Entry({
  entry,
  first,
  commons,
}: {
  entry: TrailEntry;
  first: boolean;
  commons: boolean;
}) {
  return (
    <div className="entry">
      <div className="meta">
        {first ? "" : "Follow-up · "}
        {timeFormat.format(new Date(entry.ts))}
      </div>
      {entry.text && <div className="text">{entry.text}</div>}
      {(entry.attachments.length > 0 || (first && commons)) && (
        <div className="chips">
          {entry.attachments.map((a) => (
            <span className="pill" key={a.name}>
              <DocIcon />
              <span className="pname">
                {a.name}
                {a.size !== undefined ? ` · ${formatSize(a.size)}` : ""}
              </span>
            </span>
          ))}
          {first && commons && <span className="pill">Legalese Commons references</span>}
        </div>
      )}
    </div>
  );
}
