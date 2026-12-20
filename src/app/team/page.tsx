import type { Metadata } from "next";

// The team is on the About page now. Static export can't issue a real 301,
// so: canonical + meta refresh + JS replace, for links to the old page.
const TARGET = "/about";

export const metadata: Metadata = {
  title: "Team | Legalese",
  alternates: { canonical: TARGET },
  robots: { index: false, follow: true },
};

export default function TeamRedirect() {
  return (
    <>
      <meta httpEquiv="refresh" content={`0;url=${TARGET}`} />
      <script
        dangerouslySetInnerHTML={{
          __html: `window.location.replace(${JSON.stringify(TARGET)})`,
        }}
      />
      <main className="max-w-2xl mx-auto px-6 py-24 text-center">
        <h1 className="text-2xl font-bold mb-4">Team</h1>
        <p className="text-gray-600">
          The team is on the{" "}
          <a href={TARGET} className="text-accent underline">
            About page
          </a>
          .
        </p>
      </main>
    </>
  );
}
