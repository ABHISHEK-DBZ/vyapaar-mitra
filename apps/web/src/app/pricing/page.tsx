import Link from 'next/link';
import { Check } from 'lucide-react';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

export default function PricingPage() {
  return (
    <div className="min-h-screen vm-bg vm-text">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-5 py-16 lg:px-8 space-y-10">
        <div className="max-w-2xl space-y-3">
          <p className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[var(--vm-accent-text)]">Draft Pricing (INR)</p>
          <h1 className="text-4xl font-extrabold tracking-tight">
            Transparent plans for <span className="font-display italic font-normal text-[var(--vm-accent)]">growing outlets.</span>
          </h1>
          <p className="text-sm text-[var(--vm-text-secondary)]">
            Proposed commercial plans in INR (₹). Applicable GST extra. Contact us for multi-city chains or custom Kirana/retail pilot onboarding.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {[
            { name: 'Starter', price: '₹999', desc: 'Single outlet café or QSR', items: ['Mitra AI QR Web PWA', 'English, Hindi & Marathi', 'Kitchen Display System', 'POS Billing & Receipts'] },
            { name: 'Growth', price: '₹2,499', highlight: true, desc: 'Multi-outlet full-service restaurants', items: ['Everything in Starter', 'Up to 5 outlets & 50 staff', 'Recipe-based Inventory & Alerts', 'Vyapaar AI Business Agent', 'CSV Reports & Audit Logs'] },
            { name: 'Enterprise', price: 'Custom', desc: 'Chains & custom deployments', items: ['Unlimited outlets & RBAC', 'Dedicated Integration Hub setup', 'Custom SLA & backup policy', 'Priority onboarding'] },
          ].map((plan) => (
            <div
              key={plan.name}
              className={`rounded-2xl border p-7 flex flex-col justify-between ${
                plan.highlight ? 'border-[var(--vm-accent)] bg-[var(--vm-surface)] shadow-md' : 'border-[var(--vm-border)] bg-[var(--vm-surface)]'
              }`}
            >
              <div>
                <h2 className="text-lg font-bold">{plan.name}</h2>
                <p className="mt-3 font-mono-num text-3xl font-extrabold">
                  {plan.price}
                  {plan.price.startsWith('₹') && <span className="font-sans text-xs font-normal text-[var(--vm-text-muted)]"> / outlet / mo</span>}
                </p>
                <p className="mt-1 text-xs text-[var(--vm-text-secondary)]">{plan.desc}</p>
                <ul className="mt-6 space-y-2.5 text-xs text-[var(--vm-text-secondary)]">
                  {plan.items.map((item) => (
                    <li key={item} className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[var(--vm-accent)]" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={plan.price === 'Custom' ? '/contact' : '/signup'}
                className="mt-8 block rounded-xl bg-[var(--vm-accent)] py-3 text-center text-xs font-semibold text-white hover:bg-[var(--vm-accent-hover)]"
              >
                {plan.price === 'Custom' ? 'Contact Sales' : 'Get Started'}
              </Link>
            </div>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
