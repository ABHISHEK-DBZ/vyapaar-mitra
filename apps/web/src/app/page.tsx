'use client';

import { useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  ArrowRight,
  QrCode,
  Mic,
  ChefHat,
  Package,
  Receipt,
  BarChart3,
  Sparkles,
  Users,
  ShieldCheck,
  ChevronDown,
  Check,
  Store,
  Coffee,
  ShoppingBasket,
  Globe,
} from 'lucide-react';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';
import { HeroEcosystem } from '@/components/HeroEcosystem';
import { CUSTOMER_WEB_URL } from '@/lib/api';

const MODULES = [
  { slug: 'mitra-ai', title: 'Mitra AI Ordering', desc: 'Voice & text QR ordering in Hindi, English, and Marathi with live menu grounding.', icon: Mic },
  { slug: 'kitchen-display', title: 'Kitchen Display (KDS)', desc: 'Touch-friendly kitchen queue with real-time order arrival and status transitions.', icon: ChefHat },
  { slug: 'inventory', title: 'Recipe Inventory', desc: 'Automatic ingredient reservation on order confirmation and immutable stock ledger.', icon: Package },
  { slug: 'pos', title: 'POS & Billing', desc: 'Fast dine-in & takeaway billing with configurable tax rates and receipts.', icon: Receipt },
  { slug: 'orders', title: 'Order Management', desc: 'Unified order stream across QR, walk-in, POS, and future aggregator channels.', icon: QrCode },
  { slug: 'analytics', title: 'Sales Analytics', desc: 'Confirmed paid collections, top dishes, expenses, and CSV exports from live DB.', icon: BarChart3 },
  { slug: 'vyapaar-ai', title: 'Vyapaar AI Agent', desc: 'Ask business questions in natural language and execute confirmed stock actions.', icon: Sparkles },
  { slug: 'mitra-ai', title: 'Guest & Privacy Controls', desc: 'Zero mandatory signup for dine-in guests, consent records, and DPDP readiness.', icon: Users },
];

const FAQS = [
  {
    q: 'What is VyapaarMitra?',
    a: 'VyapaarMitra is a multi-tenant, voice-first AI operating system for Indian restaurants and cafés. It connects customer QR ordering (Mitra AI) with merchant operations, KDS, POS, inventory, and business intelligence (Vyapaar AI) on one shared PostgreSQL backend.',
  },
  {
    q: 'Does a customer need to download an app to order?',
    a: 'No. Scanning the table QR code opens Mitra AI directly in any mobile browser (PWA). If the customer has the Mitra AI Expo mobile app installed, App Links / Universal Links can open the native app with the same table context.',
  },
  {
    q: 'Which languages are currently verified?',
    a: 'English (en-IN), Hindi (hi-IN), and Marathi (mr-IN) are supported in the language registry with browser Web Speech API STT/TTS and full text fallback. Additional Indian languages are on our roadmap.',
  },
  {
    q: 'How does real-time ordering prevent duplicate orders or overselling?',
    a: 'Every order submission uses an Idempotency-Key to block double-tap duplicates, reserves recipe ingredients inside a PostgreSQL transaction, and publishes real-time SSE events only after the database transaction commits.',
  },
  {
    q: 'Are Zomato, Swiggy, and live UPI payment gateways already connected?',
    a: 'Integration adapters, status tracking, and HMAC-SHA256 webhook verification with deduplication are built in. Live production connections require official partner approvals and merchant KYC credentials. Local demos support Cash and clearly labelled Simulated UPI.',
  },
  {
    q: 'How is voice privacy handled?',
    a: 'Microphone access is requested only when a customer taps the voice button. Raw voice audio is not retained on VyapaarMitra servers by default, and customers can always switch to text input.',
  },
];

export default function CinematicHomePage() {
  const [annualBilling, setAnnualBilling] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen vm-bg vm-text">
      <SiteHeader />

      {/* SECTION 1 — CINEMATIC HERO */}
      <section className="mx-auto max-w-7xl px-5 pb-20 pt-12 lg:px-8 lg:pt-20">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-6 lg:col-span-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--vm-border)] bg-[var(--vm-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--vm-accent-text)]">
              <Sparkles className="h-3.5 w-3.5" />
              Multilingual Voice-First Operating System for Indian Hospitality
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight text-[var(--vm-text)] sm:text-5xl lg:text-[60px] lg:leading-[1.06]">
              Your business.
              <br />
              <span className="font-display italic font-normal text-[var(--vm-accent)]">
                In every language.
              </span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[var(--vm-text-secondary)] sm:text-lg">
              Meet VyapaarMitra — the connected AI platform that links customer QR voice ordering with your kitchen display, POS billing, and recipe inventory. Customers speak naturally. Your entire restaurant stays in sync.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--vm-accent)] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[var(--vm-accent-hover)]"
              >
                Explore the Platform
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href={`${CUSTOMER_WEB_URL}/t/sg-mumbai-table-07-demo-qr-token`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--vm-border-strong)] bg-[var(--vm-surface)] px-5 py-3.5 text-sm font-semibold text-[var(--vm-text)] transition hover:border-[var(--vm-accent)]"
              >
                <QrCode className="h-4 w-4 text-[var(--vm-accent)]" />
                Try Table 07 QR Live
              </a>
              <Link
                href="/product"
                className="px-3 py-2 text-sm font-semibold text-[var(--vm-text-secondary)] underline-offset-4 hover:text-[var(--vm-text)] hover:underline"
              >
                See How It Works
              </Link>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6"
          >
            <HeroEcosystem />
          </motion.div>
        </div>
      </section>

      {/* SECTION 2 — THE PROBLEM NARRATIVE */}
      <section className="border-y border-[var(--vm-border)] bg-[var(--vm-surface)] py-20">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-12 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[var(--vm-accent-text)]">
                Why we built VyapaarMitra
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-[var(--vm-text)] sm:text-4xl leading-tight">
                Running a business is hard enough.{' '}
                <span className="font-display italic font-normal text-[var(--vm-text-secondary)]">
                  Your software shouldn&apos;t make it harder.
                </span>
              </h2>
            </div>

            <div className="lg:col-span-7 grid gap-6 sm:grid-cols-2">
              {[
                { num: '01', title: 'Language friction at the table', body: 'English-only menus and clunky forms slow down diners and staff across regional Indian markets.' },
                { num: '02', title: 'Manual KOT errors & delays', body: 'Handwritten slips miss spice customizations, allergen warnings, and table transfers during peak rush.' },
                { num: '03', title: 'Disconnected billing & stock', body: 'When POS, kitchen, and ingredient registers don’t talk, kitchens oversell dishes they cannot prepare.' },
                { num: '04', title: 'Flying blind on daily cashflow', body: 'Owners wait until midnight to reconcile paid collections against pending tables and raw-material expenses.' },
              ].map((item) => (
                <div key={item.num} className="border-t border-[var(--vm-border)] pt-4 space-y-1.5">
                  <span className="font-mono-num text-xs font-bold text-[var(--vm-accent-text)]">{item.num}</span>
                  <h3 className="text-base font-bold text-[var(--vm-text)]">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-[var(--vm-text-secondary)]">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3 — TWO INTELLIGENT EXPERIENCES */}
      <section className="mx-auto max-w-7xl px-5 py-20 lg:px-8">
        <div className="max-w-2xl space-y-3">
          <p className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[var(--vm-accent-text)]">
            The Ecosystem
          </p>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            One connected platform.{' '}
            <span className="font-display italic font-normal">Two intelligent experiences.</span>
          </h2>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full bg-[var(--vm-accent-soft)] px-3 py-1 text-xs font-semibold">
                <Mic className="h-3.5 w-3.5" /> Customer-Facing Agent
              </div>
              <h3 className="text-2xl font-bold">Mitra AI</h3>
              <p className="text-sm leading-relaxed text-[var(--vm-text-secondary)]">
                Guests scan a table QR code, choose English, Hindi, or Marathi, and order by voice or tap. Mitra AI checks real menu prices, dietary tags, and availability before explicit confirmation.
              </p>
              <ul className="space-y-2 text-sm text-[var(--vm-text-secondary)]">
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[var(--vm-accent)]" /> Zero app installation required (Next.js PWA + Expo App Links)</li>
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[var(--vm-accent)]" /> Editable voice transcripts &amp; instant text fallback</li>
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[var(--vm-accent)]" /> Live kitchen progress tracker from Pending to Served</li>
              </ul>
            </div>
            <Link href="/product/mitra-ai" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--vm-accent-text)] hover:underline">
              Explore Mitra AI <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="rounded-3xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full bg-[var(--vm-surface-elevated)] px-3 py-1 text-xs font-semibold text-[var(--vm-text)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--vm-accent)]" /> Business-Facing Agent
              </div>
              <h3 className="text-2xl font-bold">Vyapaar AI</h3>
              <p className="text-sm leading-relaxed text-[var(--vm-text-secondary)]">
                An authorized AI layer inside the Merchant Dashboard. Owners and managers query real revenue, pending orders, and low stock — and approve controlled write operations with full audit logging.
              </p>
              <ul className="space-y-2 text-sm text-[var(--vm-text-secondary)]">
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[var(--vm-accent)]" /> Strictly scoped to tenant &amp; 8-role RBAC permissions</li>
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[var(--vm-accent)]" /> Mandatory confirmation cards before stock or price mutations</li>
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[var(--vm-accent)]" /> Separates confirmed paid collections from unpaid orders</li>
              </ul>
            </div>
            <Link href="/product/vyapaar-ai" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--vm-accent-text)] hover:underline">
              Explore Vyapaar AI <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* SECTION 4 — PRODUCT MODULES GRID */}
      <section className="border-y border-[var(--vm-border)] bg-[var(--vm-surface)] py-20">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-xl space-y-2">
              <p className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[var(--vm-accent-text)]">
                Complete Restaurant Suite
              </p>
              <h2 className="text-3xl font-bold tracking-tight">Every order. Every update. One connected business.</h2>
            </div>
            <Link href="/product" className="text-sm font-semibold text-[var(--vm-accent-text)] hover:underline">
              View all modules →
            </Link>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {MODULES.map((m) => {
              const Icon = m.icon;
              return (
                <Link
                  key={m.title}
                  href={`/product/${m.slug}`}
                  className="group rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-bg)] p-5 transition hover:border-[var(--vm-accent)]"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--vm-surface)] text-[var(--vm-accent)] border border-[var(--vm-border)]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-[var(--vm-text)] group-hover:text-[var(--vm-accent-text)]">
                    {m.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--vm-text-secondary)]">{m.desc}</p>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 5 — MULTILINGUAL & USE CASES */}
      <section className="mx-auto max-w-7xl px-5 py-20 lg:px-8 space-y-16">
        <div className="grid gap-8 lg:grid-cols-12 items-center">
          <div className="lg:col-span-6 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--vm-accent-text)]">
              <Globe className="h-4 w-4" /> Multilingual by Architecture
            </div>
            <h2 className="text-3xl font-bold tracking-tight">Business technology should speak your language.</h2>
            <p className="text-sm leading-relaxed text-[var(--vm-text-secondary)]">
              Our language capability registry currently supports English, Hindi, and Marathi with browser-native voice recognition and text fallback. Additional Indian languages are planned in future releases.
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              {['English (en-IN) • Active', 'हिन्दी (hi-IN) • Active', 'मराठी (mr-IN) • Active'].map((lang) => (
                <span key={lang} className="rounded-full bg-[var(--vm-accent-soft)] px-3.5 py-1.5 text-xs font-semibold">
                  {lang}
                </span>
              ))}
              {['ગુજરાતી • Planned', 'বাংলা • Planned', 'தமிழ் • Planned', 'ಕನ್ನಡ • Planned'].map((lang) => (
                <span key={lang} className="rounded-full border border-[var(--vm-border)] bg-[var(--vm-surface)] px-3.5 py-1.5 text-xs text-[var(--vm-text-muted)]">
                  {lang}
                </span>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 grid gap-4 sm:grid-cols-3">
            {[
              { icon: Store, title: 'Restaurants', status: 'Available Now', href: '/solutions/restaurants', desc: 'Full dine-in QR ordering, KDS, recipe stock, and multi-outlet control.' },
              { icon: Coffee, title: 'Cafés & QSRs', status: 'Available Now', href: '/solutions/cafes', desc: 'Fast counter POS, quick beverage customization, and instant receipts.' },
              { icon: ShoppingBasket, title: 'Kirana & Retail', status: 'Planned (Release 2)', href: '/product', desc: 'SKU/barcode workflows and customer ledger built on the same tenant core.' },
            ].map((uc) => {
              const Icon = uc.icon;
              return (
                <Link key={uc.title} href={uc.href} className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 space-y-2.5 hover:border-[var(--vm-accent)] transition">
                  <Icon className="h-5 w-5 text-[var(--vm-accent)]" />
                  <p className="text-[10px] font-mono-num font-semibold uppercase text-[var(--vm-text-muted)]">{uc.status}</p>
                  <h3 className="text-sm font-bold">{uc.title}</h3>
                  <p className="text-xs text-[var(--vm-text-secondary)] leading-relaxed">{uc.desc}</p>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 6 — PRICING (TRANSPARENT DRAFT INR PLANS) */}
      <section id="pricing" className="border-y border-[var(--vm-border)] bg-[var(--vm-surface)] py-20">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="flex flex-col items-center text-center space-y-3">
            <p className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[var(--vm-accent-text)]">
              Draft Launch Pricing (INR)
            </p>
            <h2 className="text-3xl font-bold tracking-tight">Simple plans built for Indian outlets</h2>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--vm-border)] bg-[var(--vm-bg)] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setAnnualBilling(false)}
                className={`rounded-full px-4 py-1.5 transition ${!annualBilling ? 'bg-[var(--vm-accent)] text-white' : 'text-[var(--vm-text-secondary)]'}`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setAnnualBilling(true)}
                className={`rounded-full px-4 py-1.5 transition ${annualBilling ? 'bg-[var(--vm-accent)] text-white' : 'text-[var(--vm-text-secondary)]'}`}
              >
                Annual (Save 15%)
              </button>
            </div>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              { name: 'Starter', monthly: 999, desc: 'Single outlet café or QSR', features: ['Zero-install QR Web (Mitra AI)', 'English, Hindi & Marathi', 'Kitchen Display System (KDS)', 'POS Billing & Cash/UPI tracking'] },
              { name: 'Growth', monthly: 2499, highlight: true, desc: 'Multi-outlet full-service restaurants', features: ['Everything in Starter', 'Up to 5 outlets & 50 staff roles', 'Recipe-based Inventory & Alerts', 'Vyapaar AI Business Agent', 'CSV Reports & Audit Logs'] },
              { name: 'Enterprise', monthly: null, desc: 'Chains & custom vertical deployments', features: ['Unlimited outlets & custom RBAC', 'Dedicated Integration Hub onboarding', 'Custom backup & SLA terms', 'Priority onboarding support'] },
            ].map((plan) => {
              const displayPrice =
                plan.monthly === null
                  ? 'Custom'
                  : `₹${(annualBilling ? Math.round(plan.monthly * 0.85) : plan.monthly).toLocaleString('en-IN')}`;
              return (
                <div
                  key={plan.name}
                  className={`rounded-2xl border p-7 flex flex-col justify-between ${
                    plan.highlight
                      ? 'border-[var(--vm-accent)] bg-[var(--vm-bg)] shadow-md'
                      : 'border-[var(--vm-border)] bg-[var(--vm-bg)]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-lg font-bold">{plan.name}</h3>
                      {plan.highlight && (
                        <span className="rounded-full bg-[var(--vm-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold">
                          Recommended
                        </span>
                      )}
                    </div>
                    <p className="mt-4 font-mono-num text-3xl font-extrabold">
                      {displayPrice}
                      {plan.monthly !== null && <span className="font-sans text-xs font-normal text-[var(--vm-text-muted)]"> / outlet / mo</span>}
                    </p>
                    <p className="mt-1 text-xs text-[var(--vm-text-secondary)]">{plan.desc}</p>
                    <ul className="mt-6 space-y-2.5 text-xs text-[var(--vm-text-secondary)]">
                      {plan.features.map((f) => (
                        <li key={f} className="flex items-center gap-2">
                          <Check className="h-4 w-4 shrink-0 text-[var(--vm-accent)]" />
                          {f}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Link
                    href={plan.monthly === null ? '/contact' : '/signup'}
                    className={`mt-8 block rounded-xl py-3 text-center text-xs font-semibold transition ${
                      plan.highlight
                        ? 'bg-[var(--vm-accent)] text-white hover:bg-[var(--vm-accent-hover)]'
                        : 'border border-[var(--vm-border-strong)] bg-[var(--vm-surface)] text-[var(--vm-text)] hover:border-[var(--vm-accent)]'
                    }`}
                  >
                    {plan.monthly === null ? 'Contact Sales' : 'Create Restaurant Workspace'}
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 7 — SECURITY & FAQ */}
      <section className="mx-auto max-w-7xl px-5 py-20 lg:px-8">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--vm-accent-text)]">
              <ShieldCheck className="h-4 w-4" /> Security &amp; Trust
            </div>
            <h2 className="text-3xl font-bold tracking-tight">Built to handle your business with care.</h2>
            <p className="text-sm leading-relaxed text-[var(--vm-text-secondary)]">
              Every tenant is strictly isolated at the API and database query layer. Role permissions are enforced server-side across 8 roles, and all sensitive AI mutations require explicit human confirmation.
            </p>
            <Link href="/security" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--vm-accent-text)] hover:underline">
              Read Security Architecture <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="lg:col-span-7 space-y-2.5">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.q} className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)]">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-[var(--vm-text)]"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--vm-text-muted)] transition ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && (
                    <div className="border-t border-[var(--vm-border)] px-5 py-4 text-sm leading-relaxed text-[var(--vm-text-secondary)]">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 8 — FINAL CTA */}
      <section className="mx-auto max-w-7xl px-5 pb-20 lg:px-8">
        <div className="rounded-3xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-10 text-center space-y-5 lg:p-14">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Make your business <span className="font-display italic font-normal text-[var(--vm-accent)]">easier to run.</span>
          </h2>
          <p className="mx-auto max-w-xl text-sm text-[var(--vm-text-secondary)] sm:text-base">
            Bring your customers, kitchen staff, billing counter, and inventory into one connected operating system.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/signup"
              className="rounded-xl bg-[var(--vm-accent)] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-[var(--vm-accent-hover)]"
            >
              Get Started
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-[var(--vm-border-strong)] bg-[var(--vm-bg)] px-6 py-3.5 text-sm font-semibold text-[var(--vm-text)] transition hover:border-[var(--vm-accent)]"
            >
              Sign In to Demo Dashboard
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
