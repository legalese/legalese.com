"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { SectionSpinner } from "./section-spinner";

/** Where a signed-in account without an organization joins or creates one. */
export const ONBOARDING_PATH = "/console/onboarding";

/**
 * The page to come back to once the account has an organization, from
 * onboarding's `?return_to=`: a path on this site, never onboarding itself.
 */
export function onboardingReturnTo(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/console";
  }
  const path = raw.split(/[?#]/)[0];
  if (path === ONBOARDING_PATH || path.startsWith(`${ONBOARDING_PATH}/`)) return "/console";
  return raw;
}

/**
 * Shown in place of a page that needs an organization when the account has
 * none: sends the user to onboarding, which brings them back here once they
 * have one.
 */
export function ForwardToOnboarding() {
  const router = useRouter();
  useEffect(() => {
    const here = window.location.pathname + window.location.search;
    router.replace(`${ONBOARDING_PATH}?return_to=${encodeURIComponent(here)}`);
  }, [router]);
  return (
    <div className="flex items-center justify-center py-24" role="status" aria-label="Loading">
      <SectionSpinner size={40} />
    </div>
  );
}
