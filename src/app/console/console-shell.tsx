"use client";

import { useEffect, useState } from "react";
import "@radix-ui/themes/styles.css";
import "@workos-inc/widgets/styles.css";
import { WorkOsWidgets } from "@workos-inc/widgets";
import { AUTH_API_URL } from "@/lib/constants";
import { ConsoleContext, type ConsoleSession } from "./console-context";
import { ConsoleHeader } from "./console-header";
import {
  authHeaders,
  SESSION_TOKEN_KEY,
  REDIRECT_TO_KEY,
  REDIRECT_CHALLENGE_KEY,
} from "./console-utils";
import { completeLogin, isS256Challenge } from "@/lib/auth-login";

export function ConsoleShell({
  children,
  wide = false,
}: {
  children: React.ReactNode;
  /** The page lays itself out across the whole width under the header. */
  wide?: boolean;
}) {
  const [session, setSession] = useState<ConsoleSession | null>(null);
  const [loading, setLoading] = useState(true);

  // Capture ?token= and ?redirect_to= from query string on mount, then
  // verify the session. The bearer is kept in localStorage so it's
  // shared across tabs. Cross-domain cookies between legalese.github.io
  // and legalese.cloud don't work, so the Bearer header is the only
  // auth signal — the URL ?token= is the authoritative source for a
  // fresh login and must not be overwritten by the /auth/session
  // response (which previously clobbered the new token after
  // switch-account and left "Continue" forwarding the old session).
  useEffect(() => {
    const url = new URL(window.location.href);
    let dirty = false;

    const redirectTo = url.searchParams.get("redirect_to");
    if (redirectTo) {
      // Strip any ?token= baked into the redirect target before we
      // persist it. The /auth/callback handler embeds the session
      // token inside custom-protocol redirect URLs (vscode://…) so
      // the native app can read it, but that token captures the
      // account at *login time*. If we stashed it verbatim into
      // sessionStorage and the user later switched accounts, Continue
      // would forward the stale token from the stored string instead
      // of the current one in localStorage. Normalize at storage time.
      let cleaned = redirectTo;
      try {
        const parsed = new URL(redirectTo);
        parsed.searchParams.delete("token");
        cleaned = parsed.toString();
      } catch {
        // non-URL string — store as-is
      }
      sessionStorage.setItem(REDIRECT_TO_KEY, cleaned);
      url.searchParams.delete("redirect_to");
      // An editor that sent a PKCE challenge gets its own sign-in on
      // Continue instead of a copy of this console's session.
      const challenge = url.searchParams.get("code_challenge");
      const method = url.searchParams.get("code_challenge_method") ?? "S256";
      if (isS256Challenge(challenge) && method === "S256") {
        sessionStorage.setItem(REDIRECT_CHALLENGE_KEY, challenge);
      } else {
        sessionStorage.removeItem(REDIRECT_CHALLENGE_KEY);
      }
      url.searchParams.delete("code_challenge");
      url.searchParams.delete("code_challenge_method");
      dirty = true;
    }

    // ConsoleNav reads ?handoff_to= on its first render; drop it from the
    // address bar so a reload doesn't offer the used link again.
    if (url.searchParams.has("handoff_to")) {
      url.searchParams.delete("handoff_to");
      dirty = true;
    }

    // The console's own sign-in comes back with a code (lib/auth-login.ts).
    const codeFromUrl = url.searchParams.get("code");
    if (codeFromUrl) {
      url.searchParams.delete("code");
      dirty = true;
    }

    // Legacy sign-in: the proxy hands the session token in the URL.
    const tokenFromUrl = url.searchParams.get("token");
    if (tokenFromUrl) {
      localStorage.setItem(SESSION_TOKEN_KEY, tokenFromUrl);
      url.searchParams.delete("token");
      dirty = true;
    }

    if (dirty) {
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }

    (codeFromUrl ? completeLogin(codeFromUrl) : Promise.resolve(null))
      .then((tokenFromCode) => {
        if (tokenFromCode) localStorage.setItem(SESSION_TOKEN_KEY, tokenFromCode);
        return !!tokenFromUrl || !!tokenFromCode;
      })
      .then((hasUrlToken) => loadSession(hasUrlToken));

    function loadSession(hasUrlToken: boolean) {
      fetch(`${AUTH_API_URL}/auth/session`, {
        credentials: "include",
        headers: authHeaders(),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.authenticated) {
            // A session outside any organization comes without permissions.
            setSession({ ...data, permissions: Array.isArray(data.permissions) ? data.permissions : [] });
            // Only populate localStorage from the session response when we
            // did NOT just capture a URL token. The URL token represents
            // an explicit, up-to-date login and must win over whatever the
            // server derived from cookies.
            if (data.token && !hasUrlToken) {
              localStorage.setItem(SESSION_TOKEN_KEY, data.token);
            }
          } else if (!hasUrlToken) {
            // Server says this session is invalid — clear the stale
            // localStorage token so stale credentials don't linger. Skip
            // this when we just received a fresh URL token so a transient
            // server error can't wipe a valid new login.
            localStorage.removeItem(SESSION_TOKEN_KEY);
          }
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, []);

  function handleLogout() {
    localStorage.removeItem(SESSION_TOKEN_KEY);
    window.location.href = `${AUTH_API_URL}/auth/logout`;
  }

  return (
    <WorkOsWidgets
      theme={{ accentColor: "crimson", radius: "small" }}
      style={{ "--heading-font-family": "var(--font-merriweather)" } as React.CSSProperties}
    >
      <ConsoleContext.Provider
        value={{ session, loading, onLogout: handleLogout }}
      >
        <div className="min-h-screen bg-gray-50">
          <ConsoleHeader />
          {wide ? (
            <main>{children}</main>
          ) : (
            <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
              {children}
            </main>
          )}
        </div>
      </ConsoleContext.Provider>
    </WorkOsWidgets>
  );
}
