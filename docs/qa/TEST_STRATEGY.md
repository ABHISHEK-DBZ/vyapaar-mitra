# VyapaarMitra — QA Test Strategy & Acceptance Criteria

## 1. Testing Pyramid
1. **Unit Tests (Vitest / Jest):** Order total/tax/discount math, inventory recipe calculations, RBAC permission checks, deterministic AI intent/tool parsing, webhook signature verification.
2. **Integration & Isolation Tests:** Real PostgreSQL 17 database tests exercising NestJS services/endpoints:
   - Auth registration, login, refresh rotation, revocation.
   - Multi-tenant isolation (Tenant A vs Tenant B).
   - RBAC enforcement (Kitchen Staff blocked from finance/settings; Cashier blocked from owner actions).
   - Transactional inventory reservation, consumption, and cancellation release.
   - Idempotent order creation (duplicate `Idempotency-Key` returns single order).
   - Webhook deduplication.
3. **End-to-End Acceptance Tests (Tests A–H):**
   - Full Table 07 QR -> Hindi Mitra AI ordering -> Two Paneer Tikka + One Butter Naan -> PostgreSQL persistence -> Inventory reservation -> Outbox event -> Real-time KDS & Dashboard appearance -> Vyapaar AI query & confirmed stock adjustment -> KDS status progression -> POS bill -> Cash/Simulated payment -> Paid collection KPI update.

## 2. QA Gate Definitions
A feature is marked `TESTED` only after automated or verified end-to-end execution passes with database state verified. `PRODUCTION_READY` is reserved for features that also complete security, operational, legal, and external partner checks.
