import Link from 'next/link';
import { QrCode, Mic, UtensilsCrossed, ShieldCheck, ArrowRight } from 'lucide-react';

export default function CustomerHomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-between px-5 py-12">
      <div className="space-y-7">
        <div className="inline-flex items-center gap-2 rounded-full border border-[var(--vm-border)] bg-[var(--vm-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--vm-accent-text)]">
          <QrCode className="h-3.5 w-3.5" />
          Mitra AI • Zero-Install QR Ordering
        </div>

        <div className="space-y-3">
          <h1 className="text-4xl font-extrabold tracking-tight leading-tight">
            Scan your table QR.
            <br />
            <span className="font-display italic font-normal text-[var(--vm-accent)]">Order in your language.</span>
          </h1>
          <p className="text-sm leading-relaxed text-[var(--vm-text-secondary)]">
            Speak or type in English, हिन्दी, or मराठी. No app download or mandatory sign-up required for dine-in ordering.
          </p>
        </div>

        <div className="rounded-3xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-6 shadow-sm space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="rounded-2xl bg-[var(--vm-accent-soft)] p-3 text-[var(--vm-accent-text)]">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-bold">Spice Garden — Table 07 (Demo)</h2>
              <p className="text-xs text-[var(--vm-text-muted)] mt-0.5">
                Bandra West, Mumbai • Live PostgreSQL Menu &amp; Kitchen Sync
              </p>
            </div>
          </div>

          <Link
            href="/t/sg-mumbai-table-07-demo-qr-token"
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--vm-accent)] px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-[var(--vm-accent-hover)]"
          >
            <Mic className="h-4 w-4" />
            Open Table 07 with Mitra AI
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      <footer className="mt-10 flex items-center justify-between border-t border-[var(--vm-border)] pt-4 text-xs text-[var(--vm-text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--vm-accent)]" />
          Raw voice audio not stored
        </span>
        <span>VyapaarMitra</span>
      </footer>
    </main>
  );
}
