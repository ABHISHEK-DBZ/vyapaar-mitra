# VyapaarMitra — System Architecture

## 1. Architectural Style
**Modular Monolith API + Dedicated Worker + Multi-Surface Frontend Monorepo** managed with `pnpm` workspaces and `Turborepo`.

```text
+-----------------------+  +-----------------------+  +-----------------------+
|   Public Website &    |  |   Mitra AI Customer   |  |   Mitra AI Mobile     |
|  Merchant Dashboard   |  |      Web (PWA)        |  |  (React Native/Expo)  |
|   (apps/web :3000)    |  | (apps/customer-web    |  |    (apps/mobile)      |
|                       |  |        :3001)         |  |                       |
+-----------+-----------+  +-----------+-----------+  +-----------+-----------+
            |                          |                          |
            +--------------------------+--------------------------+
                                       | HTTPS / REST (/api/v1) + SSE
                                       v
                        +-----------------------------+
                        |   VyapaarMitra API (NestJS) |
                        |       (apps/api :4000)      |
                        |  Auth/RBAC | Tenant Guard   |
                        |  Menu | Inventory | Orders  |
                        |  KDS | POS | Payments       |
                        |  Mitra AI | Vyapaar AI      |
                        |  Integrations | Privacy     |
                        +--------------+--------------+
                                       |
               +-----------------------+-----------------------+
               |                                               |
               v                                               v
  +-------------------------+                     +-------------------------+
  |   PostgreSQL 17 (Core)  |                     |  Worker (apps/worker)   |
  |  Prisma ORM + Outbox    |<--- polls outbox ---|  Outbox Publisher       |
  |  Row-Level Isolation    |                     |  Webhook Retries        |
  +-------------------------+                     |  Notifications/Reports  |
                                                  +-------------------------+
```

## 2. Monorepo Layout
- `apps/api`: NestJS REST API (`/api/v1`), OpenAPI Swagger (`/api/docs`), SSE real-time stream, transactional outbox writer, AI orchestrator.
- `apps/worker`: Background worker polling `outbox_events`, dispatching real-time notifications, processing webhook retries with exponential backoff & dead-letter tracking.
- `apps/web`: Next.js App Router application hosting both the **Public Website** (`/`, `/features`, `/mitra-ai`, `/vyapaar-ai`, `/pricing`, `/about`, `/contact`, `/faq`, `/docs`, `/legal/*`, `/login`, `/signup`) and the **Merchant Dashboard** (`/dashboard/*` including Overview, Vyapaar AI, Orders, KDS, Menu, Inventory, POS, Billing, Payments, Transactions, Customers, Expenses, Reports, Suppliers, Staff, Integrations, Notifications, Settings). Keeping Public & Dashboard in cleanly separated route groups (`(public)` and `(dashboard)`) with distinct layouts/auth boundaries avoids duplicate Next.js build overhead while keeping public marketing completely isolated from authenticated merchant data.
- `apps/customer-web`: Dedicated Next.js PWA (`:3001`) for zero-install **Mitra AI QR Customer Experience** (`/t/[token]`, `/demo`, `/privacy`, `/.well-known/assetlinks.json`, `/.well-known/apple-app-site-association`).
- `apps/mobile`: React Native + Expo Router mobile app for **Mitra AI** (QR scanner, App Links / Universal Links, voice ordering, cart, live order tracking).
- `packages/database`: Prisma schema, migrations, client export, and `Spice Garden — Demo Restaurant` seed script.
- `packages/shared-types`: Shared TypeScript DTOs, enums, role permissions, and API response envelopes.
- `packages/validation`: Shared Zod schemas for auth, menu, orders, inventory, AI tools, and webhooks.
- `packages/design-tokens`: Shared color, typography, spacing, radius, and motion tokens.
- `packages/i18n`: Language capability registry (`en-IN`, `hi-IN`, `mr-IN`) and UI translation dictionaries.

## 3. Multi-Tenant Isolation
- Every tenant-owned table has a mandatory `tenantId` foreign key indexed for fast scoped queries.
- Authenticated merchant requests derive `tenantId` exclusively from the signed JWT / active membership record (never from client-supplied headers or body).
- Guest QR requests derive `tenantId`, `restaurantId`, `outletId`, and `tableId` exclusively from the server-side `guest_sessions` / `qr_codes` lookup.
- Cross-tenant access attempts return `403 Forbidden` or `404 Not Found` and are verified by automated tenant-isolation tests.

## 4. Transactional Outbox & Real-Time Architecture
1. Order creation, KDS status transition, menu availability toggle, payment confirmation, or low-stock alert executes inside a single Prisma `$transaction`.
2. Within that exact same transaction, an `OutboxEvent` row is inserted (`PENDING`).
3. Only after PostgreSQL commits the transaction does the event become visible to the in-process EventEmitter + `apps/worker` outbox processor.
4. Connected merchant dashboards, KDS screens, and customer order trackers receive live updates over Server-Sent Events (SSE) scoped strictly to their `tenantId` / `outletId` / `guestSessionId`, with automatic reconnect and polling fallback.

## 5. AI Orchestration & Security
- **Provider-Independent Adapter:** Supports OpenAI-compatible / Gemini LLM APIs when configured via environment variables, plus a built-in **Deterministic Fallback Engine** so Mitra AI and Vyapaar AI remain fully functional without external keys.
- **Allowlisted Tool Layer:** Both agents execute strictly typed, Zod-validated backend service methods. Neither agent can run arbitrary SQL.
- **Explicit Confirmation:** Mitra AI requires explicit order confirmation before creating an order; Vyapaar AI creates a pending confirmation token/card for write operations (inventory adjustments, expenses, menu toggles) and writes an `AuditLog` upon execution.
