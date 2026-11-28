import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col items-center justify-center px-4">
      <div className="panel w-full p-8 text-center">
        <div className="brand-mark mx-auto" aria-hidden />
        <div className="mono mt-5 text-[10px] uppercase tracking-[0.2em] text-[var(--amber)]">404</div>
        <h1 className="mt-2 text-[24px] font-semibold tracking-tight">That page is not in this twin</h1>
        <p className="mx-auto mt-2 max-w-sm text-[12.5px] leading-5 text-[var(--muted)]">
          The link may be stale, or the project may have been deleted from the local database.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/" className="btn btn-amber">
            Back to the site
          </Link>
          <Link href="/app" className="btn">
            Open the plant twin
          </Link>
        </div>
      </div>
    </main>
  );
}
