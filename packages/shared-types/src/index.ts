export type UserRole =
  | 'PLATFORM_SUPER_ADMIN'
  | 'TENANT_OWNER'
  | 'RESTAURANT_MANAGER'
  | 'CASHIER'
  | 'KITCHEN_STAFF'
  | 'INVENTORY_MANAGER'
  | 'ACCOUNTANT'
  | 'READ_ONLY_ANALYST';

export type OrderSource =
  | 'MITRA_QR'
  | 'MITRA_APP'
  | 'WALK_IN'
  | 'MANUAL_POS'
  | 'ZOMATO'
  | 'SWIGGY'
  | 'OTHER_AUTHORIZED_CHANNEL';

export type OrderStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY'
  | 'SERVED'
  | 'COMPLETED'
  | 'CANCELLED';

export type PaymentMethod = 'CASH' | 'UPI_SIMULATED' | 'CARD_SIMULATED' | 'PSP_UPI' | 'PSP_CARD';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'PARTIALLY_REFUNDED';

export type IntegrationStatus =
  | 'NOT_CONFIGURED'
  | 'APPLICATION_PENDING'
  | 'SANDBOX'
  | 'CONNECTED'
  | 'ERROR'
  | 'DISABLED';

export type SupportedLanguageCode = 'en-IN' | 'hi-IN' | 'mr-IN' | 'ta-IN';

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta: {
    requestId: string;
    timestamp: string;
  };
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta: {
    requestId: string;
    timestamp: string;
  };
}

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  PLATFORM_SUPER_ADMIN: ['*'],
  TENANT_OWNER: [
    'dashboard:read',
    'orders:read',
    'orders:write',
    'kds:read',
    'kds:write',
    'menu:read',
    'menu:write',
    'inventory:read',
    'inventory:write',
    'pos:read',
    'pos:write',
    'payments:read',
    'payments:write',
    'payments:refund',
    'expenses:read',
    'expenses:write',
    'reports:read',
    'customers:read',
    'staff:read',
    'staff:write',
    'integrations:read',
    'integrations:write',
    'settings:read',
    'settings:write',
    'ai:read',
    'ai:write',
    'audit:read',
  ],
  RESTAURANT_MANAGER: [
    'dashboard:read',
    'orders:read',
    'orders:write',
    'kds:read',
    'kds:write',
    'menu:read',
    'menu:write',
    'inventory:read',
    'inventory:write',
    'pos:read',
    'pos:write',
    'payments:read',
    'payments:write',
    'expenses:read',
    'expenses:write',
    'reports:read',
    'customers:read',
    'staff:read',
    'integrations:read',
    'ai:read',
    'ai:write',
  ],
  CASHIER: [
    'orders:read',
    'orders:write',
    'menu:read',
    'pos:read',
    'pos:write',
    'payments:read',
    'payments:write',
    'customers:read',
  ],
  KITCHEN_STAFF: ['kds:read', 'kds:write', 'orders:read', 'menu:read'],
  INVENTORY_MANAGER: ['inventory:read', 'inventory:write', 'menu:read', 'ai:read'],
  ACCOUNTANT: [
    'dashboard:read',
    'orders:read',
    'payments:read',
    'expenses:read',
    'expenses:write',
    'reports:read',
    'ai:read',
    'audit:read',
  ],
  READ_ONLY_ANALYST: ['dashboard:read', 'orders:read', 'reports:read', 'menu:read', 'inventory:read', 'ai:read'],
};

export function hasPermission(role: UserRole, permission: string): boolean {
  const perms = ROLE_PERMISSIONS[role] ?? [];
  return perms.includes('*') || perms.includes(permission);
}
