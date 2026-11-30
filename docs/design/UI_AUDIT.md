# VyapaarMitra — Comprehensive UI/UX Design Audit

**Date:** 2026-11-30  
**Scope:** `apps/web` (Public Site, Auth, Merchant Dashboard), `apps/customer-web` (Mitra AI QR PWA), `apps/mobile` (Expo React Native)

## 1. Existing Route Inventory & Findings

| Route | App | Current Gaps Identified | Redesign Target |
| :--- | :--- | :--- | :--- |
| `/` | `apps/web` | Single-screen basic hero with static cards; no dark mode; no editorial display font; missing problem narrative, interactive ecosystem flow, FAQ accordion, and multi-column footer | Cinematic editorial homepage (`Instrument Serif` + `Manrope`), animated QR→Mitra→Dashboard→KDS hero visualization, 14+ narrative sections, interactive FAQ, Light/Dark theme |
| `/product/*`, `/integrations`, `/solutions/*`, `/security`, `/pricing`, `/about`, `/contact`, `/faq` | `apps/web` | Missing dedicated explainer pages | Complete dedicated & dynamic product storytelling routes with tailored layouts and real module linkages |
| `/login`, `/signup` | `apps/web` | Centered utilitarian card only; lacks brand storytelling and dark mode | Split-screen editorial auth layout with Light/Dark theme and clear demo role switcher |
| `/dashboard` | `apps/web` | Functional API wiring, but lacks Dark mode, Recharts analytics visualizations, Quick POS order builder, Add Menu Item dialog, order search/filter bar, collapsible sidebar, and mobile nav drawer | Executive-grade SaaS command centre with Light/Dark theme, theme-aware Recharts charts, interactive POS drawer, Add Menu modal, search/filters, and responsive mobile nav |
| `/t/[token]` | `apps/customer-web` | Functional QR/voice/cart/SSE, but uses default system font, no dark mode, basic mic button without expressive waveform motion, no menu search | Consumer-grade hospitality ordering UI with `Manrope` + `Instrument Serif` + `Noto Sans Devanagari`, animated voice orb, menu search, Light/Dark theme, and refined order timeline |
| `app/index.tsx`, `app/t/[token].tsx` | `apps/mobile` | Basic native styling | Aligned with shared warm ivory / deep charcoal / emerald tokens and generous touch targets |

## 2. Core Systemic Fixes Required
1. **Typography:** Replace generic system sans with `Manrope` (UI), `Instrument Serif` (editorial display accents), `Noto Sans Devanagari` (crisp Hindi/Marathi rendering), and `JetBrains Mono` (INR `₹` tabular figures, order codes).
2. **Semantic Light & Dark Theme:** Introduce CSS custom properties (`--vm-bg`, `--vm-surface`, `--vm-surface-elevated`, `--vm-text`, `--vm-text-secondary`, `--vm-border`, `--vm-accent`) controlled by a persistent `ThemeProvider` (Light / Dark / System) so no page has jarring white cards in dark mode.
3. **Motion System:** Implement restrained, GPU-composited `motion/react` animations with `prefers-reduced-motion` support for hero storytelling, voice waveforms, modals, and live order arrival.
