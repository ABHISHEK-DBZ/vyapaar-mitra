# VyapaarMitra — API Contract (`/api/v1`)

## Conventions
- **Base Path:** `/api/v1`
- **Interactive Spec:** Swagger/OpenAPI at `/api/docs` (JSON at `/api/docs-json`).
- **Response Envelope:**
  - Success: `{ "success": true, "data": ..., "meta": { "requestId": "...", "timestamp": "..." } }`
  - Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... }, "meta": { "requestId": "..." } }`
- **Idempotency:** Sensitive write endpoints (`POST /orders`, `POST /guest/orders`, `POST /payments`) accept `Idempotency-Key` header and deduplicate replays atomically.
- **Auth:**
  - Merchant APIs: `Authorization: Bearer <accessToken>` + rotating `HttpOnly; SameSite=Lax` refresh cookie (`vm_refresh`).
  - Guest QR APIs: `X-Guest-Session: <sessionToken>` issued by `POST /api/v1/qr/resolve/:token`.

## Endpoint Groups

| Domain | Endpoints |
| :--- | :--- |
| **Health** | `GET /health`, `GET /health/ready` |
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` |
| **Tenant & Onboarding** | `GET /tenants/current`, `PATCH /tenants/settings`, `GET/POST /outlets`, `GET/POST/PATCH /outlets/:outletId/tables`, `POST /tables/:tableId/qr/rotate`, `GET/POST /staff/invitations`, `GET /staff` |
| **Menu & Catalog** | `GET/POST /menu/categories`, `GET/POST/PATCH/DELETE /menu/items`, `PATCH /menu/items/:id/availability` |
| **Inventory & Recipes** | `GET/POST /inventory/suppliers`, `GET/POST /inventory/ingredients`, `POST /inventory/ingredients/:id/adjust`, `GET /inventory/low-stock`, `GET /inventory/movements`, `PUT /inventory/recipes/:menuItemId` |
| **Guest QR & Mitra AI** | `POST /qr/resolve/:token`, `GET /guest/menu`, `POST /guest/mitra/chat`, `POST /guest/orders`, `GET /guest/orders/:orderId`, `POST /guest/feedback`, `POST /guest/privacy/consent` |
| **Orders & KDS** | `GET /orders`, `POST /orders`, `GET /orders/:id`, `PATCH /orders/:id/status`, `GET /kds/tickets`, `PATCH /kds/tickets/:id/status` |
| **POS, Billing & Payments** | `POST /billing/orders/:orderId/bill`, `GET /billing/orders/:orderId/bill`, `POST /payments`, `POST /payments/:id/refund`, `GET /payments/transactions` |
| **Expenses & Customers** | `GET/POST /expenses`, `GET /expenses/categories`, `GET /customers` |
| **Reports & Analytics** | `GET /reports/overview`, `GET /reports/sales`, `GET /reports/items`, `GET /reports/export.csv` |
| **Vyapaar AI** | `POST /ai/vyapaar/chat`, `POST /ai/vyapaar/confirm/:actionId`, `GET /ai/languages` |
| **Integrations & Webhooks** | `GET /integrations`, `PUT /integrations/:provider`, `POST /webhooks/:provider`, `GET /integrations/logs` |
| **Real-Time (SSE)** | `GET /realtime/merchant/stream` (JWT scoped), `GET /realtime/guest/stream` (Guest session scoped) |
| **Privacy & Audit** | `GET /audit-logs`, `POST /privacy/requests`, `GET /privacy/requests` |
