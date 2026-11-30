'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { QrCode, Mic, ChefHat, BarChart3, CheckCircle2, ArrowRight } from 'lucide-react';

const STAGES = [
  {
    id: 0,
    badge: '01 • Table QR Scan',
    title: 'Guest scans Table 07 QR — zero app install',
    customerLine: 'Browser opens Spice Garden • Table 07 in Hindi / English / Marathi',
    dashboardStatus: 'Waiting for Table 07 order...',
    kdsStatus: 'IDLE',
  },
  {
    id: 1,
    badge: '02 • Mitra AI Voice',
    title: 'Guest speaks naturally in Hindi',
    customerLine: '“Do Paneer Tikka aur ek Butter Naan order kar do.”',
    dashboardStatus: 'Validating live menu prices & 400g Paneer stock...',
    kdsStatus: 'VALIDATING',
  },
  {
    id: 2,
    badge: '03 • Outbox → Kitchen',
    title: 'Order confirmed & dispatched to KDS',
    customerLine: 'Order #SG-1042 confirmed • ₹687.75 (incl. 5% tax)',
    dashboardStatus: 'NEW KDS TICKET • Table 07 • 2× Paneer Tikka, 1× Butter Naan',
    kdsStatus: 'NEW TICKET',
  },
  {
    id: 3,
    badge: '04 • Vyapaar AI Sync',
    title: 'Owner sees live sales & stock in sync',
    customerLine: 'Live tracker: Preparing in Kitchen (est. 14 mins)',
    dashboardStatus: 'Vyapaar AI: Today’s orders updated • Paneer reserved (-400g)',
    kdsStatus: 'PREPARING',
  },
];

export function HeroEcosystem() {
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setStage((prev) => (prev + 1) % STAGES.length);
    }, 4200);
    return () => clearInterval(timer);
  }, []);

  const current = STAGES[stage];

  return (
    <div className="rounded-3xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-5 shadow-sm lg:p-6">
      {/* Stage Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vm-border)] pb-4">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[var(--vm-accent)]" />
          <span className="text-xs font-semibold text-[var(--vm-text)]">Interactive Ecosystem Preview</span>
        </div>
        <span className="rounded-full bg-[var(--vm-surface-elevated)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--vm-text-muted)]">
          Demo data • Spice Garden
        </span>
      </div>

      {/* Connected Dual Surface Visual */}
      <div className="mt-5 grid gap-4 md:grid-cols-12 items-stretch">
        {/* Left: Customer Smartphone (Mitra AI) */}
        <div className="md:col-span-5 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-bg)] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-[11px] text-[var(--vm-text-muted)]">
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--vm-accent-text)]">
                <QrCode className="h-3.5 w-3.5" /> Table 07
              </span>
              <span>हिन्दी • EN • मर</span>
            </div>

            <div className="mt-3 flex items-center gap-2.5">
              <div className="relative flex h-10 w-10 items-center justify-center rounded-full bg-[var(--vm-accent)] text-white">
                {stage === 1 && (
                  <motion.span
                    className="absolute inset-0 rounded-full border-2 border-[var(--vm-accent)]"
                    initial={{ scale: 1, opacity: 0.7 }}
                    animate={{ scale: 1.55, opacity: 0 }}
                    transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }}
                  />
                )}
                <Mic className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-[var(--vm-text)]">Mitra AI</p>
                <p className="text-[11px] text-[var(--vm-text-muted)]">Customer Voice Assistant</p>
              </div>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={stage}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="mt-4 rounded-xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-3 text-xs leading-relaxed text-[var(--vm-text)]"
              >
                {current.customerLine}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[var(--vm-border)] pt-3 text-[11px]">
            <span className="text-[var(--vm-text-muted)]">2× Paneer Tikka, 1× Naan</span>
            <span className="font-mono-num font-bold text-[var(--vm-text)]">₹687.75</span>
          </div>
        </div>

        {/* Center Connector */}
        <div className="hidden md:flex md:col-span-1 flex-col items-center justify-center">
          <div className="h-px w-full bg-[var(--vm-border-strong)] relative">
            <motion.div
              key={stage}
              initial={{ left: '0%', opacity: 0 }}
              animate={{ left: '100%', opacity: [0, 1, 0] }}
              transition={{ duration: 1.1, ease: 'easeInOut' }}
              className="absolute -top-1 h-2 w-2 rounded-full bg-[var(--vm-accent)]"
            />
          </div>
          <ArrowRight className="mt-1 h-3.5 w-3.5 text-[var(--vm-accent)]" />
        </div>

        {/* Right: Merchant Dashboard & KDS */}
        <div className="md:col-span-6 rounded-2xl border border-[var(--vm-border)] bg-[var(--vm-bg)] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ChefHat className="h-4 w-4 text-[var(--vm-accent)]" />
                <span className="text-xs font-bold text-[var(--vm-text)]">VyapaarMitra Command</span>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 font-mono-num text-[10px] font-bold ${
                  stage >= 2
                    ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-[var(--vm-surface-elevated)] text-[var(--vm-text-muted)]'
                }`}
              >
                {current.kdsStatus}
              </span>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={stage}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="mt-3 rounded-xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-3 text-xs text-[var(--vm-text)] space-y-2"
              >
                <p className="font-semibold">{current.dashboardStatus}</p>
                <div className="flex items-center justify-between text-[11px] text-[var(--vm-text-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <BarChart3 className="h-3.5 w-3.5 text-[var(--vm-accent)]" />
                    Real-time SSE Outbox
                  </span>
                  <span className="inline-flex items-center gap-1 text-[var(--vm-accent-text)] font-medium">
                    <CheckCircle2 className="h-3 w-3" /> Synced
                  </span>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 pt-3 border-t border-[var(--vm-border)]">
            <div className="rounded-lg bg-[var(--vm-surface)] p-2">
              <p className="text-[10px] text-[var(--vm-text-muted)]">Paneer Stock</p>
              <p className="font-mono-num text-xs font-bold text-[var(--vm-text)]">{stage >= 2 ? '7.6 kg' : '8.0 kg'}</p>
            </div>
            <div className="rounded-lg bg-[var(--vm-surface)] p-2">
              <p className="text-[10px] text-[var(--vm-text-muted)]">KDS Queue</p>
              <p className="font-mono-num text-xs font-bold text-[var(--vm-text)]">{stage >= 2 ? '1 Active' : '0 Active'}</p>
            </div>
            <div className="rounded-lg bg-[var(--vm-surface)] p-2">
              <p className="text-[10px] text-[var(--vm-text-muted)]">Outlet</p>
              <p className="text-xs font-bold text-[var(--vm-text)]">Mumbai</p>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Stepper Controls */}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STAGES.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setStage(s.id)}
            className={`rounded-xl border px-2.5 py-2 text-left transition ${
              stage === s.id
                ? 'border-[var(--vm-accent)] bg-[var(--vm-accent-soft)]'
                : 'border-[var(--vm-border)] bg-[var(--vm-bg)] hover:border-[var(--vm-border-strong)]'
            }`}
          >
            <p className="font-mono-num text-[10px] font-semibold text-[var(--vm-accent-text)]">{s.badge}</p>
            <p className="mt-0.5 line-clamp-1 text-[11px] font-medium text-[var(--vm-text)]">{s.title}</p>
          </button>
        ))}
      </div>
    </div>
  );
}
