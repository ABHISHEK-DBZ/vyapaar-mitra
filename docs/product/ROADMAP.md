# VyapaarMitra — Development Roadmap

## Phase 0: Discovery & Product Planning (Current)
- Workspace & environment audit (Node v26.7, PostgreSQL 17 running locally, Git 2.50).
- PRD, User Journeys, Feature Matrix, System Architecture, Database ERD, API Contract, Security Architecture, Threat Model, Legal Compliance Matrix, Design System, Motion Guidelines, QA Strategy.

## Phase 1: Platform Foundation
- pnpm workspaces + Turborepo monorepo (`apps/api`, `apps/worker`, `apps/web`, `apps/customer-web`, `apps/mobile`, `packages/*`).
- Shared TypeScript config, Zod validation schemas, API contracts, design tokens, i18n language registry.
- Prisma ORM schema for PostgreSQL 17 with migrations and `Spice Garden — Demo Restaurant` seed script.
- Docker Compose (`postgres`, `redis`, `api`, `worker`, `web`, `customer-web`) and GitHub Actions CI workflow.

## Phase 2: Tenant, Auth & Onboarding
- NestJS modular monolith with Argon2/scrypt password hashing, JWT access + rotating HttpOnly refresh cookies, session revocation, RBAC guards (8 roles), tenant isolation middleware.
- Business registration, restaurant/outlet/table onboarding, staff invitations.

## Phase 3: Merchant Operations
- Menu & catalog CRUD (categories, items, variants, modifiers, allergens, availability).
- Inventory, suppliers, recipes, transactional stock reservation/consumption/release ledger.
- Orders, KDS tickets, POS billing, cash & simulated payments, expenses, customers, reports with CSV export.

## Phase 4: Mitra AI QR Customer Experience
- Opaque QR token generation/rotation/revocation & server-side guest session resolution.
- Next.js Customer Web PWA (`apps/customer-web`) with zero-install QR ordering, language selector, cart, checkout, and live order tracking.
- React Native + Expo mobile app (`apps/mobile`) with QR scanner, App Links / Universal Links config, voice & menu ordering.

## Phase 5: Real-Time Connectivity
- Transactional outbox table + worker publisher + Server-Sent Events (SSE) / WebSocket gateway.
- Live KDS, live Merchant Dashboard KPIs & orders, live Customer order status tracker, with automatic reconnection & polling fallback.

## Phase 6: Voice & Multilingual AI
- Mitra AI & Vyapaar AI orchestration service with allowlisted tool registry, prompt-injection guardrails, and deterministic fallback (works without external LLM keys).
- Browser Web Speech API STT/TTS + provider adapter interface for Hindi (`hi-IN`), English (`en-IN`), Marathi (`mr-IN`), with editable transcripts and text fallback.

## Phase 7: Business Intelligence & Integration Hub
- Real DB-grounded analytics, charts, CSV exports, and Vyapaar AI write-confirmation flows with audit logs.
- Integration Hub with Zomato, Swiggy, and PSP adapters (sandbox/unconfigured states, webhook signature verification, idempotency, sync logs).

## Phase 8: Legal, Security & Hardening
- DPDP Act 2023 / Rules 2025 compliance matrix & draft legal policies (explicitly marked for legal counsel review).
- Privacy consent records & customer rights endpoints.
- Automated unit, integration, tenant-isolation, and E2E tests (including full Table 07 acceptance test).

## Phase 9: Production Release Preparation
- Production AWS Mumbai (`ap-south-1`) reference deployment guide, backup/restore runbook, monitoring, and EAS mobile build config.

## Future Verticals (Post-Release 1)
- **Release 2 — Kirana & Grocery Module:** Product barcode/SKU catalog, expiry/batch tracking, customer ledger, voice bookkeeping.
- **Release 3 — Local Retail Module:** Size/color variants, returns, supplier PO automation.
