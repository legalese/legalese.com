"use client";

import { useEffect, useState } from "react";
import { useConsole } from "../console-context";
import { OrgSetup } from "../org-setup";
import { onboardingReturnTo } from "../forward-to-onboarding";

/**
 * Where an account without an organization lands from any page that needs
 * one: it asks them to join their team or create an organization, then
 * sends them back to that page.
 */
export default function OnboardingPage() {
  const { session } = useConsole();
  const [returnTo, setReturnTo] = useState("/console");
  useEffect(() => {
    setReturnTo(onboardingReturnTo(new URLSearchParams(window.location.search).get("return_to")));
  }, []);

  return (
    <div className="flex flex-col items-center justify-center py-24 gap-6 text-center">
      {session && !session.organizationId && (
        <>
          <h1 className="text-2xl font-bold font-merriweather">
            Join your team on Legalese
          </h1>
          <p className="text-gray-600 max-w-md">
            Legalese Cloud organizes your work around your organization or project. Contact your administrator for an invite, or create a new organization now if you want to start fresh.
          </p>
        </>
      )}
      <OrgSetup returnTo={returnTo} />
    </div>
  );
}
