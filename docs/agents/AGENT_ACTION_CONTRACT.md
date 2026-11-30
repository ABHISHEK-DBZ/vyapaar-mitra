# VyapaarMitra — Agent Action Contract & Tool Matrices

## 1. Structured Response Contract (Mitra AI & Vyapaar AI)
Every AI response includes a correlation `traceId`, structured `intent` classification, and an allowlisted `actions` array:

```json
{
  "traceId": "uuid",
  "sessionId": "uuid",
  "intent": "NAVIGATE_TO_MODULE",
  "confidence": 0.95,
  "entities": { "module": "orders", "dateFilter": "today" },
  "reply": {
    "text": "I've opened your orders. You have 2 orders today, including 1 pending.",
    "language": "en-IN",
    "speak": true
  },
  "actions": [
    {
      "type": "NAVIGATE",
      "tab": "orders",
      "filters": { "date": "today" }
    }
  ],
  "requires_confirmation": false
}
```

## 2. Mitra AI Tool Matrix (`MITRA_AI_TOOL_MATRIX`)
| Intent | Backend Tool | Mutation | Confirmation |
| :--- | :--- | :--- | :--- |
| `SEARCH_MENU_ITEM` / `ASK_MENU` / `FILTER_MENU` | `search_menu` | Read | No |
| `GET_RECOMMENDATIONS` | `get_recommendations` (DB `OrderItem` + `Feedback`) | Read | No |
| `ADD_TO_CART` | `add_to_cart` | Cart State | No (Adding to cart ≠ placing order) |
| `UPDATE_CART_ITEM` | `update_cart_item` | Cart State | No |
| `REMOVE_FROM_CART` | `remove_from_cart` | Cart State | No |
| `VIEW_CART` / `GET_CART_TOTAL` | `get_cart` | Read | No |
| `CLEAR_CART` | `clear_cart` | Cart State | No |
| `PREPARE_ORDER` | `prepare_order_summary` | Read | Asks explicit confirmation |
| `CONFIRM_ORDER` | `place_confirmed_order` | PostgreSQL Order + Stock Reserve + Outbox | Explicit customer confirmation required |
| `GET_ORDER_STATUS` | `get_order_status` | Read | No |

## 3. Vyapaar AI Frontend Navigation & Backend Tool Matrix
| Intent | Action / Tool | Approved Route / Tab | Permission |
| :--- | :--- | :--- | :--- |
| `NAVIGATE_TO_MODULE` | `navigate_to_*` | `overview`, `orders`, `kds`, `tables`, `menu`, `inventory`, `suppliers`, `pos`, `payments`, `customers`, `feedback`, `expenses`, `reports`, `staff`, `integrations`, `settings`, `vyapaar-ai` | Role-checked on backend & frontend |
| `OPEN_RECORD` | `open_order_detail` | Opens order detail drawer on `orders` tab | `orders:read` |
| `ANSWER_QUERY` | `getSalesSummary`, `getOrdersSummary`, `getLowStockItems`, `getCustomerFeedback`, `getExpenseSummary` | Optional context | Role-checked |
| `UPDATE_RECORD` / `CREATE_RECORD` | `adjustInventoryStock`, `toggleMenuAvailability`, `createLowStockPurchaseOrder`, `createExpense` | Refreshes active module | Explicit confirmation card + `AuditLog` |
