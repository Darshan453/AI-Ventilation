import Link from "next/link";
import type { Metadata } from "next";
import PageIntro from "@/components/site/PageIntro";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6">
      <PageIntro
        eyebrow="privacy"
        title="Privacy, written for a local prototype"
        lede="This build runs on your machine. There is no analytics, no tracking script, no account system and no server of ours receiving your data. The one exception is the model providers you configure for reconstruction."
      />

      <div className="panel prose-site mt-4 p-6 sm:p-8">
        <h2 className="mt-0">What is stored, and where</h2>
        <ul>
          <li><strong>Projects and assets</strong> — floor plans, photos and processed scene data are written to the backend&apos;s local SQLite database and <code>storage/</code> directory on this machine.</li>
          <li><strong>Sensing rows</strong> — node readings, fan samples and controller events are written to PGlite at <code>sensing/data/pg</code>.</li>
          <li><strong>Browser</strong> — no cookies, no localStorage identifiers and no third-party scripts are used by this site.</li>
        </ul>

        <h2>What leaves the machine</h2>
        <p>
          Only when you create or re-run a reconstruction: the drawing and photos you attached are sent to the
          vision model provider configured in <code>backend/.env</code> (currently Google Gemini for the survey
          and photo reading, and Groq for the consensus merge). If refined reconstruction is explicitly
          enabled, the relevant images are also sent to World Labs Atlas. Nothing else is transmitted.
        </p>
        <p>
          The demo plant is already reconstructed and stored locally, so opening it sends no payload to any
          model provider.
        </p>

        <h2>Secrets</h2>
        <p>
          API keys are read from <code>backend/.env</code>, which is git-ignored. They are never written to the
          database, logged, or returned by the API.
        </p>

        <h2>Deleting data</h2>
        <p>
          Delete a project from the project index, or remove the local databases and the <code>storage/</code>
          directory. There is no remote copy to request.
        </p>

        <h2>Third-party policies</h2>
        <p>
          Model providers process requests under their own terms. If the handling of plant drawings is
          sensitive for you, evaluate the providers before running a reconstruction, or use the pre-built
          demo twin only.
        </p>

        <h2>Changes</h2>
        <p>
          This page describes the prototype build as of November 2026. If a hosted version is ever offered,
          this page will be the first thing that changes.
        </p>

        <div className="hairline mt-7" />
        <p className="text-[11.5px] text-[var(--faint)]">
          Not legal advice. For a procurement review, the underlying behaviour is documented in{" "}
          <Link href="/docs" className="link">the docs</Link>.
        </p>
      </div>
    </main>
  );
}
