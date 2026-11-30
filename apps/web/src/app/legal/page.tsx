import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

export default function LegalPage() {
  return (
    <div className="min-h-screen vm-bg vm-text">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-5 py-14 lg:px-8 space-y-6">
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-300">
          <strong>Working Legal Drafts Notice:</strong> These privacy, terms, and DPDP compliance summaries are engineering drafts and NOT legal opinions. Review by qualified Indian legal counsel is required before public production launch.
        </div>
        <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-7 space-y-4">
          <h1 className="text-2xl font-bold">Privacy Policy &amp; Terms Summary (Draft)</h1>
          <p className="text-sm text-[var(--vm-text-secondary)] leading-relaxed">
            VyapaarMitra minimizes personal data collection. Dine-in guests scanning table QR codes are not required to create an account. Microphone audio for Mitra AI is requested only upon explicit user action and raw audio is not retained on VyapaarMitra servers by default.
          </p>
          <p className="text-sm text-[var(--vm-text-secondary)] leading-relaxed">
            Restaurant merchants remain responsible for food quality, pricing, applicable GST rates, FSSAI compliance, and allergen disclosures. Full working drafts are maintained in the repository under <code>docs/legal/</code>.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
