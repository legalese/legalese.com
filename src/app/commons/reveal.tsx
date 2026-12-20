"use client";

import { useState } from "react";

/** A row of links ending in one, `label`, that opens a box underneath
 *  with `children`. */
export function Reveal({
  id,
  label,
  links,
  children,
}: {
  id: string;
  label: string;
  links?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-[15px] font-semibold">
        {links}
        <button
          type="button"
          className="cmn-link"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
        >
          {label} {open ? "↓" : "→"}
        </button>
      </div>
      {open && (
        <div id={id} className="cmn-reveal">
          {children}
        </div>
      )}
    </>
  );
}

