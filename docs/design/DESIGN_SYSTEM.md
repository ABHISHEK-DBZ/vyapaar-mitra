# VyapaarMitra — Design System & Motion Guidelines

## 1. Visual Identity
- **Aesthetic:** Warm, trustworthy, commercial-grade Indian SaaS — deep ink structure, warm off-white surfaces, high-contrast emerald/teal primary actions, and restrained amber/crimson operational signals.
- **Avoids:** Neon cyberpunk gradients, gratuitous glassmorphism, cluttered KPI grids, or generic dark-mode-only AI tropes.

## 2. Color Tokens (`packages/design-tokens`)
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--vm-ink-950` | `#0F172A` | Primary headings, sidebar surface, high-contrast text |
| `--vm-ink-700` | `#334155` | Secondary body text |
| `--vm-ink-500` | `#64748B` | Muted metadata, table headers |
| `--vm-surface-bg` | `#F8F7F4` | Warm neutral application canvas |
| `--vm-surface-card` | `#FFFFFF` | Elevated cards, modals, tables |
| `--vm-border` | `#E2E8F0` | Subtle structural borders |
| `--vm-emerald-600` | `#059669` | Primary CTA, confirmed status, active indicators |
| `--vm-emerald-700` | `#047857` | Primary hover state |
| `--vm-amber-600` | `#D97706` | Pending orders, low stock warnings, simulated payment badge |
| `--vm-rose-600` | `#E11D48` | Cancelled orders, critical errors, destructive confirmations |

## 3. Typography & Layout
- **Fonts:** `Plus Jakarta Sans` (display/headings), `Inter` (UI/body), `JetBrains Mono` (order numbers, currency `₹`, timestamps).
- **Tabular Numerals:** Always apply `font-variant-numeric: tabular-nums` on prices, KPI totals, and timers.
- **Touch Targets:** Minimum `44px x 44px` on customer QR web, mobile, and Kitchen Display System (KDS) controls.
- **Accessibility:** Target WCAG 2.2 AA contrast (>= 4.5:1 for normal text), visible focus rings, ARIA live regions for voice transcripts and order status updates.

## 4. Motion Guidelines (`docs/design/MOTION_GUIDELINES.md`)
- **Library:** `motion` (Motion for React) on web; `react-native-reanimated` on mobile.
- **Timing:** Short, crisp durations (`150ms–250ms`, ease-out cubic `[0.22, 1, 0.36, 1]`).
- **Voice Indicators:** Pulsing ring + smooth equalizer bars while listening; distinct waveform while speaking; immediate cancel/stop control.
- **Reduced Motion:** Always respect `prefers-reduced-motion: reduce` by replacing transforms with instant opacity transitions.
- **Honesty Rule:** Never animate a fake success state before the backend transaction confirms.
