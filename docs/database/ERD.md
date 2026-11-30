# VyapaarMitra — Database Entity-Relationship Diagram & Data Model

## Core Design Principles
- **Primary Database:** PostgreSQL 17 via Prisma ORM (`packages/database/prisma/schema.prisma`).
- **Identifiers:** UUID v4 (`@default(uuid())`) for all entities to prevent enumeration.
- **Financial Precision:** `Decimal(12, 2)` (stored as `NUMERIC(12,2)`) for all INR monetary values; quantities use `Decimal(12, 3)`.
- **Timestamps:** UTC `TIMESTAMPTZ` everywhere; outlets store IANA timezone (default `Asia/Kolkata`).
- **Immutability:** `InventoryMovement`, `OrderStatusHistory`, `PaymentEvent`, `AuditLog`, and `OutboxEvent` are append-only ledgers.

## Entity Relationship Overview

```mermaid
erDiagram
    Tenant ||--o{ Restaurant : owns
    Tenant ||--o{ Membership : has
    Tenant ||--o{ Subscription : subscribes
    User ||--o{ Membership : belongs_to
    User ||--o{ RefreshToken : holds
    Restaurant ||--o{ Outlet : operates
    Outlet ||--o{ DiningTable : has
    DiningTable ||--o{ QrCode : identified_by
    QrCode ||--o{ GuestSession : starts
    Outlet ||--o{ MenuCategory : organizes
    MenuCategory ||--o{ MenuItem : contains
    MenuItem ||--o{ MenuItemVariant : has
    MenuItem ||--o{ MenuModifier : customizes
    MenuItem ||--o| Recipe : uses
    Recipe ||--o{ RecipeIngredient : requires
    Ingredient ||--o{ RecipeIngredient : used_in
    Ingredient ||--o{ StockReservation : reserved_by
    Ingredient ||--o{ InventoryMovement : tracked_by
    Supplier ||--o{ Ingredient : supplies
    Outlet ||--o{ Order : receives
    DiningTable ||--o{ Order : placed_at
    Order ||--o{ OrderItem : includes
    Order ||--o{ OrderStatusHistory : logs
    Order ||--o| KitchenTicket : generates
    Order ||--o| Bill : billed_as
    Bill ||--o{ Payment : settled_by
    Payment ||--o{ Refund : refunded_by
    Outlet ||--o{ Expense : incurs
    Tenant ||--o{ Integration : configures
    Tenant ||--o{ AuditLog : audits
    Tenant ||--o{ OutboxEvent : emits
```

## Key Domain Groups (50+ Models)
1. **Platform & SaaS:** `Tenant`, `TenantSettings`, `Subscription`, `Plan`.
2. **Business Structure:** `Restaurant`, `Outlet`, `BusinessHour`, `DiningTable`, `QrCode`.
3. **Identity & RBAC:** `User`, `Membership`, `RefreshToken`, `LoginEvent`, `Invitation`.
4. **Customers & Privacy:** `Customer`, `GuestSession`, `ConsentRecord`, `PrivacyRequest`.
5. **Catalog & Menu:** `MenuCategory`, `MenuItem`, `MenuItemVariant`, `MenuModifier`, `Allergen`, `ItemAllergen`.
6. **Inventory & Recipes:** `Supplier`, `Ingredient`, `Recipe`, `RecipeIngredient`, `StockReservation`, `InventoryMovement`, `PurchaseOrder`, `PurchaseOrderItem`.
7. **Orders & Kitchen:** `Order`, `OrderItem`, `OrderStatusHistory`, `KitchenStation`, `KitchenTicket`.
8. **Billing, Payments & Finance:** `Bill`, `Payment`, `PaymentEvent`, `Refund`, `ExpenseCategory`, `Expense`.
9. **AI, Voice & Feedback:** `AgentSession`, `ConversationMessage`, `AgentToolRun`, `Feedback`.
10. **Integrations & Operations:** `Integration`, `WebhookEvent`, `SyncLog`, `Notification`, `AuditLog`, `OutboxEvent`, `IdempotencyKey`, `FileAsset`.
