// A browser client for Legalese Cloud sessions, as the /debug page needs it.
//
// - The Sessions API takes a short-lived access token (a JWT), which
//   GET /auth/access-token hands out for the console's sealed session.
// - A session's task authenticates with an agent key, minted for that
//   session by POST /auth/agent-token and handed to /start.
// - Files go up and come back through pre-signed S3 links.
// - Events are polled with POST /events, so the URL never changes and the
//   browser's CORS preflight is cached.

import { AUTH_API_URL, SERVICE_DOMAIN } from "@/lib/constants";
import { SESSION_TOKEN_KEY } from "../console/console-utils";

export const SESSIONS_API_URL = `https://sessions.${SERVICE_DOMAIN}`;

/** The permission a user needs to run cloud sessions. */
export const CLOUD_SESSIONS_PERMISSION = "ai:cloud-sessions";

/** Attachments are capped at 10 MB by the Sessions API. */
export const MAX_DRAFT_BYTES = 10 * 1024 * 1024;

export const DOCX_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type SessionState =
  | "sleeping"
  | "starting"
  | "running"
  | "busy"
  | "waiting"
  | "parked";

export interface SessionSummary {
  sessionId: string;
  title: string;
  created: number;
  lastActivity: number;
  state: SessionState;
  kind?: string;
  options?: Record<string, boolean | string>;
}

export interface PresignedUpload {
  url: string;
  method: "PUT";
  headers: Record<string, string>;
  maxBytes?: number;
}

export interface CreateSessionResponse {
  sessionId: string;
  uploads: {
    seed: PresignedUpload;
    attachments: Array<{ name: string } & PresignedUpload>;
  };
}

/** One event of a session's log: `{ seq, ts, type, … }`. */
export interface SessionEvent {
  seq: number;
  ts: number;
  type: string;
  [field: string]: unknown;
}

export interface EventStream {
  sessionId: string;
  events?: SessionEvent[];
  cursor?: string;
  state?: SessionState;
  more?: boolean;
  error?: string;
}

export type CommandPayload =
  | { type: "message"; turnId: string; text: string; attachments?: string[] }
  | { type: "inject"; turnId: string; text: string }
  | { type: "abort"; turnId: string }
  | { type: "answer"; callId: string; answer: string };

export class SessionsError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message?: string,
  ) {
    super(message ?? describeError(status, code));
    this.name = "SessionsError";
  }
}

/** A sentence for the user, for an error code of the API. */
export function describeError(status: number, code: string): string {
  switch (code) {
    case "too_many_sessions":
      return "You already have three sessions running. Stop one, or wait for one to finish, and try again.";
    case "start_failed":
      return "The session could not start. Try again in a minute.";
    case "unavailable":
      return "Legalese AI is not available right now. Try again later.";
    case "too_large":
      return "The draft is too large. Drafts can be up to 10 MB.";
    case "not_found":
      return "This session was not found. It was deleted, or it belongs to another organisation.";
    case "unauthenticated":
    case "not_signed_in":
      return "Your sign-in has expired. Sign in again to continue.";
    case "forbidden":
      return "Your account is not allowed to run Legalese AI sessions.";
    case "offline":
      return "You seem to be offline. Check your connection and try again.";
    default:
      return `Something went wrong (HTTP ${status}${code ? `, ${code}` : ""}). Try again.`;
  }
}

const REQUEST_TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 10 * 60_000;
/** Ask for a new access token when less than this much lifetime is left. */
const REFRESH_MARGIN_MS = 60_000;

function sealedSession(): string | null {
  return typeof window === "undefined"
    ? null
    : localStorage.getItem(SESSION_TOKEN_KEY);
}

async function errorCode(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown };
    return typeof body?.error === "string" ? body.error : "";
  } catch {
    return "";
  }
}

async function send(url: string, init: RequestInit, timeoutMs: number) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new SessionsError(0, "offline");
  }
}

/** A ULID-like id for a turn: time-ordered and unique enough. */
export function newTurnId(): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `t${Date.now().toString(36)}${rand}`;
}

export class SessionsClient {
  private cached: { token: string; expiresAt: number } | null = null;
  private inflight: Promise<string> | null = null;

  /** Forget the access token (sign-out, account switch). */
  reset(): void {
    this.cached = null;
    this.inflight = null;
  }

  private async accessToken(force = false): Promise<string> {
    if (
      !force &&
      this.cached &&
      this.cached.expiresAt - Date.now() > REFRESH_MARGIN_MS
    ) {
      return this.cached.token;
    }
    if (force) this.cached = null;
    if (!this.inflight) {
      const p = this.fetchAccessToken().finally(() => {
        if (this.inflight === p) this.inflight = null;
      });
      this.inflight = p;
    }
    return this.inflight;
  }

  private async fetchAccessToken(): Promise<string> {
    const sealed = sealedSession();
    if (!sealed) throw new SessionsError(401, "not_signed_in");
    const res = await send(
      `${AUTH_API_URL}/auth/access-token`,
      { headers: { Authorization: `Bearer ${sealed}` } },
      REQUEST_TIMEOUT_MS,
    );
    if (res.status === 401) throw new SessionsError(401, "not_signed_in");
    if (!res.ok) throw new SessionsError(res.status, await errorCode(res));
    const body = (await res.json()) as {
      accessToken?: unknown;
      expiresAt?: unknown;
      token?: unknown;
    };
    if (typeof body.accessToken !== "string" || typeof body.expiresAt !== "number") {
      throw new SessionsError(res.status, "bad_response");
    }
    // The server rotated the sealed session: keep the new one, unless the
    // stored one changed meanwhile (another tab signed in or out).
    if (
      typeof body.token === "string" &&
      body.token !== sealed &&
      localStorage.getItem(SESSION_TOKEN_KEY) === sealed
    ) {
      localStorage.setItem(SESSION_TOKEN_KEY, body.token);
    }
    this.cached = { token: body.accessToken, expiresAt: body.expiresAt };
    return body.accessToken;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const call = async (force: boolean) => {
      const token = await this.accessToken(force);
      return send(
        `${SESSIONS_API_URL}${path}`,
        {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        },
        REQUEST_TIMEOUT_MS,
      );
    };
    let res = await call(false);
    if (res.status === 401) res = await call(true);
    if (!res.ok) throw new SessionsError(res.status, await errorCode(res));
    if (res.status === 204) return undefined as T;
    try {
      return (await res.json()) as T;
    } catch {
      throw new SessionsError(res.status, "bad_response");
    }
  }

  listSessions(): Promise<{ sessions: SessionSummary[] }> {
    return this.request("GET", "/sessions");
  }

  getSession(sid: string): Promise<{
    sessionId: string;
    session: { title?: string; kind?: string; options?: Record<string, unknown> };
    state: SessionState;
  }> {
    return this.request("GET", `/sessions/${encodeURIComponent(sid)}`);
  }

  createSession(req: {
    title: string;
    kind: string;
    options?: Record<string, boolean | string>;
    /** HTTP MCP servers for the session: names and URLs only. */
    mcpServers?: Array<{ name: string; url: string }>;
    /** Bytes of the gzipped tar to upload to `uploads.seed`; none without. */
    seedSize?: number;
    attachments: Array<{ name: string; size: number; contentType: string }>;
  }): Promise<CreateSessionResponse> {
    return this.request("POST", "/sessions", req);
  }

  async upload(target: PresignedUpload, file: Blob): Promise<void> {
    if (target.maxBytes !== undefined && file.size > target.maxBytes) {
      throw new SessionsError(413, "too_large");
    }
    const res = await send(
      target.url,
      { method: target.method, headers: target.headers, body: file },
      UPLOAD_TIMEOUT_MS,
    );
    if (!res.ok) {
      throw new SessionsError(
        res.status,
        "upload_failed",
        "Uploading the draft failed. Try again.",
      );
    }
  }

  initSession(sid: string): Promise<{ state: SessionState }> {
    return this.request("POST", `/sessions/${encodeURIComponent(sid)}/init`);
  }

  /** Mint an agent key for the session and start its task. */
  async startSession(sid: string): Promise<{ state: SessionState }> {
    const sealed = sealedSession();
    if (!sealed) throw new SessionsError(401, "not_signed_in");
    const res = await send(
      `${AUTH_API_URL}/auth/agent-token`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sealed}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ purpose: "cloud-session", sessionId: sid }),
      },
      REQUEST_TIMEOUT_MS,
    );
    if (res.status === 401) throw new SessionsError(401, "not_signed_in");
    if (!res.ok) throw new SessionsError(res.status, await errorCode(res));
    const key = (await res.json()) as { token?: unknown };
    if (typeof key.token !== "string") throw new SessionsError(res.status, "bad_response");
    return this.request("POST", `/sessions/${encodeURIComponent(sid)}/start`, {
      agentKey: key.token,
    });
  }

  postCommand(
    sid: string,
    command: CommandPayload,
  ): Promise<{ commandId: number; state: SessionState }> {
    return this.request(
      "POST",
      `/sessions/${encodeURIComponent(sid)}/commands`,
      command,
    );
  }

  deleteSession(sid: string): Promise<void> {
    return this.request("DELETE", `/sessions/${encodeURIComponent(sid)}`);
  }

  /** New events since each cursor ("0" reads from the start). */
  events(
    streams: Array<{ sessionId: string; cursor: string }>,
  ): Promise<{ sessions: EventStream[] }> {
    return this.request("POST", "/events", {
      s: streams.map((s) => `${s.sessionId}:${s.cursor}`),
    });
  }

  /** Put a Word file in the session's files at `path` (under `data/`),
   *  replacing one there. It arrives before the next queued message. */
  async addFile(sid: string, path: string, file: Blob): Promise<void> {
    const files = `/sessions/${encodeURIComponent(sid)}/files`;
    const batch = await this.request<{
      batchId: string;
      uploads: Array<{ path: string } & PresignedUpload>;
    }>("POST", files, { files: [{ path, size: file.size, contentType: DOCX_TYPE }] });
    const target = batch.uploads.find((u) => u.path === path);
    if (!target) throw new SessionsError(0, "bad_response");
    await this.upload(target, file);
    await this.request("POST", `${files}/${encodeURIComponent(batch.batchId)}/commit`);
  }

  /** The bytes of a Word file in the session, by its path there. */
  async download(sid: string, path: string): Promise<ArrayBuffer> {
    const link = await this.request<{ url: string }>(
      "POST",
      `/sessions/${encodeURIComponent(sid)}/downloads`,
      { path },
    );
    const res = await send(link.url, {}, UPLOAD_TIMEOUT_MS);
    if (!res.ok) throw new SessionsError(res.status, "download_failed");
    return res.arrayBuffer();
  }
}
