import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="mx-auto max-w-[1360px] px-6 py-24 md:px-10">
      <div className="max-w-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 md:p-12">
        <p className="font-mono text-xs tracking-[0.2em] text-[var(--text-secondary)] uppercase">
          404 · Not Found
        </p>
        <h1 className="mt-4 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-[var(--text-primary)] uppercase">
          Page not found
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
          The requested route could not be found.
        </p>
        <Link
          href="/"
          className="btn-water btn-water--glass mt-8 inline-flex min-h-[44px] items-center rounded-xl px-5 py-2.5 text-xs font-medium tracking-wider uppercase backdrop-blur-xl backdrop-saturate-150"
        >
          <span>Back Home</span>
        </Link>
      </div>
    </section>
  );
}
