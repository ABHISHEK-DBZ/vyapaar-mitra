'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { apiFetch, setAccessToken } from '@/lib/api';
import { ThemeToggle } from '@/components/ThemeProvider';

const DEMO_ACCOUNTS = [
  { label: 'Owner', role: 'Full Access', email: 'owner@spicegarden.demo' },
  { label: 'Manager', role: 'Operations & AI', email: 'manager@spicegarden.demo' },
  { label: 'Cashier', role: 'POS & Billing', email: 'cashier@spicegarden.demo' },
  { label: 'Kitchen Staff', role: 'KDS Only', email: 'kitchen@spicegarden.demo' },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('owner@spicegarden.demo');
  const [password, setPassword] = useState('Demo@12345');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    router.prefetch('/dashboard');
  }, [router]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ accessToken: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
        skipAuthRefresh: true,
      });
      setAccessToken(data.accessToken);
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen vm-bg vm-text grid lg:grid-cols-12">
      {/* Left Editorial Brand Panel */}
      <div className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-[#11161B] p-10 text-slate-100">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-sm font-extrabold text-white">
            VM
          </div>
          <span className="text-base font-bold">VyapaarMitra (व्यापारमित्र)</span>
        </Link>

        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" /> Merchant Command Centre
          </div>
          <h2 className="text-4xl font-extrabold leading-tight">
            One live workspace for{' '}
            <span className="font-display italic font-normal text-emerald-400">every table &amp; ticket.</span>
          </h2>
          <p className="text-sm leading-relaxed text-slate-400">
            Monitor live QR orders from Mitra AI, advance Kitchen Display tickets, manage recipe-linked stock, and query Vyapaar AI in natural language.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          HttpOnly rotating refresh sessions &amp; strict multi-tenant RBAC
        </div>
      </div>

      {/* Right Form Panel */}
      <main className="lg:col-span-7 flex flex-col justify-center px-5 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="flex items-center justify-between">
            <Link href="/" className="text-xs font-semibold text-[var(--vm-accent-text)] hover:underline">
              ← Back to homepage
            </Link>
            <ThemeToggle compact />
          </div>

          <div className="rounded-3xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-7 shadow-sm space-y-6">
            <div>
              <h1 className="text-2xl font-bold">Merchant Sign In</h1>
              <p className="mt-1 text-xs text-[var(--vm-text-secondary)]">
                Access your restaurant dashboard, KDS, POS, and Vyapaar AI.
              </p>
            </div>

            <form onSubmit={onSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--vm-text-secondary)]">Work Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--vm-text-secondary)]">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3.5 py-2.5 text-sm"
                />
              </div>
              {error && <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[var(--vm-accent)] py-3 text-sm font-semibold text-white transition hover:bg-[var(--vm-accent-hover)] disabled:opacity-50"
              >
                {loading ? 'Signing in...' : 'Sign In to Workspace'}
              </button>
            </form>

            <div className="border-t border-[var(--vm-border)] pt-4 space-y-2.5">
              <p className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[var(--vm-text-muted)]">
                Local Demo Roles (Spice Garden • Demo@12345)
              </p>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword('Demo@12345');
                    }}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      email === acc.email
                        ? 'border-[var(--vm-accent)] bg-[var(--vm-accent-soft)]'
                        : 'border-[var(--vm-border)] bg-[var(--vm-bg)] hover:border-[var(--vm-border-strong)]'
                    }`}
                  >
                    <p className="text-xs font-bold">{acc.label}</p>
                    <p className="text-[10px] text-[var(--vm-text-muted)]">{acc.role}</p>
                  </button>
                ))}
              </div>
            </div>

            <p className="text-center text-xs text-[var(--vm-text-secondary)]">
              New restaurant?{' '}
              <Link href="/signup" className="font-semibold text-[var(--vm-accent-text)] hover:underline">
                Create an isolated tenant workspace
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
