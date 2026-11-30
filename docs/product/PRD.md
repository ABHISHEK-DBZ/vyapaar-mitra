# VyapaarMitra (व्यापारमित्र) — Product Requirements Document (PRD)

**Version:** 1.0  
**Last Updated:** 2026-11-30  
**Status:** Active Engineering Blueprint  
**Primary Market:** India (Currency: INR `₹`, Timezone default: `Asia/Kolkata`)

---

## 1. Executive Summary

VyapaarMitra is a multilingual, voice-first AI operating system for Indian small businesses, launching first for **restaurants, cafés, and food outlets**, and architected to expand into **kirana, grocery, and local retail** verticals.

It unites two specialized AI agents on a single multi-tenant SaaS backend and PostgreSQL database:
- **Mitra AI (Customer-facing):** Accessible immediately via table QR code in any mobile browser (PWA) or via the Mitra AI React Native/Expo mobile app. Customers browse menus, speak or type in English, Hindi, or Marathi (with extensible language registry), ask about dishes/allergens, customize items, confirm orders, track live kitchen progress, and view bills.
- **Vyapaar AI (Business-facing):** Embedded in the VyapaarMitra merchant dashboard. Authorized owners and staff query real sales, pending orders, low stock, collections, and expenses in natural language (voice or text), and execute confirmed write operations (inventory adjustments, expenses, menu availability) with full audit logging.

## 2. Product Vision

*"Your Business. Your Language. Your AI Partner."*

Enable any Indian small business owner and their customers to interact with modern commerce, operations, and analytics effortlessly in their preferred language through voice or touch—without requiring technical expertise or forcing customers to download an app before ordering.

## 3. Problem Statement

1. **Language & Literacy Barriers:** Most restaurant POS and ordering software in India is English-only and menu-heavy, creating friction for both staff and regional-language customers.
2. **Manual Order-Taking Errors:** Paper KOTs and verbal table orders lead to missed customizations, billing discrepancies, and slow table turnover.
3. **Fragmented Tools:** Small restaurants juggle disconnected billing software, manual stock registers, aggregator portals, and WhatsApp chats, leaving owners blind to real-time margins and stockouts.
4. **App-Download Friction:** Customers refuse to install an app just to order at a dine-in table.

## 4. Proposed Solution

A unified multi-tenant cloud platform comprising:
1. **Mitra AI Customer Web (Next.js PWA):** Zero-install QR-resolved ordering with voice + text assistant, live cart, explicit confirmation, and real-time order tracking.
2. **Mitra AI Mobile App (React Native + Expo):** Consumer app with QR scanner, App Links/Universal Links handoff, voice ordering, and live tracking.
3. **VyapaarMitra Merchant Dashboard (Next.js):** Permission-aware command centre with Overview, Vyapaar AI, Orders, Kitchen Display System (KDS), Menu, Inventory & Recipes, POS & Billing, Payments, Transactions, Customers, Expenses, Reports, Suppliers, Staff/RBAC, Integrations, Notifications, and Settings.
4. **Public Website (Next.js):** SEO-friendly marketing site, pricing, documentation, onboarding signup, and legal notices.
5. **Shared NestJS API + Worker + PostgreSQL + Redis:** Tenant-isolated REST API (`/api/v1`), transactional outbox for real-time updates (SSE/WebSocket), deterministic + LLM-adapter AI orchestration, and integration hub.

## 5. Product Goals & 6. Business Objectives

- Reduce manual table order-taking effort and entry errors.
- Remove language barriers between customers and kitchen/service staff.
- Provide unified, database-grounded operational visibility (sales, paid collections, stock, expenses).
- Prevent overselling via transactional recipe-based stock reservation and consumption.
- Enable future vertical expansion (Kirana, Retail) without rewriting core tenant, auth, billing, or AI infrastructure.

*Note: All numeric targets below are proposed baseline targets, not claimed achieved results.*

## 7. Target Market

- **Phase 1 Vertical:** Independent Indian restaurants, cafés, QSRs, cloud kitchens, and multi-outlet food brands (Tier 1, 2, and 3 cities).
- **Future Verticals:** Kirana stores, supermarkets, pharmacies, and local retail shops.

## 8. User Personas

| Persona | Primary Interface | Core Needs |
| :--- | :--- | :--- |
| **Customer** | Mitra AI QR Web / Mobile App | Browse and order quickly in preferred language without mandatory signup; track order status and bill. |
| **Restaurant Owner** | Merchant Dashboard + Vyapaar AI | Real-time sales, paid collections, expenses, multi-outlet visibility, staff control, voice queries. |
| **Manager** | Merchant Dashboard + Vyapaar AI | Daily operations, menu availability, inventory/suppliers, order exceptions. |
| **Cashier** | POS & Billing | Fast dine-in/takeaway billing, tax/discount calculation, payment recording, receipt printing. |
| **Kitchen Staff** | Kitchen Display System (KDS) | High-visibility tickets, customizations, prep notes, touch-friendly status updates (Accept -> Prep -> Ready -> Completed). |
| **Platform Admin** | Admin API / Console | Tenant lifecycle, plan management, support, platform health. |

## 9. User Journeys

Detailed step-by-step journeys are documented in [USER_JOURNEYS.md](file:///c:/Users/Abhishek/Downloads/vyparmitra/docs/product/USER_JOURNEYS.md).

## 10. Functional Requirements

- **FR-01 Multi-Tenant SaaS:** Complete tenant isolation across organizations, restaurants, outlets, tables, menus, orders, inventory, payments, and files.
- **FR-02 Auth & RBAC:** Registration, login, Argon2id/scrypt password hashing, short-lived JWT access tokens + rotating HttpOnly refresh tokens, session revocation, 8 granular roles enforced server-side.
- **FR-03 Table QR & Guest Sessions:** Opaque unpredictable QR tokens resolved server-side to tenant/restaurant/outlet/table; rotatable/revocable; explicit expiring guest session without forced registration.
- **FR-04 Mitra AI Ordering:** Multilingual voice (STT/TTS with browser + provider adapter) and text fallback; grounded strictly in live DB menu/prices/availability/allergens; explicit order readback & confirmation before creation; idempotent submission.
- **FR-05 Order & KDS Lifecycle:** `PENDING -> ACCEPTED -> PREPARING -> READY -> SERVED/COMPLETED` (plus controlled `CANCELLED`), atomic kitchen ticket creation, real-time KDS broadcast via transactional outbox.
- **FR-06 Recipe-Based Inventory:** Ingredient stock tracking, recipe mappings, transactional stock reservation on order placement, consumption on completion/prep, release on cancellation, immutable movement ledger.
- **FR-07 POS, Billing & Payments:** Configurable tax rates, permissioned discounts, cash recording, clearly labelled simulated UPI/gateway demo mode, webhook signature verification and idempotency for production PSPs.
- **FR-08 Vyapaar AI Business Agent:** Allowlisted read/write business tools, RBAC & tenant scoped, mandatory explicit confirmation UI/flow for write operations (stock adjustment, expense, menu toggle), audit logged, deterministic fallback when no LLM key is configured.
- **FR-09 Reports & Analytics:** Real DB-derived daily/range sales, item/category sales, payment channels, expenses, refunds, CSV export, print-friendly views.
- **FR-10 Integration Hub:** Adapter architecture for Zomato, Swiggy, PSPs, SMS/Email/WhatsApp with explicit status (`NOT_CONFIGURED`, `PENDING_APPROVAL`, `SANDBOX`, `CONNECTED`, `ERROR`, `DISABLED`).
- **FR-11 Privacy & Consent:** Purpose-specific notices, consent records, voice opt-in (no raw audio retention by default), privacy request workflow.

## 11. Non-Functional Requirements

- **Security:** OWASP ASVS 5.0.0 baseline, parameterized queries, strict tenant scoping, Helmet/CSP headers, rate limiting, no secrets in Git.
- **Reliability:** Transactional outbox for events; idempotency keys on order creation and payment recording; graceful degradation when external LLM/speech APIs are unconfigured.
- **Performance Targets (Proposed):** API P95 < 250ms for menu/order reads; KDS real-time propagation < 1s on local network; initial QR customer page load < 2s on 4G.
- **Accessibility:** Target WCAG 2.2 AA (keyboard navigation, ARIA labels, contrast, reduced motion, 44px+ touch targets).
- **Localization:** English primary UI; Hindi (`hi-IN`), English (`en-IN`), Marathi (`mr-IN`) verified in language capability registry, extensible to additional Indian languages.

## 12. Product Modules & 13. Feature Dependencies

See [FEATURE_MATRIX.md](file:///c:/Users/Abhishek/Downloads/vyparmitra/docs/product/FEATURE_MATRIX.md) for the complete module-by-module status and dependency matrix.

## 14. Success Metrics (Proposed Targets — Baseline TBD)

- Order placement completion rate via QR web (Target: >= 75% of menu viewers who start cart).
- Voice-to-order accuracy without manual correction (Target: >= 85% for supported languages).
- Duplicate order rate under double-tap / retry (Target: 0%).
- Cross-tenant data leakage incidents (Target: 0).

## 15. Risks and Assumptions

| Risk | Mitigation |
| :--- | :--- |
| Browser Web Speech API varies across iOS Safari / Android Chrome / Desktop | Maintain explicit capability registry, provider adapter interface, and first-class text fallback. |
| External LLM / Payment / Zomato / Swiggy credentials unavailable in local env | Implement deterministic AI fallback, clearly labelled simulated payment mode, and sandbox/unconfigured integration adapters. |
| Concurrent orders racing on last unit of stock | Use PostgreSQL transactions with row-level locking (`SELECT ... FOR UPDATE`) and reservation ledger. |
| Prompt injection via untrusted menu text or customer input | Strict allowlisted tool layer, Zod schema validation, role/tenant checks in business services, never execute raw SQL. |

## 16. MVP Scope, 17. Release Scope & 18. Future Roadmap

See [ROADMAP.md](file:///c:/Users/Abhishek/Downloads/vyparmitra/docs/product/ROADMAP.md).

## 19. Acceptance Criteria

Defined by non-negotiable Acceptance Tests A–H in the master specification and tracked in `docs/qa/ACCEPTANCE_CRITERIA.md`.

## 20. Out-of-Scope for Initial Release

- Full Kirana/Grocery barcode POS and customer udhaar ledger (schema/module seam prepared; full vertical deferred to Release 2).
- Live production Zomato/Swiggy order sync (blocked on official partner credentials & onboarding).
- Live real-money UPI/card settlement (blocked on merchant PSP KYC & live keys).
- App Store / Google Play store publication (external review process; Expo build config prepared).
