'use client';

import { motion } from 'motion/react';

export type VoiceOrbState =
  | 'idle'
  | 'requesting'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'muted'
  | 'error';

interface MitraVoiceOrbProps {
  state: VoiceOrbState;
  amplitude?: number; // 0..1 real microphone level
}

export function MitraVoiceOrb({ state, amplitude = 0 }: MitraVoiceOrbProps) {
  const clampedAmp = Math.min(1, Math.max(0, amplitude));
  const listeningScale = state === 'listening' ? 1.06 + clampedAmp * 0.22 : state === 'speaking' ? 1.08 : 1;

  const gradientClass =
    state === 'error'
      ? 'from-rose-400 via-amber-400 to-rose-500'
      : state === 'muted'
        ? 'from-slate-400 via-slate-500 to-slate-600 opacity-75'
        : 'from-yellow-300 via-emerald-400 via-teal-400 to-cyan-400';

  return (
    <div className="relative flex h-64 w-64 items-center justify-center">
      {/* Outer Ambient Ring */}
      <motion.div
        animate={{
          scale: state === 'listening' ? 1.15 + clampedAmp * 0.3 : state === 'speaking' ? [1.08, 1.24, 1.08] : [1, 1.06, 1],
          opacity: state === 'muted' ? 0.15 : state === 'listening' ? 0.45 : 0.28,
        }}
        transition={
          state === 'speaking'
            ? { duration: 1.5, repeat: Infinity, ease: 'easeInOut' }
            : state === 'idle'
              ? { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }
              : { duration: 0.12 }
        }
        className="absolute h-56 w-56 rounded-full bg-gradient-to-tr from-yellow-300/35 via-emerald-400/35 to-cyan-400/35 blur-xl"
      />

      {/* Secondary Crisp Ring */}
      <motion.div
        animate={{
          scale: state === 'listening' ? 1.08 + clampedAmp * 0.18 : 1.04,
          rotate: state === 'processing' ? 360 : 0,
        }}
        transition={
          state === 'processing'
            ? { duration: 3, repeat: Infinity, ease: 'linear' }
            : { duration: 0.15 }
        }
        className={`absolute h-48 w-48 rounded-full border-2 ${
          state === 'error'
            ? 'border-rose-400/60'
            : state === 'processing'
              ? 'border-dashed border-emerald-400/70'
              : 'border-emerald-300/50'
        }`}
      />

      {/* Core Luminous Gradient Orb */}
      <motion.div
        animate={{
          scale: listeningScale,
          rotate: state === 'processing' ? [0, 180, 360] : 0,
        }}
        transition={
          state === 'processing'
            ? { duration: 4, repeat: Infinity, ease: 'linear' }
            : { type: 'spring', stiffness: 220, damping: 18 }
        }
        className={`relative h-40 w-40 rounded-full bg-gradient-to-br ${gradientClass} shadow-2xl shadow-emerald-500/30`}
      >
        <div className="absolute inset-2 rounded-full bg-gradient-to-tl from-white/40 via-transparent to-yellow-200/30" />
        <div className="absolute inset-5 rounded-full bg-gradient-to-br from-cyan-300/30 via-transparent to-emerald-600/20 blur-sm" />
      </motion.div>
    </div>
  );
}
