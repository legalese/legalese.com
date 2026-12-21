"use client";

// folio's editor (@stll/folio-react), loaded on demand by doc-view.tsx.

import "@stll/folio-react/editor.css";
import { removeReviewHistory } from "@stll/folio-core/docx";
import enMessages from "@stll/folio-core/i18n/messages/en";
import { DocxEditor, type DocxEditorRef } from "@stll/folio-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { IntlProvider } from "use-intl";
import type { DocViewProps } from "./doc-view";

/** A zoom at which a Letter page, folio's comment column and its outline
 *  rail fit in `width`, so comments sit beside the text rather than in a
 *  drawer. The reader can zoom from there. */
function fittingZoom(width: number): number {
  const page = 816;
  const besideThePage = 40 + 304 + 32 + 8;
  const zoom = (width - besideThePage) / page;
  return Math.min(1, Math.max(0.5, Math.floor(zoom * 20) / 20));
}

export default function FolioView({ bytes, author, onHandle, onEdit, onError, loading }: DocViewProps) {
  const ref = useRef<DocxEditorRef>(null);
  const host = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  useLayoutEffect(() => setZoom(fittingZoom(host.current?.clientWidth ?? 0)), []);

  // The pane opens with a transition and the window can change: the zoom
  // follows the width until the reader picks one.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let auto: number | null = null;
    const observer = new ResizeObserver(() => {
      const editor = ref.current;
      if (!editor) return;
      if (auto !== null && Math.abs(editor.getZoom() - auto) > 0.001) {
        observer.disconnect();
        return;
      }
      auto = fittingZoom(el.clientWidth);
      if (Math.abs(editor.getZoom() - auto) > 0.001) editor.setZoom(auto);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // The editor may keep or hand on the buffer it is given; the page keeps
  // its own to download the version as Legalese AI wrote it.
  const buffer = useMemo(() => bytes.slice(0), [bytes]);

  useEffect(() => {
    onHandle({
      save: async () => {
        const saved = await ref.current?.save();
        return saved ? await removeReviewHistory(saved) : null;
      },
    });
    return () => onHandle(null);
  }, [onHandle]);

  return (
    <div ref={host} className="folio-host">
      {zoom !== null && (
        <IntlProvider locale="en" messages={enMessages} timeZone="UTC">
          <DocxEditor
            ref={ref}
            accessibleName="The reviewed document"
            documentBuffer={buffer}
            author={author}
            mode="suggesting"
            initialZoom={zoom}
            onChange={onEdit}
            onError={(err) => onError(err.message)}
            loadingIndicator={loading}
            showPrintButton={false}
          />
        </IntlProvider>
      )}
    </div>
  );
}
