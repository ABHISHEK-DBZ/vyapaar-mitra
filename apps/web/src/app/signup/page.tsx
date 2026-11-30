'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch, setAccessToken } from '@/lib/api';
import { ThemeToggle } from '@/components/ThemeProvider';

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    businessName: '',
    outletName: 'Main Outlet',
    city: 'Mumbai',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ accessToken: string }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(form),
        skipAuthRefresh: true,
      });
      setAccessToken(data.accessToken);
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen vm-bg vm-text flex flex-col justify-center px-5 py-12">
      <div className="mx-auto w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <Link href="/" className="text-xs font-semibold text-[var(--vm-accent-text)] hover:underline">
            ← Back to VyapaarMitra
          </Link>
          <ThemeToggle compact />
        </div>

        <div className="rounded-3xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-7 shadow-sm space-y-5">
          <div>
            <h1 className="text-2xl font-bold">Register Your Restaurant</h1>
            <p className="mt-1 text-xs text-[var(--vm-text-secondary)]">
              Provisions an isolated multi-tenant workspace with your first outlet and Table 01 QR code.
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-3.5">
            {[
              { key: 'businessName', label: 'Restaurant / Business Name', placeholder: 'e.g. Royal Tandoor Café' },
              { key: 'outletName', label: 'Primary Outlet Name', placeholder: 'e.g. Indiranagar Outlet' },
              { key: 'city', label: 'City', placeholder: 'Bengaluru' },
              { key: 'fullName', label: 'Owner Full Name', placeholder: 'Your name' },
              { key: 'email', label: 'Work Email', placeholder: 'owner@restaurant.in', type: 'email' },
              { key: 'password', label: 'Password (min 8 chars)', placeholder: '••••••••', type: 'password' },
            ].map((f) => (
              <div key={f.key}>
                <label className="block text-xs font-semibold text-[var(--vm-text-secondary)]">{f.label}</label>
                <input
                  type={f.type || 'text'}
                  required
                  placeholder={f.placeholder}
                  value={form[f.key as keyof typeof form]}
                  onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[var(--vm-border)] bg-[var(--vm-bg)] px-3.5 py-2.5 text-sm"
                />
              </div>
            ))}

            {error && <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[var(--vm-accent)] py-3 text-sm font-semibold text-white transition hover:bg-[var(--vm-accent-hover)] disabled:opacity-50"
            >
              {loading ? 'Provisioning Workspace...' : 'Create Restaurant Workspace'}
            </button>
          </form>

          <p className="text-center text-xs text-[var(--vm-text-secondary)]">
            Already registered?{' '}
            <Link href="/login" className="font-semibold text-[var(--vm-accent-text)] hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
