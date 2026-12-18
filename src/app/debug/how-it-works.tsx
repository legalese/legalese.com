"use client";

// The "how it works" slideshow on the /debug start page: five steps, each
// with a small animated drawing. It moves on every 5 s, pauses while the
// pointer is over it, and stops once the user turns a slide themselves.

import { useEffect, useRef, useState, type CSSProperties } from "react";

const ADVANCE_MS = 5000;

const STEPS: { title: string; text: string }[] = [
  {
    title: "Upload your draft",
    text: "Add a Word draft and tell us what matters: your side of the deal, what it’s for, and what worries you.",
  },
  {
    title: "We read every clause",
    text: "Legalese AI reads the draft clause by clause, and keeps track of every clause number, defined term and cross-reference.",
  },
  {
    title: "We write the rules down as logic",
    text: "We build an ontology of your document as an anchor. Every rule becomes precise logic in L4, exactly as the text says it.",
  },
  {
    title: "We test it like software",
    text: "Then we test that logic the way engineers test code, for rules that contradict each other, gaps, and clauses that can never apply. If you like, against the law it relies on, too.",
  },
  {
    title: "You get your draft back, marked up",
    text: "Every finding comes back in your own document, as tracked changes and comments. Accept or reject them in Word.",
  },
];

const ART = [
  // Upload your draft
  (
    <svg viewBox="0 0 280 180" aria-hidden="true">
        <g className="s1-spark" style={{"--d": ".9s"} as CSSProperties}><path d="M64 64l3-9 3 9 9 3-9 3-3 9-3-9-9-3z" fill="#c8376a" opacity=".75"/></g>
        <g className="s1-spark" style={{"--d": "1.05s"} as CSSProperties}><path d="M210 48l2-6 2 6 6 2-6 2-2 6-2-6-6-2z" fill="#9ca3af"/></g>
        <g className="s1-spark" style={{"--d": "1.2s"} as CSSProperties}><path d="M216 108l2.5-7 2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5z" fill="#c8376a" opacity=".55"/></g>
        <g className="s1-doc">
          <path d="M114 42h40l16 16v78a6 6 0 0 1-6 6h-50a6 6 0 0 1-6-6V48a6 6 0 0 1 6-6z" fill="#fff" stroke="#9ca3af" strokeWidth="2"/>
          <path d="M154 42v10a6 6 0 0 0 6 6h10" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinejoin="round"/>
          <rect x="118" y="66" width="36" height="4" rx="2" fill="#e5e7eb"/><rect x="118" y="76" width="44" height="4" rx="2" fill="#e5e7eb"/><rect x="118" y="86" width="30" height="4" rx="2" fill="#e5e7eb"/>
          <g className="blink"><ellipse cx="130" cy="106" rx="3" ry="3.6" fill="#374151"/><ellipse cx="150" cy="106" rx="3" ry="3.6" fill="#374151"/></g>
          <circle cx="123" cy="114" r="3.5" fill="#fbe7ef"/><circle cx="157" cy="114" r="3.5" fill="#fbe7ef"/>
          <path d="M134 114q6 5 12 0" fill="none" stroke="#374151" strokeWidth="2" strokeLinecap="round"/>
        </g>
        <path d="M88 138h104v10a8 8 0 0 1-8 8H96a8 8 0 0 1-8-8z" fill="#fbe7ef"/>
        <path d="M86 126v22a8 8 0 0 0 8 8h92a8 8 0 0 0 8-8v-22" fill="none" stroke="#c8376a" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
  ),
  // We read every clause
  (
    <svg viewBox="0 0 280 180" aria-hidden="true">
        <rect x="30" y="18" width="120" height="144" rx="8" fill="#fff" stroke="#d1d5db" strokeWidth="2"/>
        <rect className="s2-hl" style={{"--d": "0.1s"} as CSSProperties} x="38" y="33" width="104" height="16" rx="4" fill="#fbe7ef"/><rect className="s2-hl" style={{"--d": "1.0s"} as CSSProperties} x="38" y="57" width="104" height="16" rx="4" fill="#fbe7ef"/><rect className="s2-hl" style={{"--d": "1.9s"} as CSSProperties} x="38" y="81" width="104" height="16" rx="4" fill="#fbe7ef"/><rect className="s2-hl" style={{"--d": "2.8s"} as CSSProperties} x="38" y="105" width="104" height="16" rx="4" fill="#fbe7ef"/><rect className="s2-hl" style={{"--d": "3.7s"} as CSSProperties} x="38" y="129" width="104" height="16" rx="4" fill="#fbe7ef"/>
        <text x="40" y="44" fontFamily="Inter,sans-serif" fontSize="9.5" fill="#6b7280">1.</text><rect x="64" y="38" width="62" height="5" rx="2.5" fill="#d1d5db"/><text x="40" y="68" fontFamily="Inter,sans-serif" fontSize="9.5" fill="#6b7280">1.1</text><rect x="64" y="62" width="54" height="5" rx="2.5" fill="#d1d5db"/><text x="40" y="92" fontFamily="Inter,sans-serif" fontSize="9.5" fill="#6b7280">1.2</text><rect x="64" y="86" width="70" height="5" rx="2.5" fill="#d1d5db"/><text x="40" y="116" fontFamily="Inter,sans-serif" fontSize="9.5" fill="#6b7280">2.</text><rect x="64" y="110" width="48" height="5" rx="2.5" fill="#d1d5db"/><text x="40" y="140" fontFamily="Inter,sans-serif" fontSize="9.5" fill="#6b7280">2.1</text><rect x="64" y="134" width="60" height="5" rx="2.5" fill="#d1d5db"/>
        <g className="s2-mag"><circle cx="124" cy="41" r="14" fill="#fff" fillOpacity=".35" stroke="#c8376a" strokeWidth="3.5"/><path d="M134 51l10 10" stroke="#c8376a" strokeWidth="5" strokeLinecap="round"/></g>
        <g className="s2-chip" style={{"--d": "1.0s"} as CSSProperties}><rect x="172" y="36" width="96" height="26" rx="13" fill="#fff" stroke="#e5e7eb" strokeWidth="1.5"/><circle cx="185" cy="49" r="3.5" fill="#c8376a"/><text x="195" y="53" fontFamily="Inter,sans-serif" fontSize="11.5" fill="#374151">Clause 2.2</text></g><g className="s2-chip" style={{"--d": "1.9s"} as CSSProperties}><rect x="172" y="77" width="96" height="26" rx="13" fill="#fff" stroke="#e5e7eb" strokeWidth="1.5"/><circle cx="185" cy="90" r="3.5" fill="#c8376a"/><text x="195" y="94" fontFamily="Inter,sans-serif" fontSize="11.5" fill="#374151">“Fees”</text></g><g className="s2-chip" style={{"--d": "2.8s"} as CSSProperties}><rect x="172" y="118" width="96" height="26" rx="13" fill="#fff" stroke="#e5e7eb" strokeWidth="1.5"/><circle cx="185" cy="131" r="3.5" fill="#c8376a"/><text x="195" y="135" fontFamily="Inter,sans-serif" fontSize="11.5" fill="#374151">→ clause 5.3</text></g>
      </svg>
  ),
  // We write the rules down as logic
  (
    <svg viewBox="0 0 280 180" aria-hidden="true">
        <rect x="20" y="38" width="82" height="104" rx="8" fill="#fff" stroke="#d1d5db" strokeWidth="2"/>
        <rect x="30" y="58" width="54" height="5" rx="2.5" fill="#fbe7ef"/><rect x="30" y="74" width="46" height="5" rx="2.5" fill="#d1d5db"/><rect x="30" y="90" width="58" height="5" rx="2.5" fill="#fbe7ef"/><rect x="30" y="106" width="40" height="5" rx="2.5" fill="#d1d5db"/><rect x="30" y="122" width="50" height="5" rx="2.5" fill="#d1d5db"/>
        <path className="s3-flow" d="M104 60C126 60 128 52 150 52" fill="none" stroke="#c8376a" strokeWidth="2" strokeDasharray="2 5" strokeLinecap="round"/>
        <path className="s3-flow" d="M104 92C126 92 128 124 150 124" fill="none" stroke="#c8376a" strokeWidth="2" strokeDasharray="2 5" strokeLinecap="round"/>
        <path className="s3-edge" style={{"--d": "1.4s"} as CSSProperties} d="M198 52C208 52 206 88 216 88" fill="none" stroke="#9ca3af" strokeWidth="2" strokeDasharray="50"/>
        <path className="s3-edge" style={{"--d": "1.6s"} as CSSProperties} d="M198 124C208 124 206 88 216 88" fill="none" stroke="#9ca3af" strokeWidth="2" strokeDasharray="50"/>
        <g className="s3-node" style={{"--d": ".3s"} as CSSProperties}><rect x="150" y="38" width="48" height="28" rx="9" fill="#fff" stroke="#c8376a" strokeWidth="2"/><text x="174" y="56.5" textAnchor="middle" fontFamily="Inter,sans-serif" fontSize="12" fontWeight="600" fill="#c8376a">if</text></g>
        <g className="s3-node" style={{"--d": ".9s"} as CSSProperties}><rect x="150" y="110" width="48" height="28" rx="9" fill="#fff" stroke="#c8376a" strokeWidth="2"/><text x="174" y="128.5" textAnchor="middle" fontFamily="Inter,sans-serif" fontSize="12" fontWeight="600" fill="#c8376a">and</text></g>
        <g className="s3-node" style={{"--d": "2.1s"} as CSSProperties}><rect x="216" y="74" width="54" height="28" rx="9" fill="#c8376a"/><text x="243" y="92.5" textAnchor="middle" fontFamily="Inter,sans-serif" fontSize="12" fontWeight="600" fill="#fff">then</text></g>
      </svg>
  ),
  // We test it like software
  (
    <svg viewBox="0 0 280 180" aria-hidden="true">
        <defs><linearGradient id="s4g" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#c8376a" stopOpacity="0"/><stop offset=".5" stopColor="#c8376a" stopOpacity=".22"/><stop offset="1" stopColor="#c8376a" stopOpacity="0"/></linearGradient></defs>
        <rect x="70" y="42" width="40" height="40" rx="10" fill="#fff" stroke="#d1d5db" strokeWidth="2"/><rect x="70" y="98" width="40" height="40" rx="10" fill="#fff" stroke="#d1d5db" strokeWidth="2"/><rect x="120" y="42" width="40" height="40" rx="10" fill="#fff" stroke="#d1d5db" strokeWidth="2"/><rect x="120" y="98" width="40" height="40" rx="10" fill="#fff" stroke="#d1d5db" strokeWidth="2"/><rect x="170" y="42" width="40" height="40" rx="10" fill="#fff" stroke="#d1d5db" strokeWidth="2"/><rect x="170" y="98" width="40" height="40" rx="10" fill="#fff" stroke="#d1d5db" strokeWidth="2"/>
        <g className="s4-m" style={{"--d": ".7s"} as CSSProperties}><path d="M80 62l7 7 13-14" fill="none" stroke="#374151" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></g>
        <g className="s4-m" style={{"--d": ".7s"} as CSSProperties}><path d="M80 118l7 7 13-14" fill="none" stroke="#374151" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></g>
        <g className="s4-m" style={{"--d": "1.5s"} as CSSProperties}><rect x="120" y="42" width="40" height="40" rx="10" fill="#fbe7ef" stroke="#c8376a" strokeWidth="2"/><text x="140" y="69" textAnchor="middle" fontFamily="Merriweather,Georgia,serif" fontSize="20" fontWeight="900" fill="#c8376a">?</text></g>
        <g className="s4-m" style={{"--d": "1.5s"} as CSSProperties}><rect x="120" y="98" width="40" height="40" rx="10" fill="#f9fafb" stroke="#9ca3af" strokeWidth="2" strokeDasharray="4 4"/><circle cx="140" cy="118" r="8" fill="none" stroke="#9ca3af" strokeWidth="2"/><path d="M134 124l12-12" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round"/></g>
        <g className="s4-m" style={{"--d": "2.3s"} as CSSProperties}><path d="M180 62l7 7 13-14" fill="none" stroke="#374151" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></g>
        <g className="s4-m" style={{"--d": "2.3s"} as CSSProperties}><g className="s4-shake" style={{"--d": "2.3s"} as CSSProperties}><rect x="170" y="98" width="40" height="40" rx="10" fill="#fbe7ef" stroke="#c8376a" strokeWidth="2"/><text x="190" y="126" textAnchor="middle" fontFamily="Merriweather,Georgia,serif" fontSize="22" fontWeight="900" fill="#c8376a">!</text></g><path d="M192 84l-5 6h7l-5 6" fill="none" stroke="#c8376a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></g>
        <rect className="s4-beam" x="50" y="28" width="26" height="124" rx="6" fill="url(#s4g)"/>
      </svg>
  ),
  // You get your draft back, marked up
  (
    <svg viewBox="0 0 280 180" aria-hidden="true">
        <rect x="24" y="14" width="112" height="152" rx="8" fill="#fff" stroke="#d1d5db" strokeWidth="2"/>
        <rect className="s5-fade" style={{"--d": "1.5s"} as CSSProperties} x="32" y="113" width="92" height="14" rx="3" fill="#fff27a"/>
        <rect x="36" y="32" width="78" height="5" rx="2.5" fill="#d1d5db"/><rect x="36" y="46" width="70" height="5" rx="2.5" fill="#d1d5db"/><rect x="36" y="60" width="84" height="5" rx="2.5" fill="#d1d5db"/><rect x="36" y="74" width="64" height="5" rx="2.5" fill="#d1d5db"/><rect x="36" y="102" width="76" height="5" rx="2.5" fill="#d1d5db"/><rect x="36" y="116" width="80" height="5" rx="2.5" fill="#d1d5db"/><rect x="36" y="130" width="52" height="5" rx="2.5" fill="#d1d5db"/>
        <path className="s5-strike" style={{"--d": ".3s"} as CSSProperties} d="M34 76.5h68" stroke="#c8376a" strokeWidth="2" strokeDasharray="70" strokeLinecap="round"/>
        <rect className="s5-grow" style={{"--d": ".9s"} as CSSProperties} x="36" y="88" width="58" height="5" rx="2.5" fill="#c8376a"/>
        <g className="blink"><ellipse cx="68" cy="148" rx="2.6" ry="3.2" fill="#374151"/><ellipse cx="92" cy="148" rx="2.6" ry="3.2" fill="#374151"/></g>
        <path d="M74 154q6 5 12 0" fill="none" stroke="#374151" strokeWidth="2" strokeLinecap="round"/>
        <g className="s5-pop s5-bubble" style={{"--d": ".6s"} as CSSProperties}><path d="M124 80L152 72" stroke="#c8376a" strokeWidth="1.5" strokeDasharray="2 3"/><rect x="152" y="50" width="104" height="40" rx="8" fill="#fff" stroke="#e5e7eb" strokeWidth="1.5"/><rect x="152" y="50" width="3" height="40" rx="1.5" fill="#c8376a"/><circle cx="168" cy="70" r="8" fill="#c8376a"/><text x="168" y="73.5" textAnchor="middle" fontFamily="Merriweather,Georgia,serif" fontSize="10" fontWeight="900" fill="#fff" style={{transform: "rotate(90deg)"} as CSSProperties}>§</text><rect x="182" y="63" width="62" height="4" rx="2" fill="#e5e7eb"/><rect x="182" y="73" width="44" height="4" rx="2" fill="#e5e7eb"/></g>
        <g className="s5-pop s5-bubble" style={{"--d": "1.6s"} as CSSProperties}><path d="M124 120L152 124" stroke="#c8376a" strokeWidth="1.5" strokeDasharray="2 3"/><rect x="152" y="104" width="104" height="40" rx="8" fill="#fff" stroke="#e5e7eb" strokeWidth="1.5"/><rect x="152" y="104" width="3" height="40" rx="1.5" fill="#c8376a"/><circle cx="168" cy="124" r="8" fill="#c8376a"/><text x="168" y="127.5" textAnchor="middle" fontFamily="Merriweather,Georgia,serif" fontSize="10" fontWeight="900" fill="#fff" style={{transform: "rotate(90deg)"} as CSSProperties}>§</text><rect x="182" y="117" width="58" height="4" rx="2" fill="#e5e7eb"/><rect x="182" y="127" width="40" height="4" rx="2" fill="#e5e7eb"/></g>
        <g className="s5-pop" style={{"--d": "2.4s"} as CSSProperties}><g className="s5-bob"><circle cx="246" cy="160" r="14" fill="#c8376a"/><path d="M246 152v12M241 159l5 5 5-5" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/></g></g>
      </svg>
  ),
];

export function HowItWorks() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [manual, setManual] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (paused || manual) return;
    const t = window.setTimeout(
      () => setIndex((i) => (i + 1) % STEPS.length),
      ADVANCE_MS,
    );
    return () => window.clearTimeout(t);
  }, [index, paused, manual]);

  function go(next: number) {
    setManual(true);
    setIndex((next + STEPS.length) % STEPS.length);
  }

  return (
    <div
      ref={rootRef}
      className="how"
      tabIndex={0}
      aria-roledescription="carousel"
      aria-label="How it works"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") go(index - 1);
        if (e.key === "ArrowRight") go(index + 1);
      }}
    >
      <button
        type="button"
        className="harrow prev"
        aria-label="Previous step"
        onClick={() => go(index - 1)}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 3 5 8l5 5" />
        </svg>
      </button>
      <div className="hview">
        <div
          className="htrack"
          style={{ transform: `translateX(-${index * 100}%)` }}
        >
          {STEPS.map((step, i) => (
            <div
              key={step.title}
              className={`hslide${i === index ? " active" : ""}`}
              role="group"
              aria-roledescription="slide"
              aria-label={`Step ${i + 1} of ${STEPS.length}`}
              aria-hidden={i !== index}
            >
              <div className="hart">{ART[i]}</div>
              <div className="htext">
                <div className="hstep">
                  Step {i + 1} of {STEPS.length}
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="harrow next"
        aria-label="Next step"
        onClick={() => go(index + 1)}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 3 5 5-5 5" />
        </svg>
      </button>
      <div className="hdots">
        {STEPS.map((step, i) => (
          <button
            key={step.title}
            type="button"
            className={i === index ? "on" : ""}
            aria-label={`Step ${i + 1}: ${step.title}`}
            aria-current={i === index}
            onClick={() => go(i)}
          />
        ))}
      </div>
    </div>
  );
}
