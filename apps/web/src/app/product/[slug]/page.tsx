import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';
import { CUSTOMER_WEB_URL } from '@/lib/api';

const PRODUCT_DETAILS: Record<
  string,
  {
    eyebrow: string;
    title: string;
    italic: string;
    subtitle: string;
    highlights: string[];
    howItWorks: string[];
    ctaHref: string;
    ctaLabel: string;
  }
> = {
  'mitra-ai': {
    eyebrow: 'Customer AI Agent',
    title: 'Mitra AI —',
    italic: 'Voice-first table ordering.',
    subtitle: 'Customers scan a table QR code, choose English, Hindi, or Marathi, and speak or tap to discover dishes, check allergens, and confirm orders without downloading an app.',
    highlights: [
      'Grounded strictly in real restaurant menu items, prices, and live availability',
      'Opaque rotatable table QR tokens with expiring 4-hour guest sessions',
      'Explicit order readback and idempotent confirmation prevent duplicate orders',
      'Live order progress synced directly from the Kitchen Display System',
    ],
    howItWorks: [
      'Customer scans Table QR (opens PWA in browser or Expo mobile app via App Links)',
      'Mitra AI guides discovery and validates stock before confirming',
      'Order commits atomically to PostgreSQL and notifies KDS via SSE',
    ],
    ctaHref: `${CUSTOMER_WEB_URL}/t/sg-mumbai-table-07-demo-qr-token`,
    ctaLabel: 'Launch Table 07 QR Demo',
  },
  'vyapaar-ai': {
    eyebrow: 'Merchant AI Agent',
    title: 'Vyapaar AI —',
    italic: 'Ask your business anything.',
    subtitle: 'An authorized conversational partner inside the Merchant Dashboard that queries real database metrics and executes confirmed write actions with full audit trails.',
    highlights: [
      'Allowlisted service tools only — never executes unrestricted SQL',
      'Enforces tenant isolation and 8-role RBAC permissions server-side',
      'Mandatory confirmation card before adjusting stock or modifying records',
      'Built-in deterministic engine ensures reliability even without external LLM keys',
    ],
    howItWorks: [
      'Owner asks via voice or text (e.g. "Aaj ki total sales kitni hui?" or "Add 5 kg of paneer")',
      'Backend validates role permissions and fetches live PostgreSQL figures',
      'Write actions wait for explicit confirmation and log an AuditLog entry',
    ],
    ctaHref: '/login',
    ctaLabel: 'Try Vyapaar AI in Dashboard',
  },
  'kitchen-display': {
    eyebrow: 'Kitchen Operations',
    title: 'Kitchen Display —',
    italic: 'Zero missed tickets.',
    subtitle: 'A high-contrast, touch-friendly preparation screen designed specifically for busy restaurant kitchens — never cluttered with unrelated accounting menus.',
    highlights: [
      'Instant ticket arrival via transactional outbox + SSE with polling fallback',
      'Clear table label, item quantities, and preparation notes',
      'One-tap progression: Accept → Start Preparing → Mark Ready → Complete',
      'Kitchen Staff role sees only kitchen-relevant operations',
    ],
    howItWorks: [
      'Confirmed QR and POS orders generate Kitchen Tickets atomically',
      'Chefs tap status actions on tablet or desktop',
      'Customers and cashiers see live progress immediately',
    ],
    ctaHref: '/login',
    ctaLabel: 'Open Kitchen Display',
  },
  inventory: {
    eyebrow: 'Smart Inventory',
    title: 'Recipe Inventory —',
    italic: 'Prevent overselling automatically.',
    subtitle: 'Link dishes to exact ingredient recipes so every confirmed order reserves required raw materials inside a database transaction.',
    highlights: [
      'Automatic stock reservation when orders are placed',
      'Automatic consumption when orders move to preparation/completion',
      'Automatic reservation release on valid order cancellation',
      'Immutable movement ledger & low-stock reorder alerts',
    ],
    howItWorks: [
      'Map ingredients (e.g. 200g Paneer, 50g Capsicum) to menu items',
      'Orders reserve stock atomically and block overselling',
      'Restock via dashboard or confirmed Vyapaar AI commands',
    ],
    ctaHref: '/login',
    ctaLabel: 'Inspect Live Inventory',
  },
  orders: {
    eyebrow: 'Unified Order Stream',
    title: 'Order Management —',
    italic: 'Every channel in one queue.',
    subtitle: 'Monitor dine-in QR orders, mobile app orders, walk-ins, and manual POS orders with complete status history and payment visibility.',
    highlights: [
      'Idempotency-key protection prevents double-tap duplicate orders',
      'Full status audit trail from creation to completion or cancellation',
      'Channel tags distinguish Mitra QR, Mitra App, POS, and future aggregators',
      'Search and filter by status, table, or order number',
    ],
    howItWorks: [
      'All order sources write to the same tenant-scoped PostgreSQL tables',
      'Outbox events keep dashboard and KDS synchronized',
      'Cashiers generate bills and settle payments directly from the order row',
    ],
    ctaHref: '/login',
    ctaLabel: 'View Live Orders',
  },
  pos: {
    eyebrow: 'Counter Billing',
    title: 'POS & Billing —',
    italic: 'Built for peak-hour speed.',
    subtitle: 'Create walk-in or takeaway orders in seconds, calculate configurable outlet taxes, record cash or simulated UPI payments, and print clean receipts.',
    highlights: [
      'Configurable tax rates and GSTIN/FSSAI metadata per outlet',
      'Cash recording plus clearly labelled Simulated UPI for local testing',
      'Live PSP payments require verified webhook confirmation',
      'Role-restricted refund recording with audit logs',
    ],
    howItWorks: [
      'Select items from the fast POS menu grid or open an active table order',
      'Generate itemized bill with tax breakdown',
      'Record payment to update Confirmed Paid Collections in real time',
    ],
    ctaHref: '/login',
    ctaLabel: 'Open POS & Billing',
  },
  analytics: {
    eyebrow: 'Business Intelligence',
    title: 'Sales Analytics —',
    italic: 'Grounded in real records.',
    subtitle: 'Real-time operational visibility that honestly distinguishes confirmed paid collections from gross unpaid orders and recorded expenses.',
    highlights: [
      'Live KPIs calculated directly from PostgreSQL records',
      'Top-selling dishes, payment method mix, and order source breakdown',
      'One-click CSV export for external accounting workflows',
      'Clear demo-data labelling so test records are never confused with live business',
    ],
    howItWorks: [
      'Every confirmed payment and expense updates overview aggregates',
      'Filter by outlet and date range',
      'Export CSV or query summaries conversationally via Vyapaar AI',
    ],
    ctaHref: '/login',
    ctaLabel: 'Explore Live Analytics',
  },
};

export default async function ProductDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const detail = PRODUCT_DETAILS[slug];
  if (!detail) return notFound();

  const isExternal = detail.ctaHref.startsWith('http');

  return (
    <div className="min-h-screen vm-bg vm-text">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-5 py-16 lg:px-8 space-y-12">
        <Link href="/product" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--vm-accent-text)] hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Platform Overview
        </Link>

        <div className="space-y-4">
          <p className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[var(--vm-accent-text)]">{detail.eyebrow}</p>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
            {detail.title} <span className="font-display italic font-normal text-[var(--vm-accent)]">{detail.italic}</span>
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-[var(--vm-text-secondary)]">{detail.subtitle}</p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-7 space-y-4">
            <h2 className="text-lg font-bold">Key Capabilities</h2>
            <ul className="space-y-3 text-sm text-[var(--vm-text-secondary)]">
              {detail.highlights.map((h) => (
                <li key={h} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vm-accent)]" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-7 space-y-4">
            <h2 className="text-lg font-bold">How It Works</h2>
            <ol className="space-y-3 text-sm text-[var(--vm-text-secondary)]">
              {detail.howItWorks.map((step, idx) => (
                <li key={step} className="flex items-start gap-3">
                  <span className="font-mono-num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--vm-accent-soft)] text-xs font-bold">
                    {idx + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          {isExternal ? (
            <a
              href={detail.ctaHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--vm-accent)] px-6 py-3 text-sm font-semibold text-white hover:bg-[var(--vm-accent-hover)]"
            >
              {detail.ctaLabel} <ArrowRight className="h-4 w-4" />
            </a>
          ) : (
            <Link
              href={detail.ctaHref}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--vm-accent)] px-6 py-3 text-sm font-semibold text-white hover:bg-[var(--vm-accent-hover)]"
            >
              {detail.ctaLabel} <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
