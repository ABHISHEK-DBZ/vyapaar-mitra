# VyapaarMitra — User Journeys

## Journey 1: Customer QR Dine-In Ordering (Zero-Install Web & App Link)

1. Customer sits at **Table 07** at *Spice Garden — Mumbai Outlet* and scans the table QR code (`https://order.<domain>/t/<opaque-token>`).
2. If the Mitra AI native app is installed and App Links / Universal Links are verified, the native app opens directly to the restaurant & Table 07 context. Otherwise, the mobile browser opens the Mitra AI Customer Web PWA.
3. Backend resolves `<opaque-token>` server-side, validates tenant/restaurant/outlet/table active status, and issues an expiring **Guest Session**.
4. Customer sees restaurant welcome banner, Table 07 badge, and language selector (`English`, `हिन्दी`, `मराठी`).
5. Customer taps **Mitra AI** (voice or text) or browses the live categorized menu (with Veg/Non-Veg badges, spice level, allergens, prices in `₹`, and live availability).
6. Customer speaks (after granting microphone permission on demand) or types: *"Mujhe kuch spicy vegetarian khana hai"* -> Mitra AI queries real DB menu -> suggests available spicy veg dishes -> customer asks for *"Two Paneer Tikka and one Butter Naan"*.
7. Mitra AI validates real prices and stock availability, adds items to cart, and presents an explicit readback summary with subtotal, tax, and total in `₹`.
8. Customer taps **Confirm & Place Order** (protected by an idempotency key to prevent double-tap duplicates).
9. Backend atomically: validates stock -> reserves recipe ingredients -> creates Order + OrderItems + KitchenTicket -> writes `ORDER_CREATED` to `outbox_events` -> commits transaction.
10. Customer immediately sees the real Order Number (e.g., `ORD-1042`) and live status tracker (`Pending -> Accepted -> Preparing -> Ready -> Served`).

## Journey 2: Kitchen Display System (KDS) Preparation

1. Kitchen staff logs into the KDS view (scoped to their outlet).
2. Within ~1 second of customer confirmation (via real-time SSE/WebSocket event, with polling fallback), the new order card appears with an optional sound alert, showing Table 07, items, quantities, spice/customization notes, and elapsed time.
3. Chef taps **Accept** -> **Start Preparing** -> **Mark Ready** -> **Complete**.
4. Each status transition updates PostgreSQL, records `order_status_history`, publishes an outbox event, and updates both the Customer's live tracker and the Merchant Dashboard.

## Journey 3: Cashier POS & Billing

1. Cashier opens **POS** or **Orders** for Table 07.
2. Cashier can also create walk-in / manual POS orders directly.
3. Cashier generates the **Bill** (configurable tax rates, permissioned discount if applicable) and views the print-friendly receipt.
4. Cashier records payment:
   - **Cash:** Recorded immediately as `PAID`.
   - **Simulated UPI / Card (Demo Mode):** Explicitly labelled `SIMULATED — No real money transferred`, completes test payment flow.
   - **Production PSP:** Requires verified webhook signature before marking `PAID`.
5. Dashboard's **Paid Collections** KPI updates only after confirmed payment status.

## Journey 4: Owner / Manager Using Vyapaar AI

1. Owner opens **Vyapaar AI** in the Merchant Dashboard.
2. Owner asks via voice or text: *"Aaj ki total sales kitni hui?"* or *"Which items are running low?"*
3. Vyapaar AI validates tenant + role permissions, invokes allowlisted backend service tools (`getSalesSummary`, `getLowStockItems`), and returns real database-grounded numbers (clearly distinguishing paid collections from pending orders).
4. Owner asks: *"Add 5 kg of Paneer to stock."*
5. Vyapaar AI prepares a structured **Write Confirmation Card** showing current stock, proposed delta (`+5000 g`), new stock, and affected outlet.
6. Owner clicks **Confirm**. Backend executes the inventory movement once, writes an `audit_log`, and returns confirmation.

## Journey 5: New Restaurant Onboarding

1. Business owner visits Public Site -> clicks **Sign Up**.
2. Registers account (name, email, password, business name, outlet name).
3. Backend creates Tenant, Restaurant, Default Outlet, Owner User, Membership (`TENANT_OWNER`), and default settings in a single transaction.
4. Owner lands in the Merchant Dashboard onboarding checklist: add tables & generate QR codes -> add menu categories & items -> add ingredients & recipes -> invite staff with specific roles.
