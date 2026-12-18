import type { Metadata } from "next";
import { getExternalLinkBySlug } from "@/lib/api";
import { ConsoleShell } from "../console/console-shell";
import { DebugClient } from "./debug-client";

// Unlisted for now: no link to this page from the site, and kept out of
// search results.
export const metadata: Metadata = {
  title: "Debug a draft (beta) | Legalese",
  description:
    "Legalese AI finds the gaps and inconsistencies in your legal draft and gives it back with tracked changes and comments.",
  robots: { index: false, follow: false },
};

export default function DebugPage() {
  const discordUrl = getExternalLinkBySlug("discord")?.url ?? null;
  return (
    <ConsoleShell wide>
      <DebugClient discordUrl={discordUrl} />
    </ConsoleShell>
  );
}
