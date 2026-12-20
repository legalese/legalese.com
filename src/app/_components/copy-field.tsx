"use client";

import { useState } from "react";

/** A value to copy, such as a URL or a command: read-only, selected on
 *  focus, with a Copy button (`icon`: a gray copy icon instead of the word;
 *  `translucent`: a see-through white, for use over a picture). */
export function CopyField({
  value,
  id,
  label,
  icon,
  translucent,
}: {
  value: string;
  id?: string;
  label?: string;
  icon?: boolean;
  translucent?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const border = translucent ? "border-gray-300/50" : "border-gray-300";
  const copy = () => {
    navigator.clipboard.writeText(value).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      },
      () => {}
    );
  };
  return (
    <div
      className={`flex overflow-hidden rounded-[10px] border-[1.5px] ${border} focus-within:border-accent ${
        translucent ? "bg-white/50 backdrop-blur-[2px]" : "bg-white"
      }`}
    >
      <input
        id={id}
        aria-label={label}
        readOnly
        value={value}
        spellCheck={false}
        onFocus={(e) => e.currentTarget.select()}
        className="min-w-0 flex-1 bg-transparent px-3 py-2 font-mono text-sm text-gray-900 outline-none"
      />
      {icon ? (
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? "Copied" : "Copy"}
          title={copied ? "Copied" : "Copy"}
          className={`border-l-[1.5px] ${border} px-3 text-gray-500 hover:bg-white/60 hover:text-gray-900`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {copied ? (
              <path d="M20 6 9 17l-5-5" />
            ) : (
              <>
                <rect x="9" y="9" width="13" height="13" rx="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </>
            )}
          </svg>
        </button>
      ) : (
        <button
          type="button"
          onClick={copy}
          className="border-l-[1.5px] border-gray-300 bg-white px-4 text-sm font-semibold text-accent hover:bg-pink-50"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      )}
    </div>
  );
}
