# VyapaarMitra — Feature Matrix (Verified)

Status Legend: `NOT_STARTED` | `IN_PROGRESS` | `IMPLEMENTED` | `TESTED` | `BLOCKED_EXTERNAL_DEPENDENCY` | `PRODUCTION_READY`

| Feature | Description | User Role | Frontend | Backend | Database | Security | Test | External Dependency | Release Readiness |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Multi-Tenant Core | Tenant, Restaurant, Outlet, Table isolation | All | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | None | TESTED |
| Auth & RBAC | scrypt, JWT access + rotating HttpOnly refresh, 8 roles | Merchant/Admin | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | None | TESTED |
| Table QR & Guest Session | Opaque QR tokens, rotation, expiring guest session | Customer/Manager | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | None | TESTED |
| Menu & Catalog | Categories, items, allergens, live availability sync | Manager/Customer | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | None | TESTED |
| Inventory & Recipes | Ingredients, recipes, reserve/consume/release ledger | Manager/Inventory | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | None | TESTED |
| Orders & KDS | Order lifecycle, kitchen tickets, live SSE KDS | All | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | None | TESTED |
| POS & Billing | Bills, configurable tax, cash & simulated UPI, refunds | Cashier/Manager | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | None | TESTED |
| Payments (Live PSP) | Real Razorpay/Cashfree/UPI settlement | Cashier/Owner | IMPLEMENTED | IMPLEMENTED | TESTED | TESTED | TESTED (Webhook) | Merchant PSP KYC & live keys | BLOCKED_EXTERNAL_DEPENDENCY |
| Mitra AI (Web PWA) | Zero-install QR menu, voice/text AI, cart, tracking | Customer | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | Optional LLM/Speech keys (fallback built-in) | TESTED |
| Mitra AI (Mobile Expo) | React Native Expo app, QR scan, deep links, TTS | Customer | IMPLEMENTED | TESTED | TESTED | IMPLEMENTED | NOT_STARTED (device) | Apple/Google store review & EAS signing | BLOCKED_EXTERNAL_DEPENDENCY |
| Vyapaar AI Agent | Voice/text business queries & confirmed write actions | Owner/Manager | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | Optional LLM key (deterministic fallback built-in) | TESTED |
| Real-Time Outbox & SSE | Transactional outbox + SSE live sync + worker | All | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | None | TESTED |
| Expenses & Reports | Expenses CRUD, DB-grounded overview, CSV export | Owner/Accountant | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | None | TESTED |
| Integration Hub | Zomato/Swiggy/PSP status + HMAC webhook dedup | Owner/Admin | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | Zomato/Swiggy partner credentials | BLOCKED_EXTERNAL_DEPENDENCY |
| Privacy & Legal | Consent ledger, DPDP matrix, draft legal docs | All | IMPLEMENTED | TESTED | TESTED | IMPLEMENTED | IMPLEMENTED | Qualified Indian legal counsel review | BLOCKED_EXTERNAL_DEPENDENCY |
| Public Website | Marketing, pricing, legal, login/signup routes | Public | IMPLEMENTED | TESTED | TESTED | IMPLEMENTED | IMPLEMENTED | Production domain & DNS | IMPLEMENTED |
