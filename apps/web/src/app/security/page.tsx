import { ShieldCheck, Lock, KeyRound, Database, FileCheck2 } from 'lucide-react';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

const CONTROLS = [
  { icon: Database, title: 'Strict Multi-Tenant Isolation', desc: 'Tenant context is derived exclusively from signed JWTs or server-verified guest QR sessions. Cross-tenant isolation is verified by automated tests.' },
  { icon: KeyRound, title: '8-Role Backend RBAC', desc: 'Every API route enforces permissions server-side across Owner, Manager, Cashier, Kitchen Staff, Inventory Manager, Accountant, and Analyst roles.' },
  { icon: Lock, title: 'Modern Auth & Session Security', desc: 'Salted scrypt password hashing, short-lived JWT access tokens, rotating HttpOnly refresh cookies with token-reuse family revocation, and Helmet headers.' },
  { icon: ShieldCheck, title: 'Controlled AI Tool Execution', desc: 'Neither Mitra AI nor Vyapaar AI can run raw SQL. Write operations require explicit human confirmation and emit immutable AuditLog records.' },
  { icon: FileCheck2, title: 'DPDP Privacy Controls', desc: 'Zero mandatory account creation for dine-in QR guests, explicit consent records, no default raw voice audio storage, and structured privacy request workflows.' },
];

export default function SecurityPage() {
  return (
    <div className="min-h-screen vm-bg vm-text">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-5 py-16 lg:px-8 space-y-10">
        <div className="max-w-2xl space-y-3">
          <p className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[var(--vm-accent-text)]">Security &amp; Privacy</p>
          <h1 className="text-4xl font-extrabold tracking-tight">
            Built to handle your business <span className="font-display italic font-normal text-[var(--vm-accent)]">with care.</span>
          </h1>
          <p className="text-sm text-[var(--vm-text-secondary)] leading-relaxed">
            Engineered using OWASP ASVS 5.0.0 as a verification reference and aligned with Indian DPDP Act 2023 readiness principles. Formal third-party audits and legal counsel review are required before public production claims.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {CONTROLS.map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.title} className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-6 space-y-2.5">
                <Icon className="h-5 w-5 text-[var(--vm-accent)]" />
                <h2 className="text-base font-bold">{c.title}</h2>
                <p className="text-xs leading-relaxed text-[var(--vm-text-secondary)]">{c.desc}</p>
              </div>
            );
          })}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
