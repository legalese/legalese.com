"use client";

import "./debug.css";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useConsole } from "../console/console-context";
import { OrgSetup } from "../console/org-setup";
import { SectionSpinner } from "../console/section-spinner";
import { startLogin } from "@/lib/auth-login";
import { HowItWorks } from "./how-it-works";
import { DocView, type CommentRef } from "./doc-view";
import { saveForm, takeForm } from "./draft-store";
import {
  CLOUD_SESSIONS_PERMISSION,
  DOCX_TYPE,
  MAX_DRAFT_BYTES,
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
  doneText,
  firstMessage,
  formatMessage,
  lastParagraph,
  type DocVersion,
  type ReplyTag,
  type ResolveNote,
  type RunModel,
  type TrailEntry,
  type TurnEnd,
} from "./run-model";
import { COMMONS_MCP } from "./review-instructions";
import { sealMcpCredentials } from "./seal";

const KIND = "debug";
/** The Legalese AI extension for VS Code. */
const EXTENSION_ID = "legalese.l4-vscode";
const EXTENSION_URL = `https://marketplace.visualstudio.com/items?itemName=${EXTENSION_ID}`;

/** Opens VS Code, which hands the link to the extension (and offers to
 *  install the extension first when it isn't installed). */
function cloneLink(sid: string): string {
  return `vscode://${EXTENSION_ID}/cloud-session?sid=${encodeURIComponent(sid)}&action=clone`;
}
const SID_RE = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

/** A comment the reader marked resolved, or opened again, in the browser. */
interface CommentEdit {
  resolved: boolean;
  clause?: string;
  label: string;
}

/** The reader's edits to the latest version, and what Legalese AI was told,
 *  kept across reloads. */
function editsKey(sid: string): string {
  return `legalese-debug-edits:${sid}`;
}
function loadEdits(sid: string): { edits: Record<string, CommentEdit>; told: Record<string, boolean> } {
  try {
    const v = JSON.parse(localStorage.getItem(editsKey(sid)) ?? "null") as {
      edits?: Record<string, CommentEdit>;
      told?: Record<string, boolean>;
    } | null;
    const edits: Record<string, CommentEdit> = {};
    for (const [id, e] of Object.entries(v?.edits ?? {})) {
      if (e && typeof e.resolved === "boolean" && typeof e.label === "string") edits[id] = e;
    }
    const told: Record<string, boolean> = {};
    for (const [id, t] of Object.entries(v?.told ?? {})) if (typeof t === "boolean") told[id] = t;
    return { edits, told };
  } catch {
    return { edits: {}, told: {} };
  }
}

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

/** A name the Sessions API accepts for an attachment. */
function attachmentName(file: File): string {
  const name = file.name.replace(/[/\\\0\r\n]/g, "_").replace(/^\.+/, "");
  return (name || "draft.docx").slice(-255);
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

function ReplyIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 4 2 8l4 4" />
      <path d="M2 8h7a5 5 0 0 1 5 5v1" />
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
          <a className="btn" href={cloneLink(sid)} onClick={() => setOpen(false)}>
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

export function TagChip({ tag, onRemove }: { tag: ReplyTag; onRemove?: () => void }) {
  return (
    <span className="rtag" title={tag.label}>
      <ReplyIcon />
      {tag.clause && <b>{tag.clause}</b>}
      <span>{tag.clause ? `· ${tag.label}` : tag.label}</span>
      {onRemove && (
        <button type="button" aria-label="Remove" onClick={onRemove}>
          ✕
        </button>
      )}
    </span>
  );
}

// ── The page ────────────────────────────────────────────────────────

interface Form {
  file: File | null;
  prompt: string;
  commons: boolean;
}

const EMPTY_FORM: Form = { file: null, prompt: "", commons: false };

/** A run that this page is starting: the form as it was submitted. */
interface Launch {
  file: File;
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
      setForm({ file: stored.file, prompt: stored.prompt, commons: stored.commons });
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
      void saveForm({ file: f.file, prompt: f.prompt, commons: f.commons })
        .catch(() => {})
        .finally(() => void startLogin(window.location.href));
      return;
    }
    openRun(null, { file: f.file, prompt: f.prompt.trim(), commons: f.commons, turnId: newTurnId() });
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

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <SectionSpinner size={48} />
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
        onSessionCreated={onSessionCreated}
        onBack={back}
        onLaunchFailed={() => {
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
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [over, setOver] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [settled, setSettled] = useState(!!form.file);

  function pick(file: File | undefined) {
    if (!file) return;
    if (!isDocx(file)) {
      setFileError("Only Word documents (.docx) for now.");
      return;
    }
    if (file.size > MAX_DRAFT_BYTES) {
      setFileError("The draft is too large. Drafts can be up to 10 MB.");
      return;
    }
    setFileError(null);
    setForm((f) => ({ ...f, file }));
    window.setTimeout(() => promptRef.current?.focus({ preventScroll: true }), 300);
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
          <h1>Debug a draft</h1>
          <p>
            Legalese AI finds the gaps and inconsistencies in your legal draft
            using L4 and its powerful tools to work with and solve rules
            problems.
          </p>
        </div>

        <div className="card">
          <HowItWorks />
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
              pick(e.dataTransfer.files?.[0]);
            }}
          >
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 15V4" />
              <path d="M7.5 8.5 12 4l4.5 4.5" />
              <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
            </svg>
            <span className="dt">Upload a legal draft</span>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept={`.docx,${DOCX_TYPE}`}
            hidden
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {fileError && <p className="droperr">{fileError}</p>}

          <div className={`reveal${form.file ? " open" : ""}${settled ? " settled" : ""}`}>
            <div className="reveal-in">
              <div style={{ paddingTop: 14 }}>
                <div className="pbox">
                  {form.file && (
                    <span className="pill">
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

function RunView({
  sid,
  launch,
  onSessionCreated,
  onBack,
  onLaunchFailed,
}: {
  sid: string | null;
  launch: Launch | null;
  onSessionCreated: (sid: string) => void;
  onBack: () => void;
  onLaunchFailed: () => void;
}) {
  const [model, setModel] = useState<RunModel>(() =>
    launch
      ? addPending(EMPTY_RUN, launch.turnId, launch.prompt, [], [
          { name: attachmentName(launch.file), size: launch.file.size },
        ])
      : EMPTY_RUN,
  );
  const [launchStatus, setLaunchStatus] = useState<string | null>(
    launch ? "Uploading your draft…" : null,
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
  const [tags, setTags] = useState<ReplyTag[]>([]);
  const [sending, setSending] = useState(false);

  // The document pane
  const [doc, setDoc] = useState<{ name: string; bytes: ArrayBuffer } | null>(null);
  const [docOpen, setDocOpen] = useState(false);
  const [docLoading, setDocLoading] = useState(false);
  const bytesCache = useRef(new Map<string, ArrayBuffer>());
  const replayed = useRef(false);
  /** A version the reader chose to look at; null follows the latest. */
  const [pinned, setPinned] = useState<DocVersion | null>(null);
  /** The reader's own changes to the shown document. */
  const [edits, setEdits] = useState<Record<string, CommentEdit>>({});
  /** Comments in the shown document, as its file has them. */
  const [docComments, setDocComments] = useState<Record<string, CommentRef>>({});
  /** What Legalese AI was last told about each comment: resolved or not. */
  const [told, setTold] = useState<Record<string, boolean>>({});
  /** The session whose saved edits are loaded; nothing is saved before. */
  const [editsFor, setEditsFor] = useState<string | null>(null);

  const cursorRef = useRef("0");
  /** The key the session's running task published, and the last key the
   *  Commons server's (empty) credentials were sealed to: each run has its
   *  own key, and connects Commons once it has them. */
  const taskKeyRef = useRef<string | null>(null);
  const sealedForRef = useRef<string | null>(null);
  const commonsRef = useRef(info.commons);
  commonsRef.current = info.commons;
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
        const name = attachmentName(launch.file);
        const created = await client.createSession({
          title: titleFor(launch.file),
          kind: KIND,
          ...(launch.commons ? { options: { commons: true }, mcpServers: [COMMONS_MCP] } : {}),
          attachments: [{ name, size: launch.file.size, contentType: DOCX_TYPE }],
        });
        const target = created.uploads.attachments.find((u) => u.name === name);
        if (!target) throw new SessionsError(0, "bad_response");
        await client.upload(target, launch.file);
        await client.initSession(created.sessionId);
        await client.postCommand(created.sessionId, {
          type: "message",
          turnId: launch.turnId,
          text: firstMessage(launch.prompt || "Find the gaps and inconsistencies in this draft.", {
            commons: launch.commons,
          }),
          attachments: [name],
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
          for (const ev of events) {
            if (ev.type === "session-state") {
              taskKeyRef.current = typeof ev.publicKey === "string" ? ev.publicKey : null;
            }
          }
        }
        if (s.cursor) cursorRef.current = s.cursor;
        if (s.state) setState(s.state);
        const key = taskKeyRef.current;
        if (
          key &&
          !s.more &&
          commonsRef.current &&
          sealedForRef.current !== key &&
          s.state &&
          ACTIVE.includes(s.state)
        ) {
          sealedForRef.current = key;
          void sealMcpCredentials(key, sid, { servers: [{ name: COMMONS_MCP.name, headers: {} }] })
            .then((sealed) =>
              client.postCommand(sid, { type: "mcp-credentials", sealed }).catch(() => {
                // Try again with the next poll.
                if (sealedForRef.current === key) sealedForRef.current = null;
              }),
            )
            .catch(() => undefined);
        }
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
  const latestName = model.latest?.name ?? null;
  const shownVersion = pinned ?? model.latest;
  const shownName = shownVersion?.name ?? null;
  const edited = Object.keys(edits).length > 0;
  const resolvedMap = useMemo(
    () => Object.fromEntries(Object.entries(edits).map(([id, e]) => [id, e.resolved])),
    [edits],
  );

  // New work from Legalese AI shows as it lands. Edits made while looking
  // at an older version go with it; edits to the latest carry over.
  const lastLatest = useRef(latestName);
  useEffect(() => {
    if (lastLatest.current === latestName) return;
    lastLatest.current = latestName;
    if (pinned) {
      setPinned(null);
      setEdits({});
    }
  }, [latestName, pinned]);

  // Edits to the latest version survive a reload.
  useEffect(() => {
    if (!sid) return;
    const saved = loadEdits(sid);
    setEdits(saved.edits);
    setTold(saved.told);
    setEditsFor(sid);
  }, [sid]);
  useEffect(() => {
    if (!sid || editsFor !== sid) return;
    try {
      const keep = pinned ? {} : edits;
      if (Object.keys(keep).length || Object.keys(told).length)
        localStorage.setItem(editsKey(sid), JSON.stringify({ edits: keep, told }));
      else localStorage.removeItem(editsKey(sid));
    } catch {
      // Storage full or blocked: the edits last as long as the page.
    }
  }, [sid, editsFor, edits, told, pinned]);

  useEffect(() => {
    if (!sid || !shownName) return;
    const name = shownName;
    let cancelled = false;
    setDocOpen(true);
    const cached = bytesCache.current.get(name);
    if (cached) {
      setDoc({ name, bytes: cached });
      return;
    }
    // While a reopened session replays its log, only its last version is
    // fetched.
    const wait = replayed.current ? 0 : 400;
    setDocLoading(true);
    const t = window.setTimeout(() => {
      client
        .download(sid, name)
        .then((bytes) => {
          bytesCache.current.set(name, bytes);
          if (!cancelled) setDoc({ name, bytes });
        })
        .catch((err) => !cancelled && setNotice(errorText(err)))
        .finally(() => !cancelled && setDocLoading(false));
    }, wait);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [sid, shownName]);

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
  const fileEntry = model.entries.find((e) => e.attachments.length > 0);
  const fileName =
    fileEntry?.attachments[0]?.name ?? (info.title ? `${info.title}.docx` : "Draft.docx");

  // Fade between statements.
  const [shown, setShown] = useState({ key: statementKey, text: statement });
  const [fading, setFading] = useState(false);
  useEffect(() => {
    if (statementKey === shown.key) {
      if (statement !== shown.text) setShown({ key: statementKey, text: statement });
      return;
    }
    setFading(true);
    const t = window.setTimeout(() => {
      setShown({ key: statementKey, text: statement });
      setFading(false);
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statementKey, statement]);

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
  }, [text, tags.length]);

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

  /** Comments whose resolved state Legalese AI hasn't heard about. Edits
   *  made while looking at an older version stay with that look. */
  function pendingNotes(): ResolveNote[] {
    if (pinned) return [];
    const notes: ResolveNote[] = [];
    for (const id of new Set([...Object.keys(edits), ...Object.keys(told)])) {
      const inFile = !!docComments[id]?.done;
      const wanted = edits[id]?.resolved ?? inFile;
      if (wanted === (told[id] ?? inFile)) continue;
      const ref = edits[id] ?? docComments[id];
      notes.push({ commentId: id, clause: ref?.clause, label: ref?.label ?? "", resolved: wanted });
    }
    return notes;
  }

  async function send() {
    const body = text.trim();
    if (!sid || !body || sending) return;
    setSending(true);
    setNotice(null);
    const notes = model.question ? [] : pendingNotes();
    try {
      if (model.question) {
        await client.postCommand(sid, { type: "answer", callId: model.question.callId, answer: body });
        setModel((m) => addPending({ ...m, question: null }, m.activeTurnId ?? "", body, []));
      } else if (model.activeTurnId) {
        const msg = formatMessage(body, tags, notes);
        await client.postCommand(sid, { type: "inject", turnId: model.activeTurnId, text: msg });
        setModel((m) => addPending(m, m.activeTurnId ?? "", body, tags));
      } else {
        const turnId = newTurnId();
        const needsStart = state === "sleeping" || state === "parked" || model.authRequired;
        if (needsStart) holdRef.current = true;
        try {
          await client.postCommand(sid, { type: "message", turnId, text: formatMessage(body, tags, notes) });
        } catch (err) {
          holdRef.current = false;
          throw err;
        }
        setModel((m) => addPending({ ...m, activeTurnId: turnId }, turnId, body, tags));
        if (needsStart) await ensureRunning(true);
      }
      setText("");
      setTags([]);
      if (notes.length > 0)
        setTold((t) => ({ ...t, ...Object.fromEntries(notes.map((n) => [n.commentId, n.resolved])) }));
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

  function addTag(c: CommentRef) {
    setTags((list) =>
      list.some((t) => t.commentId === c.id)
        ? list
        : [...list, { commentId: c.id, clause: c.clause, label: c.label }],
    );
    window.setTimeout(() => boxRef.current?.focus(), 0);
  }

  function resolveComment(c: CommentRef, resolved: boolean) {
    setEdits((cur) => {
      const next = { ...cur };
      if (!!c.done === resolved) delete next[c.id];
      else next[c.id] = { resolved, clause: c.clause, label: c.label };
      return next;
    });
  }

  // A new file is shown: drop edits it already agrees with, or whose
  // comment it doesn't have.
  function onDocComments(list: CommentRef[]) {
    const byId = Object.fromEntries(list.map((c) => [c.id, c]));
    setDocComments(byId);
    setEdits((cur) => {
      const next = Object.fromEntries(
        Object.entries(cur).filter(([id, e]) => byId[id] && !!byId[id].done !== e.resolved),
      );
      return Object.keys(next).length === Object.keys(cur).length ? cur : next;
    });
  }

  /** Shows a version exactly as Legalese AI wrote it. */
  function showVersion(v: DocVersion) {
    setEdits({});
    setPinned(v.name === latestName ? null : v);
  }

  async function versionBytes(v: DocVersion): Promise<ArrayBuffer> {
    let bytes = bytesCache.current.get(v.name);
    if (!bytes) {
      bytes = await client.download(sid ?? "", v.name);
      bytesCache.current.set(v.name, bytes);
    }
    return bytes;
  }

  async function downloadVersion(v: DocVersion) {
    if (!sid) return;
    try {
      const base = fileName.replace(/\.docx$/i, "");
      saveBytes(await versionBytes(v), `${base} (Legalese review${v.version ? ` ${v.version}` : ""}).docx`);
    } catch (err) {
      setNotice(errorText(err));
    }
  }

  /** The shown version with the reader's edits. */
  async function downloadEdited() {
    if (!sid || !shownVersion) return;
    try {
      const [{ applyCommentEdits }, bytes] = await Promise.all([
        import("./docx-edits"),
        versionBytes(shownVersion),
      ]);
      const out = applyCommentEdits(bytes, resolvedMap);
      const base = fileName.replace(/\.docx$/i, "");
      const v = shownVersion.version;
      saveBytes(out, `${base} (Legalese review${v ? ` ${v}` : ""}, edited).docx`);
    } catch (err) {
      setNotice(err instanceof SessionsError ? err.message : "Couldn't make the edited document. Try again.");
    }
  }

  // ── Render ──
  const showStop = busy && !!model.activeTurnId && !text.trim() && tags.length === 0 && !model.question;
  const canSend = !!sid && !!text.trim() && !sending && !fatal && launchStatus === null;
  const counts = shownVersion;
  const resolvedCount = Object.values(edits).filter((e) => e.resolved).length;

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
                  <TurnActions
                    sid={sid}
                    version={item.end.version}
                    shown={item.end.version?.name === shownName && !edited}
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
                className={`statement${fading ? " out" : ""}${fatal || (lastEnd?.error && !busy) ? " error" : ""}`}
                aria-live="polite"
              >
                {shown.text}
              </div>
              {!busy && lastEnd && (
                <TurnActions
                  sid={sid}
                  version={lastEnd.version}
                  shown={lastEnd.version?.name === shownName && !edited}
                  canClone={model.committed}
                  onDownload={(v) => void downloadVersion(v)}
                  onShow={showVersion}
                />
              )}
              {!busy && lastEnd?.version?.unplaced && (
                <div className="unplaced">
                  <h4>Findings not placed in the document</h4>
                  <ul>
                    {lastEnd.version.unplaced.map((u, i) => (
                      <li key={i}>
                        {u.clause && <b>Clause {u.clause}: </b>}
                        {u.comment}
                      </li>
                    ))}
                  </ul>
                </div>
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
          <div className="composer">
            <div className="cmain">
              {tags.length > 0 && (
                <div className="ctags">
                  {tags.map((t) => (
                    <TagChip
                      key={t.commentId}
                      tag={t}
                      onRemove={() => setTags((list) => list.filter((x) => x.commentId !== t.commentId))}
                    />
                  ))}
                </div>
              )}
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
          {counts && (counts.changes !== undefined || counts.comments !== undefined) && (
            <span className="dcount">
              {counts.changes ?? 0} change{counts.changes === 1 ? "" : "s"} · {counts.comments ?? 0} comment
              {counts.comments === 1 ? "" : "s"}
              {resolvedCount > 0 ? ` · ${resolvedCount} resolved` : ""}
            </span>
          )}
          <span className="legend">
            <ins>Inserted</ins>
            <del>Deleted</del>
            <span className="lc">Commented</span>
          </span>
          <span className="spacer" />
          {edited && shownVersion && (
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
              bytes={doc.bytes}
              name={doc.name}
              edits={resolvedMap}
              onComments={onDocComments}
              onReply={addTag}
              onResolve={resolveComment}
            />
          )}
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
      {entry.tags.length > 0 && (
        <div className="chips">
          {entry.tags.map((t) => (
            <TagChip key={t.commentId} tag={t} />
          ))}
        </div>
      )}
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
