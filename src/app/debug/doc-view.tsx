"use client";

// Placeholder until the document renderer is built.

/** A comment in the shown document. */
export interface CommentRef {
  /** The comment's `w:id`. */
  id: string;
  clause?: string;
  label: string;
  /** Resolved in the file itself (`w15:done`). */
  done?: boolean;
}

export function DocView(_props: {
  bytes: ArrayBuffer;
  name: string;
  /** The reader's changes on top of the file: comment id → resolved. */
  edits: Readonly<Record<string, boolean>>;
  /** Every comment in the file, each time a new file is shown. */
  onComments: (comments: CommentRef[]) => void;
  onReply: (c: CommentRef) => void;
  onResolve: (c: CommentRef, resolved: boolean) => void;
}) {
  return null;
}
