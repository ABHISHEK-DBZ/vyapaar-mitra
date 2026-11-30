import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

export default function AboutPage() {
  return (
    <div className="min-h-screen vm-bg vm-text">
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-5 py-16 lg:px-8 space-y-6">
        <p className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[var(--vm-accent-text)]">About VyapaarMitra</p>
        <h1 className="text-4xl font-extrabold tracking-tight">
          Voice-first software built for <span className="font-display italic font-normal text-[var(--vm-accent)]">Indian commerce.</span>
        </h1>
        <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-7 space-y-4 text-sm leading-relaxed text-[var(--vm-text-secondary)]">
          <p>
            VyapaarMitra (व्यापारमित्र) was engineered around a simple conviction: Indian restaurant owners, kitchen teams, cashiers, and diners should never have to struggle with fragmented, English-only enterprise software.
          </p>
          <p>
            By combining Mitra AI for multilingual customer ordering and Vyapaar AI for authorized merchant operations on one shared multi-tenant PostgreSQL platform, VyapaarMitra keeps tables, kitchens, inventory, and cashflow synchronized in real time.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
