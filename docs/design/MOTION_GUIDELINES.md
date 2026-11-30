# VyapaarMitra — Motion & Interaction Guidelines

## 1. Philosophy
Motion in VyapaarMitra serves **clarity and spatial continuity**—showing how a customer's table QR order travels to the kitchen and business dashboard, or signaling when Mitra AI is listening vs. processing. Motion never delays an operator from completing a task.

## 2. Libraries
- **Web (`apps/web`, `apps/customer-web`):** `motion/react` (`MotionConfig reducedMotion="user"`) + CSS transitions for simple hover/focus states.
- **Mobile (`apps/mobile`):** Native touch feedback and Reanimated-compatible spring curves.

## 3. Timing & Easing Curves
- **Standard Ease-Out:** `[0.22, 1, 0.36, 1]` (crisp deceleration, zero overshoot).
- **Micro-interactions (hover, press, badges):** `150ms–200ms`.
- **Modals, drawers, tab switches:** `220ms–300ms`.
- **Editorial section reveals:** `400ms–550ms` (`viewport={{ once: true, amount: 0.2 }}`).
- **Voice Listening Orb:** Smooth sinusoidal scale/opacity rings (`1.6s` loop) that stop immediately when mic closes.

## 4. Non-Negotiable Motion Rules
1. Wrap applications in `<MotionConfig reducedMotion="user">` so users with `prefers-reduced-motion: reduce` receive instant opacity transitions without spatial motion.
2. Never animate a fake success checkmark before the backend API returns `200/201`.
3. Never hijack scroll or force long intro animations before content is interactive.
4. Animate only GPU-composited properties (`transform`, `opacity`).
