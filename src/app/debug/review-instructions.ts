// What the page tells Legalese AI about a review, ahead of the reader's
// own words in the first message. The trail hides it (see parseMessage).

/** The Legalese Commons MCP server, attached when the reader ticks it. */
export const COMMONS_MCP = { name: "commons", url: "https://commons.utility.workers.dev/" };

export function reviewInstructions({ commons, path }: { commons: boolean; path: string }): string {
  return [
    `Review the attached draft, ${path} in your files, by encoding it in L4, and find its gaps and inconsistencies, weighed by what the user says below about their side and purpose.`,
    "Give it back as the same Word document: fixes as tracked changes, commentary as comments.",
    "The user follows a page that shows only your latest paragraph and the document, so write short plain sentences, and put open questions in comments instead of asking.",
    "Later messages may start with lines like [Reply to comment 3 …] or [Resolved comment 5 …]: answer in that comment's thread, and treat a resolved point as settled and keep it resolved in your next version.",
    ...(commons
      ? ["Legalese Commons is connected: where it has encoded the law the draft relies on, check the draft against those encodings."]
      : []),
    "The draft is confidential: search for the law it relies on, never for anything from the deal.",
  ].join(" ");
}
