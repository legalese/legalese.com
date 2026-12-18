// What the page tells Legalese AI about a review, ahead of the reader's
// own words in the first message. The trail hides it (see parseMessage).

/** The Legalese Commons MCP server, attached when the reader ticks it. */
export const COMMONS_MCP = { name: "commons", url: "https://commons.utility.workers.dev/" };

/** A file attached with the draft as context; a Word file is in `data/` too. */
export interface ContextFile {
  name: string;
  path?: string;
}

export function reviewInstructions({
  commons,
  path,
  context = [],
}: {
  commons: boolean;
  path: string;
  context?: ContextFile[];
}): string {
  return [
    `Review the attached draft, ${path} in your files, by encoding it in L4, and find its gaps and inconsistencies, weighed by what the user says below about their side and purpose.`,
    `When you find L4 files that bear on the draft, in the user's deployed rules${commons ? " or in Legalese Commons" : ""}, copy them into your files and work from those copies.`,
    ...(context.length > 0
      ? [
          `The other attachments are context for the review; leave them unchanged: ${context
            .map((c) => (c.path ? `${c.name} (${c.path} in your files)` : c.name))
            .join(", ")}.`,
        ]
      : []),
    "Give it back as the same Word document: fixes as tracked changes, commentary as comments.",
    "Write the comments for the lawyers who will read the document: in legal language, about what the text says and its effect on the parties, not about L4, code or your tools.",
    "The user follows a page that shows only your latest paragraph and the document, so write short plain sentences, and put open questions in comments instead of asking.",
    "The user can edit the document on the page; their next message then starts with [Edited document: <path>], a file with their tracked changes, replies and resolved comments: work from that file from then on, answer their replies in the comment threads, and treat a resolved point as settled.",
    ...(commons
      ? ["Legalese Commons is connected: where it has encoded the law the draft relies on, check the draft against those encodings."]
      : []),
    `The draft${context.length > 0 ? " and its attachments are" : " is"} confidential: search for the law it relies on, never for anything from the deal.`,
  ].join(" ");
}
