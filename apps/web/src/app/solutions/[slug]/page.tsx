import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Check, ArrowRight } from 'lucide-react';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

const SOLUTIONS: Record<string, { title: string; italic: string; summary: string; benefits: string[] }> = {
  restaurants: {
    title: 'Built for',
    italic: 'Full-Service Restaurants.',
    summary: 'Turn tables faster with zero-install multilingual QR ordering, live kitchen tickets, recipe-level ingredient tracking, and multi-outlet visibility.',
    benefits: [
      'Unique rotatable QR codes for every dining table',
      'Customers order in Hindi, English, or Marathi without waiting for staff',
      'Automatic stock reservation prevents out-of-stock surprises',
      'Separate role views for Owner, Manager, Cashier, and Kitchen Staff',
    ],
  },
  cafes: {
    title: 'Built for',
    italic: 'Cafés & Quick-Service Outlets.',
    summary: 'Combine fast counter POS billing with self-serve table QR ordering so small teams can handle rush hours smoothly.',
    benefits: [
      'Instant counter POS order creation and tax-compliant bill generation',
      'One-tap menu availability toggle syncs immediately to customer phones',
      'Track daily milk, coffee, and raw-material expenses in INR',
      'Ask Vyapaar AI for today’s top-selling beverages and cash collections',
    ],
  },
};

export default async function SolutionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sol = SOLUTIONS[slug];
  if (!sol) return notFound();

  return (
    <div className="min-h-screen vm-bg vm-text">
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-5 py-16 lg:px-8 space-y-10">
        <div className="space-y-4">
          <p className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[var(--vm-accent-text)]">Industry Solution</p>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
            {sol.title} <span className="font-display italic font-normal text-[var(--vm-accent)]">{sol.italic}</span>
          </h1>
          <p className="text-base text-[var(--vm-text-secondary)] leading-relaxed">{sol.summary}</p>
        </div>

        <div className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-7 space-y-4">
          <h2 className="text-lg font-bold">Operational Outcomes</h2>
          <ul className="space-y-3 text-sm text-[var(--vm-text-secondary)]">
            {sol.benefits.map((b) => (
              <li key={b} className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vm-accent)]" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>

        <Link
          href="/signup"
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--vm-accent)] px-6 py-3 text-sm font-semibold text-white hover:bg-[var(--vm-accent-hover)]"
        >
          Create Your Workspace <ArrowRight className="h-4 w-4" />
        </Link>
      </main>
      <SiteFooter />
    </div>
  );
}
