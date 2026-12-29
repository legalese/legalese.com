import type { Metadata } from "next";
import Header from "@/app/_components/header";
import { CMS_NAME } from "@/lib/constants";
import { loadCommons } from "./commons-data";
import { CommonsExplorer } from "./commons-explorer";
import { Reveal } from "./reveal";
import { CopyField } from "@/app/_components/copy-field";
import "./commons.css";

const REPO_URL = "https://github.com/legalese/commons";
const EXTENSION_URL = "https://marketplace.visualstudio.com/items?itemName=legalese.l4-vscode";
const MCP_URL = "https://commons.legalese.workers.dev/";
const SKILL_URL = `${REPO_URL}/blob/main/.claude/skills/encoding-a-subject/SKILL.md`;

const TITLE = "Legalese Commons";
const DESCRIPTION =
  "Open rules-as-code encodings of laws and public policy, free to use and build on.";
// The page's own link preview, with the map (npm run commons-og).
const OG_IMAGE = {
  url: "/opengraph/commons.png",
  width: 1800,
  height: 945,
  alt: "Legalese Commons: a map of the places it holds law from",
};

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/commons",
    siteName: CMS_NAME,
    images: [OG_IMAGE],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [OG_IMAGE.url],
  },
};

const fmt = (n: number) => n.toLocaleString("en-GB");

/** "2026-12-18T19:31:53+08:00" → "18 December 2026", the committer's own day. */
function dayOf(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function CommonsPage() {
  const data = loadCommons();

  const heading = (
    <>
      <Header />
      <div className="relative z-[1] text-center pt-0 pb-2 md:pt-[11px] [text-shadow:0_0_14px_#fffdf6,0_0_4px_#fffdf6]">
        <h1 className="mb-3.5 text-5xl md:text-[52px] font-black leading-[1.05] tracking-tighter">
          Legalese Commons
        </h1>
        <p className="mx-auto max-w-[720px] text-lg md:text-xl leading-relaxed text-gray-600">
          Open rules-as-code encodings of laws and public policy
          <br />
          Free to use and build on.
        </p>
      </div>
    </>
  );

  return (
    <main className="cmn">
      {data ? (
        <CommonsExplorer page={data}>{heading}</CommonsExplorer>
      ) : (
        <div className="bg-gradient-to-br from-white to-amber-50 to-60% pb-16">
          <div className="container mx-auto px-5">
            {heading}
            <p className="mt-10 text-center text-gray-600">
              The Commons data isn’t built. Run <code>npm run commons</code>, then reload.
            </p>
          </div>
        </div>
      )}

      {data && (
        <div className="container mx-auto px-5 pt-16 md:pt-[88px]">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,230px),1fr))] gap-x-10 gap-y-6 border-b border-[#f1e7d0] pb-8">
            <Figure value={fmt(data.totals.placesWithEncodings)} accent label="jurisdictions with encodings">
              {data.totals.placesTextsOnly > 0 && (
                <span className="text-[#2f6469]">
                  and texts from {fmt(data.totals.placesTextsOnly)} more, waiting for an encoder
                </span>
              )}
            </Figure>
            <Figure value={fmt(data.totals.encodings)} accent label="encodings">
              each with its tests and the source it cites
            </Figure>
            <Figure value={fmt(data.totals.lawsEncoded)} label="laws encoded">
              of {fmt(data.totals.laws)} laws whose text is deposited
            </Figure>
            <Figure value={fmt(data.totals.questions)} label="questions they answer">
              such as how many days of notice an employer must give
            </Figure>
          </div>
          <p className="mt-3 text-[13px] text-gray-500">{dayOf(data.commit.date)}</p>
        </div>
      )}

      <div className="container mx-auto grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] gap-[72px] px-5 pt-20 pb-24">
        <section>
          <h2 className="mb-5 text-[32px] font-bold leading-tight tracking-tight">About Legalese Commons</h2>
          <p className="mb-6 text-[17px] leading-[1.65] text-gray-700">
            The Commons project is an effort by Legalese and our community to build and maintain an
            open library of laws and public policy written in{" "}
            <a className="cmn-link" href="/l4">L4</a>, the language for law. Each
            encoding quotes its source section by section, carries tests you can run, and records
            every place where the text can be read two ways.
          </p>
          <div className="flex flex-wrap gap-x-7 gap-y-2 text-base font-semibold">
            <a className="cmn-link" href={REPO_URL}>GitHub repository →</a>
            <a className="cmn-link" href="/l4">L4 docs →</a>
          </div>
        </section>
        <section id="get-involved">
          <h2 className="mb-5 text-[32px] font-bold leading-tight tracking-tight">Get involved</h2>
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="mb-1.5 text-lg font-bold">Encode a law from your country</h3>
              <p className="mb-1.5 text-base leading-relaxed text-gray-700">
                Fork the repository and open it in Claude Code with the encoding-a-subject skill
                and the L4 plugin. Name one law: the session gathers the official text, encodes
                and tests it, and ends with a pull request.
              </p>
              <Reveal
                id="commons-skills"
                label="Claude skill"
                links={
                  <a className="cmn-link" href={`${REPO_URL}#contributors-guide-add-your-countrys-law`}>
                    Contributor’s guide →
                  </a>
                }
              >
                <label htmlFor="commons-skill-url" className="mb-2 block text-sm text-gray-700">
                  Add the skill to encode a subject to Claude
                </label>
                <CopyField id="commons-skill-url" value={SKILL_URL} />
              </Reveal>
            </div>
            <div>
              <h3 className="mb-1.5 text-lg font-bold">Settle a reading</h3>
              <p className="mb-1.5 text-base leading-relaxed text-gray-700">
                Where a text reads two ways, the encoding keeps both readings and a test that
                tells them apart. If you know that law, tell us which reading is right.
              </p>
              <a className="cmn-link text-[15px] font-semibold" href={`${REPO_URL}/issues/new`}>
                Open an issue →
              </a>
            </div>
            <div>
              <h3 className="mb-1.5 text-lg font-bold">Build on it</h3>
              <p className="mb-1.5 text-base leading-relaxed text-gray-700">
                Open any encoding in VS Code with the L4 extension, or connect your AI assistant
                to the Commons MCP server.
              </p>
              <Reveal
                id="commons-mcp"
                label="MCP server"
                links={<a className="cmn-link" href={EXTENSION_URL}>L4 for VS Code →</a>}
              >
                <label htmlFor="commons-mcp-url" className="mb-2 block text-sm text-gray-700">
                  Add this URL to your AI assistant as an MCP server:
                </label>
                <CopyField id="commons-mcp-url" value={MCP_URL} />
              </Reveal>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function Figure({
  value,
  label,
  accent,
  children,
}: {
  value: string;
  label: string;
  accent?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div
        className={`font-merriweather text-[32px] md:text-[36px] font-black leading-[1.1] tracking-[-0.02em]${accent ? " text-accent" : ""}`}
      >
        {value}
      </div>
      <div className="mt-1.5 text-[15px] font-semibold">{label}</div>
      <div className="mt-0.5 text-sm leading-normal text-gray-600">{children}</div>
    </div>
  );
}
