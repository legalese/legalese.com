import Container from "@/app/_components/container";
import Header from "@/app/_components/header";
import Alert from "@/app/_components/alert";
import { MoreStories } from "@/app/_components/more-stories";
import { getAllPosts } from "../lib/api";
import { CtaSection } from "@/app/_components/cta-section";
import { HeroAscii } from "@/app/_components/hero-ascii";
import Link from "next/link";
import { CopyField } from "@/app/_components/copy-field";

// Line icons for the "What is L4?" cards, on a 24px grid
const CARD_ICONS = {
  // a page with a rule in braces
  rule: "M14 3H5.5v18h13V7.5L14 3Zm0 0v4.5h4.5M10.5 11c-1.2 0-1 1-1 1.7s-.3 1.3-1 1.3c.7 0 1 .6 1 1.3s-.2 1.7 1 1.7M13.5 11c1.2 0 1 1 1 1.7s.3 1.3 1 1.3c-.7 0-1 .6-1 1.3s.2 1.7-1 1.7",
  // a beaker
  test: "M9 3.5h6M10 3.5V10l-5 8.6c-.5.9 0 1.9 1 1.9h12c1 0 1.5-1 1-1.9L14 10V3.5M7.6 15h8.8",
  // a plug
  connect: "M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0V8ZM12 17v4",
  // an app window
  app: "M3.5 5h17v14h-17V5ZM3.5 9h17M7 13h5M7 16h3M15 13h2.5v3H15v-3Z",
};

function CardIcon({ name }: { name: keyof typeof CARD_ICONS }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      strokeLinecap="round"
      className="mt-1 flex-none text-accent"
      aria-hidden="true"
    >
      <path d={CARD_ICONS[name]} />
    </svg>
  );
}

export default function Index() {
  const allPosts = getAllPosts();
  const recentPosts = allPosts.slice(0, 4);

  return (
    <main>
      <Alert>
          Auto-formalize rules language with Legalese AI, find gaps and inconsistencies in drafts, and deploy your rules as AI skills and MCP tools to Legalese Cloud with &nbsp;
          <a href="https://marketplace.visualstudio.com/items?itemName=Legalese.l4-vscode" className="text-accent">VS Code Extension 1.7</a>
      </Alert>
      {/* Hero Section */}
      <div className="relative isolate overflow-hidden bg-gradient-to-br from-white to-amber-50 to-60%">
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-b from-transparent to-white" />
        <HeroAscii />
        <div
          className="relative container mx-auto flex flex-col px-6 md:px-10"
          style={{ minHeight: "clamp(540px, calc(100svh - 2.5rem), 880px)" }}
        >
          <Header />
          <section className="flex flex-1 items-start pb-56 lg:items-center lg:pb-28">
            <div data-hero-copy className="w-full max-w-[40rem]">
              <h1 className="text-5xl md:text-7xl font-bold tracking-tighter leading-tight mb-6">
                <span className="whitespace-nowrap">AI is</span>{' '}
                <span className="whitespace-nowrap text-accent">eating law</span>
              </h1>
              <p className="text-xl md:text-2xl text-gray-600 mb-8 leading-relaxed [text-shadow:0_0_14px_#fffbeb,0_0_4px_#fffbeb]">
                Legalese builds governance &amp; compliance solutions for our AI future.
              </p>
              <div className="flex flex-wrap gap-3">
                <a 
                  href="https://marketplace.visualstudio.com/items?itemName=Legalese.l4-vscode" 
                  target="_blank" 
                  rel="noopener"
                  className="bg-accent text-white border border-accent px-6 py-2.5 rounded-md font-medium hover:bg-accent-hover hover:border-accent-hover transition-colors"
                >
                  L4 in VS Code
                </a>
                <a 
                  href="https://legalese.com/l4" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="bg-white/70 border border-gray-900 px-6 py-2.5 rounded-md font-medium hover:bg-gray-900 hover:text-white transition-colors"
                >
                  Explore L4
                </a>
              </div>
              <div className="mt-6 max-w-[32rem]">
                <label htmlFor="skills-marketplace" className="mb-2 block text-sm font-medium text-gray-700 [text-shadow:0_0_14px_#fffbeb,0_0_4px_#fffbeb]">
                  Add the Legalese skills marketplace to Claude
                </label>
                <CopyField id="skills-marketplace" value="https://github.com/legalese/cloud-rules" icon translucent />
              </div>
            </div>
          </section>
        </div>
      </div>

      <Container>
        {/* What is L4 Section */}
        <section className="mb-20 py-16 -mx-5 px-5 ">
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-8 text-center">
            What is L4?
          </h2>
          <div className="max-w-4xl mx-auto">
            <p className="text-lg text-gray-700 mb-8 text-center">
              L4 is our domain-specific programming language for law. It treats legal rules 
              and contracts as executable specifications (rules-as-code), allowing you to:
            </p>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="bg-white px-5 py-6 rounded-lg border border-gray-200">
                <h3 className="flex items-start gap-2 text-xl font-bold tracking-tight mb-3">
                  <CardIcon name="rule" />
                  <span>Formalize rules with precision</span>
                </h3>
                <p className="text-gray-600">
                  Express legal logic with mathematical precision, enabling automated analysis and eliminating ambiguity and contradictions.
                </p>
              </div>
              <div className="bg-white px-5 py-6 rounded-lg border border-gray-200">
                <h3 className="flex items-start gap-2 text-xl font-bold tracking-tight mb-3">
                  <CardIcon name="test" />
                  <span>Test contracts against scenarios</span>
                </h3>
                <p className="text-gray-600">
                  Run your contracts through test cases to verify behavior before deployment, 
                  just like software testing.
                </p>
              </div>
              <div className="bg-white px-5 py-6 rounded-lg border border-gray-200">
                <h3 className="flex items-start gap-2 text-xl font-bold tracking-tight mb-3">
                  <CardIcon name="connect" />
                  <span>Run compliance tools for humans &amp; AI</span>
                </h3>
                <p className="text-gray-600">
                  Deploy your rules to Legalese Cloud as MCP tools for AI agents, as WebMCP embedded in your website or as REST API's.
                </p>
              </div>
              <div className="bg-white px-5 py-6 rounded-lg border border-gray-200">
                <h3 className="flex items-start gap-2 text-xl font-bold tracking-tight mb-3">
                  <CardIcon name="app" />
                  <span>Generate applications</span>
                </h3>
                <p className="text-gray-600">
                  Compile L4 specifications into user-facing applications, decision services, 
                  and natural language explanations.
                </p>
              </div>
            </div>
            <div className="mt-8 flex flex-wrap justify-center gap-x-8 gap-y-2">
              <a 
                href="https://github.com/legalese/l4-ide" 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-accent font-medium hover:text-accent-hover transition-colors"
              >
                View on GitHub →
              </a>
              <Link
                href="/commons"
                className="text-accent font-medium hover:text-accent-hover transition-colors"
              >
                The world’s laws as code →
              </Link>
            </div>
          </div>
        </section>

        {/* About Section */}
        <section className="max-w-6xl mx-auto m-20">
          <div className="flex flex-col lg:flex-row gap-12">
            <div className="lg:w-1/2">
              <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-6">
                About Legalese
              </h2>
              <p className="text-lg text-gray-700 mb-6">
                Marc Andreessen said, "software is eating the world"; at Legalese, we say 
                <em> AI is eating law</em>. Our solution to the broken-law problem is to 
                resolve it at a fundamental level, using math, computer science, and logic.
              </p>
              <p className="text-lg text-gray-700 mb-6">
                At the core, we are an open-source computational law project working on the 
                drafting of legal documents the way programmers develop software.
              </p>
              <Link 
                href="/about" 
                className="text-accent font-medium hover:text-accent-hover transition-colors"
              >
                Learn more about us →
              </Link>
            </div>
            <div className="lg:w-1/2">
              <div className="rounded-lg text-sm overflow-x-auto">
                <iframe src="https://play.legalese.com/?id=49ca8910-b83b-4ac9-8836-a120df51ea13" frame-border="0" width="100%" height="380px" loading="lazy" />
                <p className="text-sm text-gray-500 mt-3 italic">
                  Why can't legal contracts be as clear as code?
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* News/Press Section */}
        <section className="max-w-6xl mx-auto mb-20">
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-8">
            In the News
          </h2>
          <div className="grid md:grid-cols-3 gap-4">
            <a 
              href="https://www.straitstimes.com/singapore/focus-on-tech-and-the-law-at-new-smu-centre" 
              target="_blank"
              rel="noopener noreferrer"
              className="border border-gray-200 rounded-lg p-6 hover:border-accent transition-colors"
            >
              <p className="text-sm text-gray-500 mb-2">Straits Times</p>
              <h3 className="font-bold mb-2">SMU to create a working programming language for law</h3>
              <p className="text-gray-600 text-sm">First-of-its-kind research partnership</p>
            </a>
            <a 
              href="https://www.techinasia.com/singapore-legalese-audacious-goal-to-create-a-programming-language-for-the-legal-industry" 
              target="_blank"
              rel="noopener noreferrer"
              className="border border-gray-200 rounded-lg p-6 hover:border-accent transition-colors"
            >
              <p className="text-sm text-gray-500 mb-2">Tech in Asia</p>
              <h3 className="font-bold mb-2">Singapore startup's audacious goal</h3>
              <p className="text-gray-600 text-sm">Creating a programming language for the legal industry</p>
            </a>
            <a 
              href="https://www.artificiallawyer.com/2016/07/29/al-interview-software-is-eating-law-legalese-com/" 
              target="_blank"
              rel="noopener noreferrer"
              className="border border-gray-200 rounded-lg p-6 hover:border-accent transition-colors"
            >
              <p className="text-sm text-gray-500 mb-2">Artificial Lawyer</p>
              <h3 className="font-bold mb-2">Software is Eating Law</h3>
              <p className="text-gray-600 text-sm">Interview with Legalese</p>
            </a>
          </div>
          <div className="text-center mt-8">
            <Link 
              href="/media" 
              className="text-accent font-medium hover:text-accent-hover transition-colors"
            >
              View all press coverage →
            </Link>
          </div>
        </section>

        {/* Blog Section */}
        {recentPosts.length > 0 && (
          <section className="max-w-6xl mx-auto mb-20">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-8">
              Latest from the Blog
            </h2>
            <MoreStories posts={recentPosts} />
            <div className="text-center mt-8">
              <Link 
                href="/posts" 
                className="text-accent font-medium hover:text-accent-hover transition-colors"
              >
                View all posts →
              </Link>
            </div>
          </section>
        )}

        {/* CTA Section */}
        <CtaSection />
      </Container>
    </main>
  );
}
