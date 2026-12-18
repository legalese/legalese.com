"use client";

import { lazy, Suspense, type ReactNode } from "react";

/** What the page can ask of the shown document. */
export interface DocHandle {
  /** The document as a Word file, with the reader's edits; null when the
   *  editor couldn't write it. */
  save(): Promise<ArrayBuffer | null>;
}

export interface DocViewProps {
  /** The Word file. The editor gets its own copy. */
  bytes: ArrayBuffer;
  /** The reader: the author of their tracked changes and replies. */
  author: string;
  /** The editor is ready, or gone (null). */
  onHandle: (handle: DocHandle | null) => void;
  /** The reader changed the document. */
  onEdit: () => void;
  onError: (message: string) => void;
  /** Shown while the editor loads and lays out the document. */
  loading: ReactNode;
}

// The editor is about 1.3 MB gzipped: it loads when the first document
// is shown, and not before.
const FolioView = lazy(() => import("./folio-view"));

/** The document, in an editor where the reader's edits are tracked
 *  changes under their name. */
export function DocView(props: DocViewProps) {
  return (
    <Suspense fallback={props.loading}>
      <FolioView {...props} />
    </Suspense>
  );
}
