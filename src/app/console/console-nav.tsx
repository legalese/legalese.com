"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useConsole } from "./console-context";
import { ForwardToOnboarding, ONBOARDING_PATH } from "./forward-to-onboarding";
import { AUTH_API_URL } from "@/lib/constants";
import {
  SESSION_TOKEN_KEY,
  REDIRECT_TO_KEY,
  REDIRECT_CHALLENGE_KEY,
  authHeaders,
  handleUnauthorized,
} from "./console-utils";
import { isS256Challenge, startLogin } from "@/lib/auth-login";

/** Editors that can host the Legalese extension, by URL scheme. */
const EDITOR_NAMES: Record<string, string> = {
  vscode: "Visual Studio Code",
  "vscode-insiders": "Visual Studio Code",
  vscodium: "VSCodium",
  cursor: "Cursor",
  windsurf: "Windsurf",
};

function editorScheme(url: URL): string | null {
  const scheme = url.protocol.replace(/:$/, "");
  return scheme in EDITOR_NAMES ? scheme : null;
}

const TABS: readonly {
  path: string;
  label: string;
  permission?: string;
  requiresDomainVerified?: boolean;
}[] = [
  { path: "/console/organization", label: "Organization" },
  { path: "/console/logs", label: "Logs" },
  { path: "/console/members", label: "Members", permission: "widgets:users-table:manage" },
  { path: "/console/sso", label: "SSO", permission: "widgets:sso:manage", requiresDomainVerified: true },
  { path: "/console/api-keys", label: "API Keys", permission: "widgets:api-keys:manage" },
  { path: "/console/profile", label: "Profile" },
  // Billing tab — page exists at /console/billing but isn't linked yet.
  // Uncomment once the upgrade flow is rolled out to all admins.
  // { path: "/console/billing", label: "Billing", permission: "l4:admin" },
];

function isValidRedirectUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    // Editor callback (our extension only)
    if (editorScheme(parsed)) {
      return parsed.hostname === "legalese.l4-vscode";
    }
    // HTTPS links to our own domains only
    if (parsed.protocol === "https:") {
      const host = parsed.hostname;
      return (
        host === "legalese.com" ||
        host === "legalese.cloud" ||
        host.endsWith(".legalese.com") ||
        host.endsWith(".legalese.cloud")
      );
    }
    return false;
  } catch {
    return false;
  }
}

function getAppLabel(url: string): string {
  try {
    const scheme = new URL(url).protocol.replace(":", "");
    return EDITOR_NAMES[scheme] ?? scheme;
  } catch {
    return "application";
  }
}

/** A finished editor sign-in link from the proxy: our extension's callback
 *  carrying a hand-off code, never a token. */
function isValidHandoffUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      !!editorScheme(parsed) &&
      parsed.hostname === "legalese.l4-vscode" &&
      (parsed.searchParams.get("code") ?? "").startsWith("h1.") &&
      !parsed.searchParams.has("token")
    );
  } catch {
    return false;
  }
}

export function ConsoleNav({ children }: { children: React.ReactNode }) {
  const { session, loading, onLogout } = useConsole();
  const pathname = usePathname();
  // Resolve pending redirect synchronously on first render so it's
  // available before any useEffect fires. Check the URL first (initial
  // load from proxy), then fall back to sessionStorage (after re-login).
  const [redirected, setRedirected] = useState(false);
  const [pendingRedirect] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const urlParam = new URL(window.location.href).searchParams.get("redirect_to");
    if (urlParam && isValidRedirectUrl(urlParam)) return urlParam;
    const stored = sessionStorage.getItem(REDIRECT_TO_KEY);
    if (stored && isValidRedirectUrl(stored)) return stored;
    if (stored) sessionStorage.removeItem(REDIRECT_TO_KEY);
    return null;
  });
  // The editor's PKCE challenge, when it sent one with redirect_to.
  const [pendingChallenge] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const url = new URL(window.location.href);
    if (url.searchParams.get("redirect_to")) {
      const c = url.searchParams.get("code_challenge");
      return isS256Challenge(c) ? c : null;
    }
    const stored = sessionStorage.getItem(REDIRECT_CHALLENGE_KEY);
    return isS256Challenge(stored) ? stored : null;
  });
  // A finished editor sign-in, back from the proxy: offer to open it.
  const [handoffUrl] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const param = new URL(window.location.href).searchParams.get("handoff_to");
    return param && isValidHandoffUrl(param) ? param : null;
  });
  const [handedOff, setHandedOff] = useState(false);
  const [handoffError, setHandoffError] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <svg
          className="animate-spin h-8 w-8 text-gray-400"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
          />
        </svg>
      </div>
    );
  }

  const CHEVRON = <svg width="15" height="15" viewBox="0 0 15 15" fill="none" xmlns="http://www.w3.org/2000/svg" className="inline"><path d="M8.21192 3.09155C8.40164 2.95736 8.66555 2.96958 8.8418 3.13452C9.01806 3.29976 9.04853 3.56338 8.92676 3.76148L8.86524 3.84155L5.43555 7.49976L8.86524 11.158L8.92676 11.238C9.04853 11.4361 9.01806 11.6998 8.8418 11.865C8.66555 12.0299 8.40164 12.0422 8.21192 11.908L8.13477 11.8416L4.38477 7.84155C4.20487 7.64932 4.20487 7.35019 4.38477 7.15796L8.13477 3.15796L8.21192 3.09155Z" fill="currentColor"></path></svg>

  // Editor sign-in finished: the proxy sent the browser back with the
  // editor's link. Browsers only open an editor scheme on a click, so the
  // console offers the button. The link carries a one-time code that only
  // the editor that started the sign-in can redeem.
  if (handoffUrl) {
    const appLabel = getAppLabel(handoffUrl);
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-6">
        <div className="bg-white rounded-lg border border-gray-200 p-8 max-w-md w-full text-center space-y-6">
          <div>
            <h1 className="text-xl font-bold font-merriweather mb-2">
              {handedOff ? `Signing in to ${appLabel} ...` : `Sign in to ${appLabel}`}
            </h1>
            {handedOff ? (
              <p className="text-gray-600 text-sm">You can close this window now.</p>
            ) : (
              <>
                {session?.organization ? (
                  <p className="text-gray-600 text-sm">{session.organization.name}</p>
                ) : null}
                {session ? <p className="text-gray-500 text-sm">{session.user.email}</p> : null}
              </>
            )}
          </div>
          {!handedOff && (
            <button
              onClick={() => {
                setHandedOff(true);
                window.location.href = handoffUrl;
              }}
              className="w-full inline-flex items-center justify-center px-6 py-3 bg-accent text-white font-medium rounded-lg hover:bg-accent-hover transition-colors"
            >
              Continue
            </button>
          )}
        </div>
        <button
          onClick={() => {
            window.location.href = "/console";
          }}
          className="text-sm font-merriweather text-gray-400 hover:text-gray-600 transition-colors"
        >
          {CHEVRON} Back to console
        </button>
      </div>
    );
  }

  // Pending redirect — show redirect UI instead of normal console.
  // We gate this on having a session: if there's no session yet (e.g.
  // cold visit from VS Code, or after switch-account sends the user
  // through logout) we fall through to the regular logged-out landing
  // page, which has its own "Sign in to continue" link.
  if (pendingRedirect && session && session.organizationId) {
    const appLabel = getAppLabel(pendingRedirect);
    const isEditor = (() => {
      try {
        return !!editorScheme(new URL(pendingRedirect));
      } catch {
        return false;
      }
    })();

    function handleContinue() {
      sessionStorage.removeItem(REDIRECT_TO_KEY);
      sessionStorage.removeItem(REDIRECT_CHALLENGE_KEY);
      setHandoffError(null);

      // The editor sent a PKCE challenge: ask the proxy for its link with a
      // one-time code bound to that challenge (POST /auth/handoff), so this
      // session's token never goes into the editor link. An older proxy
      // without the endpoint gets the legacy hand-off below.
      if (pendingChallenge) {
        const target = new URL(pendingRedirect!);
        target.searchParams.delete("token");
        void (async () => {
          try {
            const res = await fetch(`${AUTH_API_URL}/auth/handoff`, {
              method: "POST",
              headers: { "Content-Type": "application/json", ...authHeaders() },
              body: JSON.stringify({
                return_to: target.toString(),
                code_challenge: pendingChallenge,
              }),
            });
            if (res.ok) {
              const body = (await res.json()) as {
                redirect_to?: string;
                token?: string;
              };
              // The session was refreshed on the way: keep the rotated one.
              if (body.token) localStorage.setItem(SESSION_TOKEN_KEY, body.token);
              if (body.redirect_to) {
                setRedirected(true);
                window.location.href = body.redirect_to;
                setTimeout(() => { window.close(); }, 30_000);
                return;
              }
            } else if (res.status === 401) {
              handleUnauthorized();
              return;
            } else if (res.status === 404) {
              legacyContinue();
              return;
            }
            setHandoffError(`Couldn't sign in to ${appLabel}. Please try again.`);
          } catch {
            setHandoffError("Couldn't reach Legalese Cloud. Please try again.");
          }
        })();
        return;
      }

      legacyContinue();
    }

    // Legacy hand-off (editors without a challenge, or a proxy without
    // /auth/handoff): forward this console's session in the editor link.
    function legacyContinue() {
      const url = new URL(pendingRedirect!);
      // Always write the live localStorage token, even if the URL
      // already carries one. pendingRedirect may be a URL that was
      // captured before a switch-account — its embedded token would
      // be stale. console-shell strips the token from redirect_to
      // when it first stores it, but re-overwriting here is a cheap
      // defensive belt-and-braces.
      const token = localStorage.getItem(SESSION_TOKEN_KEY);
      if (token) {
        url.searchParams.set("token", token);
      } else {
        url.searchParams.delete("token");
      }

      setRedirected(true);
      window.location.href = url.toString();
      setTimeout(() => { window.close(); }, 30_000);
    }

    // Switch account is just a sign-out: delegate to the same handler
    // the header uses so the browser navigates through /auth/logout and
    // AuthKit's own logout, landing on the logged-out console. From
    // there the user clicks "Sign in to continue" to pick a new
    // account. redirect_to stays in sessionStorage across the round
    // trip so the new sign-in returns them to the Continue screen.
    const handleSwitchAccount = onLogout;


    if (redirected) {
      return (
        <div className="flex flex-col items-center justify-center py-24 gap-6">
          <div className="bg-white rounded-lg border border-gray-200 p-8 max-w-md w-full text-center space-y-6">
            <div>
              <h1 className="text-xl font-bold font-merriweather mb-2">
                {isEditor ? `Signing in to ${appLabel} ...` : "Redirecting you now ..."}
              </h1>
              <p className="text-gray-600 text-sm">
                {isEditor ? "You can close this window now." : "Just a moment, please."}
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              window.location.href = "/console";
            }}
            className="text-sm font-merriweather text-gray-400 hover:text-gray-600 transition-colors"
          >
            {CHEVRON} Back to console
        </button>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center py-24 gap-6">
        <div className="bg-white rounded-lg border border-gray-200 p-8 max-w-md w-full text-center space-y-6">
          <div>
            <h1 className="text-xl font-bold font-merriweather mb-2">
              Sign in {isEditor ? `to ${appLabel}` : "and redirect"}
            </h1>
            {session.organization ? (
              <p className="text-gray-600 text-sm">
                {session.organization.name}
              </p>
            ) : null}
            <p className="text-gray-500 text-sm">{session.user.email}</p>
          </div>
          <div className="space-y-1">
            <button
              onClick={handleContinue}
              className="w-full inline-flex items-center justify-center px-6 py-3 bg-accent text-white font-medium rounded-lg hover:bg-accent-hover transition-colors"
            >
              Continue
            </button>
            {handoffError ? (
              <p className="text-sm text-red-600">{handoffError}</p>
            ) : null}
            {!isEditor && (
              <p className="text-xs text-gray-400 break-all">
                Redirect to{" "}
                <span className="text-gray-500">
                  {(() => {
                    try {
                      const u = new URL(pendingRedirect!);
                      return u.origin + u.pathname;
                    } catch {
                      return pendingRedirect;
                    }
                  })()}
                </span>
              </p>
            )}
          </div>
          <button
            onClick={handleSwitchAccount}
            className="text-sm text-accent hover:text-accent-hover transition-colors"
          >
            Switch account
          </button>
        </div>
        <button
          onClick={() => {
            sessionStorage.removeItem(REDIRECT_TO_KEY);
            sessionStorage.removeItem(REDIRECT_CHALLENGE_KEY);
            window.location.href = "/console";
          }}
          className="text-sm font-merriweather text-gray-400 hover:text-gray-600 transition-colors"
        >
          {CHEVRON} Back to console
        </button>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-6">
        <h1 className="text-2xl font-bold font-merriweather">
          Legalese Cloud Console
        </h1>
        <p className="text-gray-600 text-center max-w-md">
          Check deployment activity, control your organization settings, manage team members, and API access.
        </p>
        <button
          onClick={() => void startLogin(window.location.href)}
          className="inline-flex items-center px-6 py-3 bg-accent text-white font-medium rounded-lg hover:bg-accent-hover transition-colors"
        >
          Sign in to continue
        </button>
      </div>
    );
  }

  if (!session.organizationId && pathname !== ONBOARDING_PATH) {
    return <ForwardToOnboarding />;
  }

  const permissions = session.permissions ?? [];

  return (
    <div>
      {/* Tabs — only shown when user has an org context */}
      {session.organizationId && pathname !== ONBOARDING_PATH ? (
        <>
          <div className="overflow-x-auto -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 pr-8">
            <nav className="flex whitespace-nowrap">
              {TABS.filter((tab) =>
                (!tab.permission || permissions.includes(tab.permission)) &&
                (!tab.requiresDomainVerified || session.domainVerified)
              ).map((tab) => {
                const isActive =
                  pathname === tab.path ||
                  (tab.path === "/console/organization" && pathname === "/console");
                return (
                  <Link
                    key={tab.path}
                    href={tab.path}
                    className={`pb-3 mr-4 text-sm font-medium border-b-2 transition-colors ${
                      isActive
                        ? "border-accent text-accent"
                        : "border-transparent text-gray-500 hover:text-gray-700"
                    }`}
                  >
                    {tab.label}
                  </Link>
                );
              })}
            </nav>
          </div>
          <div className="bg-white p-6 min-h-[400px] -mx-4 sm:-mx-6 lg:mx-0">
            {children}
          </div>
        </>
      ) : (
        <div className="p-6 min-h-[400px] -mx-4 sm:-mx-6 lg:mx-0">
          {children}
        </div>
      )}
    </div>
  );
}
