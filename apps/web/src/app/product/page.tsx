import Link from 'next/link';
import { ArrowRight, Mic, Sparkles, ChefHat, Package, Receipt, BarChart3, ClipboardList } from 'lucide-react';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

const PLATFORM_PAGES = [
  { slug: 'mitra-ai', title: 'Mitra AI (Customer Ordering)', icon: Mic, summary: 'Zero-install QR web PWA and Expo mobile app with multilingual voice & text ordering grounded in live menu availability.' },
  { slug: 'vyapaar-ai', title: 'Vyapaar AI (Business Agent)', icon: Sparkles, summary: 'Role-authorized natural-language assistant for sales, pending orders, low stock, and confirmed inventory updates.' },
  { slug: 'kitchen-display', title: 'Kitchen Display System (KDS)', icon: ChefHat, summary: 'High-contrast kitchen queue receiving live outbox events with touch-friendly status progression.' },
  { slug: 'inventory', title: 'Recipe-Based Inventory', icon: Package, summary: 'Transactional stock reservation at order placement, consumption during prep, and immutable movement ledger.' },
  { slug: 'orders', title: 'Unified Order Management', icon: ClipboardList, summary: 'Track QR, mobile app, walk-in, POS, and future aggregator orders with complete status history.' },
  { slug: 'pos', title: 'POS & Billing', icon: Receipt, summary: 'Fast counter checkout, configurable tax rates, cash & simulated UPI demo mode, and receipts.' },
  { slug: 'analytics', title: 'Reports & Analytics', icon: BarChart3, summary: 'Real PostgreSQL-backed KPIs separating confirmed paid collections from unpaid orders, plus CSV export.' },
];

export default function ProductOverviewPage() {
  return (
    <div className="min-h-screen vm-bg vm-text">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-5 py-16 lg:px-8 space-y-12">
        <div className="max-w-2xl space-y-4">
          <p className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[var(--vm-accent-text)]">Platform Overview</p>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
            Every restaurant workflow, <span className="font-display italic font-normal text-[var(--vm-accent)]">connected.</span>
          </h1>
          <p className="text-base text-[var(--vm-text-secondary)]">
            Instead of stitching together separate QR menu apps, kitchen screens, and billing software, VyapaarMitra runs every module on one multi-tenant database and real-time event backbone.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {PLATFORM_PAGES.map((p) => {
            const Icon = p.icon;
            return (
              <Link
                key={p.slug}
                href={`/product/${p.slug}`}
                className="group rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-6 transition hover:border-[var(--vm-accent)] flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--vm-accent-soft)]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h2 className="text-lg font-bold group-hover:text-[var(--vm-accent-text)]">{p.title}</h2>
                  <p className="text-sm text-[var(--vm-text-secondary)] leading-relaxed">{p.summary}</p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--vm-accent-text)]">
                  Explore module <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            );
          })}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
