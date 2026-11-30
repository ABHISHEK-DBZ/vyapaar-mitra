import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

const FAQ_ITEMS = [
  { q: 'Does VyapaarMitra work without customers installing an app?', a: 'Yes. Scanning any table QR code opens Mitra AI directly in mobile Chrome or Safari as a fast PWA. Native App Links / Universal Links are also configured for the Mitra AI Expo app.' },
  { q: 'What happens if an external LLM or speech API key is not configured?', a: 'VyapaarMitra includes a deterministic tool-grounded AI engine and browser Web Speech API support with full text fallback, so ordering and merchant queries keep working reliably.' },
  { q: 'How are multiple outlets and staff permissions handled?', a: 'Each tenant can manage multiple outlets with isolated data and 8 granular backend roles (Owner, Manager, Cashier, Kitchen Staff, Inventory Manager, Accountant, Analyst, Super Admin).' },
  { q: 'Are live Zomato, Swiggy, and UPI gateways active out of the box?', a: 'Adapters and HMAC-SHA256 verified webhooks are built in, but live connections require official partner approvals and merchant KYC. Local demos clearly label simulated UPI payments.' },
];

export default function FaqPage() {
  return (
    <div className="min-h-screen vm-bg vm-text">
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-5 py-16 lg:px-8 space-y-8">
        <div className="space-y-3">
          <p className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[var(--vm-accent-text)]">FAQ</p>
          <h1 className="text-4xl font-extrabold tracking-tight">Frequently Asked Questions</h1>
        </div>
        <div className="space-y-4">
          {FAQ_ITEMS.map((item) => (
            <div key={item.q} className="rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-6 space-y-2">
              <h2 className="text-base font-bold">{item.q}</h2>
              <p className="text-sm text-[var(--vm-text-secondary)] leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
