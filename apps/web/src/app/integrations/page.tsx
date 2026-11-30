import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

const CATEGORIES = [
  { name: 'UPI & Payment Gateways (Razorpay / Cashfree)', status: 'Sandbox / Merchant KYC Required', detail: 'Provider adapter & HMAC-SHA256 webhook verification with replay deduplication implemented. Live settlement requires verified merchant keys.' },
  { name: 'Zomato POS Partner Integration', status: 'Partner Approval Required', detail: 'Dedicated adapter & verified webhook receiver ready. Production sync requires official Zomato POS Partner onboarding.' },
  { name: 'Swiggy Merchant Integration', status: 'Partner Approval Required', detail: 'Independent adapter architecture. Requires authorized Swiggy vendor/partner API credentials.' },
  { name: 'WhatsApp Business & SMS Notifications', status: 'Integration-Ready', detail: 'Dispatched via the asynchronous background worker once approved Meta/DLT credentials are configured.' },
  { name: 'Accounting & Tax Exports', status: 'Available Now (CSV)', detail: 'Download real PostgreSQL order, tax, and payment reports in CSV format for Tally or CA reconciliation.' },
];

export default function IntegrationsPage() {
  return (
    <div className="min-h-screen vm-bg vm-text">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-5 py-16 lg:px-8 space-y-10">
        <div className="max-w-2xl space-y-3">
          <p className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[var(--vm-accent-text)]">Integration Hub</p>
          <h1 className="text-4xl font-extrabold tracking-tight">
            Honest, adapter-based <span className="font-display italic font-normal text-[var(--vm-accent)]">integrations.</span>
          </h1>
          <p className="text-sm text-[var(--vm-text-secondary)] leading-relaxed">
            Every external connector uses verified webhooks, event idempotency, and encrypted tenant-scoped configuration. We never claim a third-party integration is live until partner credentials are approved and tested.
          </p>
        </div>

        <div className="space-y-4">
          {CATEGORIES.map((c) => (
            <div key={c.name} className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-base font-bold">{c.name}</h2>
                <p className="text-xs text-[var(--vm-text-secondary)] max-w-2xl leading-relaxed">{c.detail}</p>
              </div>
              <span className="shrink-0 self-start rounded-full border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-1 font-mono-num text-[11px] font-semibold text-[var(--vm-accent-text)]">
                {c.status}
              </span>
            </div>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
