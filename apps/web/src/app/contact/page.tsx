'use client';

import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

export default function ContactPage() {
  const [submitted, setSubmitted] = useState(false);

  return (
    <div className="min-h-screen vm-bg vm-text">
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-5 py-16 lg:px-8 space-y-8">
        <div className="space-y-3">
          <p className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[var(--vm-accent-text)]">Contact &amp; Onboarding</p>
          <h1 className="text-4xl font-extrabold tracking-tight">
            Talk to our <span className="font-display italic font-normal text-[var(--vm-accent)]">onboarding team.</span>
          </h1>
          <p className="text-sm text-[var(--vm-text-secondary)]">
            Interested in multi-outlet deployment, custom integrations, or early access to Kirana/retail modules? Leave your details below.
          </p>
        </div>

        {submitted ? (
          <div className="rounded-2xl border border-[var(--vm-accent)] bg-[var(--vm-accent-soft)] p-6 flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <div className="text-sm">
              <p className="font-bold">Inquiry captured locally</p>
              <p className="mt-1 opacity-90">
                Thank you for reaching out. In a live production deployment with email/CRM integration configured, this dispatches directly to the onboarding team.
              </p>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSubmitted(true);
            }}
            className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-7 space-y-4"
          >
            <div>
              <label className="block text-xs font-semibold text-[var(--vm-text-secondary)]">Full Name</label>
              <input required className="mt-1 w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3.5 py-2.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--vm-text-secondary)]">Business / Restaurant Name</label>
              <input required className="mt-1 w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3.5 py-2.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--vm-text-secondary)]">Work Email</label>
              <input type="email" required className="mt-1 w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3.5 py-2.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--vm-text-secondary)]">How can we help?</label>
              <textarea rows={4} required className="mt-1 w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3.5 py-2.5 text-sm" />
            </div>
            <button type="submit" className="w-full rounded-xl bg-[var(--vm-accent)] py-3 text-sm font-semibold text-white hover:bg-[var(--vm-accent-hover)]">
              Send Inquiry
            </button>
          </form>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
