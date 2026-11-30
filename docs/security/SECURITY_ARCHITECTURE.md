# VyapaarMitra — Security Architecture & Threat Model

**Reference Standard:** OWASP ASVS 5.0.0 (Web & API) + OWASP MASVS (Mobile)  
**Note:** Planning controls does not constitute security certification; controls are verified through automated tests and checklists in `docs/security/SECURITY_CHECKLIST.md`.

## 1. Identity & Session Controls
- **Password Hashing:** `scrypt` (Node.js native `crypto.scrypt` with 16-byte random salt, N=16384, r=8, p=1, timing-safe comparison) or Argon2id — zero native build failure risk across Windows/Linux containers.
- **Tokens:** Short-lived JWT Access Token (`15m`, HS256 signed with env secret) + rotating opaque Refresh Token (`7d`, SHA-256 hashed in `refresh_tokens` table, delivered via `HttpOnly; SameSite=Lax; Secure` cookie on web and SecureStore on Expo mobile).
- **Revocation:** Logout and token-reuse detection revoke the session family immediately.
- **RBAC:** 8 roles (`PLATFORM_SUPER_ADMIN`, `TENANT_OWNER`, `RESTAURANT_MANAGER`, `CASHIER`, `KITCHEN_STAFF`, `INVENTORY_MANAGER`, `ACCOUNTANT`, `READ_ONLY_ANALYST`) enforced via NestJS `@Roles()` / `@Permissions()` guards on every endpoint.

## 2. Multi-Tenant & Guest Isolation
- **Merchant Tenant Context:** Extracted exclusively from validated JWT + DB membership. Client headers/body `tenantId` are ignored.
- **Guest QR Context:** Opaque 256-bit random QR token hashed/stored in `qr_codes`, resolved server-side to `(tenantId, restaurantId, outletId, tableId)`. Guest session tokens expire after 4 hours and cannot access any other table's or tenant's orders.

## 3. AI & Prompt-Injection Controls
- AI agents never receive direct DB credentials or SQL execution tools.
- Every tool call passes Zod schema validation + tenant/role authorization inside the NestJS business service.
- Menu item descriptions and user inputs are treated as untrusted data; system instructions cannot be overridden.
- All Vyapaar AI write operations require an explicit, server-tracked confirmation token and emit an `AuditLog`.

## 4. Webhook & Payment Security
- Incoming provider webhooks verify HMAC-SHA256 signatures and replay timestamps before processing.
- Every webhook event ID is deduplicated via unique constraint in `webhook_events`.
- Raw card data is never stored or logged.

## 5. Threat Model Summary (STRIDE)
| Threat | Surface | Mitigation |
| :--- | :--- | :--- |
| Cross-Tenant Data Access | REST API / SSE / Reports | Mandatory `tenantId` scoping in all Prisma queries; automated isolation tests. |
| Table QR Spoofing / Tampering | `/t/[token]` | 32-byte crypto-random opaque tokens; rotation/revocation; server-side outlet/table validation. |
| Duplicate Orders / Payments | Checkout / Webhooks | `Idempotency-Key` table with unique `(tenantId, key)` + DB transactions. |
| Privilege Escalation | Staff Dashboard | Backend RBAC guards independent of UI navigation hiding. |
| Stock Overselling Race | Concurrent QR Orders | PostgreSQL `$transaction` with atomic stock reservation checks. |
| Prompt Injection | Mitra AI / Vyapaar AI | Allowlisted service tools, no raw SQL, confirmation gate on mutations. |
