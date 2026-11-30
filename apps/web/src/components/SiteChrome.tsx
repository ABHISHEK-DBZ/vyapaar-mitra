'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Menu, X, ArrowUpRight, ShieldCheck } from 'lucide-react';
import { ThemeToggle } from './ThemeProvider';
import { CUSTOMER_WEB_URL } from '@/lib/api';

export function SiteHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { href: '/product', label: 'Platform' },
    { href: '/product/mitra-ai', label: 'Mitra AI' },
    { href: '/product/vyapaar-ai', label: 'Vyapaar AI' },
    { href: '/integrations', label: 'Integrations' },
    { href: '/pricing', label: 'Pricing' },
    { href: '/security', label: 'Security' },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--vm-border)] bg-[var(--vm-bg)]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-3.5 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--vm-accent)] text-sm font-extrabold tracking-tight text-white shadow-sm transition group-hover:scale-[1.03]">
            VM
          </div>
          <div className="leading-tight">
            <span className="text-[15px] font-bold tracking-tight text-[var(--vm-text)]">VyapaarMitra</span>
            <span className="ml-1.5 text-xs font-medium text-[var(--vm-text-muted)]">व्यापारमित्र</span>
          </div>
        </Link>

        <nav className="hidden items-center gap-7 text-sm font-medium text-[var(--vm-text-secondary)] md:flex">
          {navLinks.map((link) => (
            <Link key={link.href} href={link.href} className="transition hover:text-[var(--vm-text)]">
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <ThemeToggle compact />
          <Link
            href="/login"
            className="rounded-xl px-3.5 py-2 text-sm font-semibold text-[var(--vm-text-secondary)] transition hover:text-[var(--vm-text)]"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vm-accent)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--vm-accent-hover)]"
          >
            Get Started
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle compact />
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle menu"
            className="rounded-xl border border-[var(--vm-border)] p-2 text-[var(--vm-text)]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[var(--vm-border)] bg-[var(--vm-surface)] px-5 py-4 md:hidden space-y-3">
          <div className="grid gap-1">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-[var(--vm-text)] hover:bg-[var(--vm-surface-elevated)]"
              >
                {link.label}
              </Link>
            ))}
          </div>
          <div className="flex gap-2 border-t border-[var(--vm-border)] pt-3">
            <Link
              href="/login"
              className="flex-1 rounded-xl border border-[var(--vm-border)] py-2.5 text-center text-sm font-semibold"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="flex-1 rounded-xl bg-[var(--vm-accent)] py-2.5 text-center text-sm font-semibold text-white"
            >
              Get Started
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-[var(--vm-border)] bg-[var(--vm-surface)]">
      <div className="mx-auto max-w-7xl px-5 py-14 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--vm-accent)] text-xs font-extrabold text-white">
                VM
              </div>
              <span className="text-base font-bold text-[var(--vm-text)]">VyapaarMitra (व्यापारमित्र)</span>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-[var(--vm-text-secondary)]">
              Your Business. Your Language. Your AI Partner. One connected operating system uniting multilingual voice ordering with real-time restaurant operations.
            </p>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3 py-1.5 text-xs text-[var(--vm-text-secondary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--vm-accent)]" />
              Designed for Indian DPDP &amp; OWASP ASVS readiness
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <p className="font-semibold text-[var(--vm-text)]">Product</p>
            <ul className="space-y-2 text-[var(--vm-text-secondary)]">
              <li><Link href="/product/mitra-ai" className="hover:text-[var(--vm-text)]">Mitra AI (Customer)</Link></li>
              <li><Link href="/product/vyapaar-ai" className="hover:text-[var(--vm-text)]">Vyapaar AI (Merchant)</Link></li>
              <li><Link href="/product/kitchen-display" className="hover:text-[var(--vm-text)]">Kitchen Display (KDS)</Link></li>
              <li><Link href="/product/inventory" className="hover:text-[var(--vm-text)]">Recipe Inventory</Link></li>
              <li><Link href="/product/pos" className="hover:text-[var(--vm-text)]">POS &amp; Billing</Link></li>
            </ul>
          </div>

          <div className="space-y-3 text-sm">
            <p className="font-semibold text-[var(--vm-text)]">Solutions</p>
            <ul className="space-y-2 text-[var(--vm-text-secondary)]">
              <li><Link href="/solutions/restaurants" className="hover:text-[var(--vm-text)]">Restaurants</Link></li>
              <li><Link href="/solutions/cafes" className="hover:text-[var(--vm-text)]">Cafés &amp; QSRs</Link></li>
              <li><Link href="/integrations" className="hover:text-[var(--vm-text)]">Integrations</Link></li>
              <li><Link href="/pricing" className="hover:text-[var(--vm-text)]">Pricing</Link></li>
              <li>
                <a href={`${CUSTOMER_WEB_URL}/t/sg-mumbai-table-07-demo-qr-token`} target="_blank" rel="noreferrer" className="hover:text-[var(--vm-text)]">
                  Live Table 07 Demo ↗
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-3 text-sm">
            <p className="font-semibold text-[var(--vm-text)]">Company &amp; Trust</p>
            <ul className="space-y-2 text-[var(--vm-text-secondary)]">
              <li><Link href="/about" className="hover:text-[var(--vm-text)]">About</Link></li>
              <li><Link href="/security" className="hover:text-[var(--vm-text)]">Security &amp; Privacy</Link></li>
              <li><Link href="/faq" className="hover:text-[var(--vm-text)]">FAQ</Link></li>
              <li><Link href="/contact" className="hover:text-[var(--vm-text)]">Contact</Link></li>
              <li><Link href="/legal" className="hover:text-[var(--vm-text)]">Privacy &amp; Terms (Draft)</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-[var(--vm-border)] pt-6 text-xs text-[var(--vm-text-muted)] sm:flex-row">
          <p>© {new Date().getFullYear()} VyapaarMitra. Built for Indian small businesses.</p>
          <p>Currency: INR (₹) • Verified Languages: English, हिन्दी, मराठी</p>
        </div>
      </div>
    </footer>
  );
}
