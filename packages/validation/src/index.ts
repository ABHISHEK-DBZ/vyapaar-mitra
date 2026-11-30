import { z } from 'zod';

export const registerSchema = z.object({
  fullName: z.string().min(2).max(100),
  email: z.string().email(),
  phone: z.string().min(8).max(20).optional(),
  password: z.string().min(8).max(128),
  businessName: z.string().min(2).max(120),
  outletName: z.string().min(2).max(120).default('Main Outlet'),
  city: z.string().min(2).max(80).default('Mumbai'),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const createMenuItemSchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().min(1).max(120),
  description: z.string().max(600).optional(),
  price: z.number().nonnegative(),
  isVeg: z.boolean().default(true),
  spiceLevel: z.enum(['MILD', 'MEDIUM', 'SPICY', 'EXTRA_SPICY']).default('MEDIUM'),
  prepTimeMins: z.number().int().min(1).max(180).default(15),
  isAvailable: z.boolean().default(true),
  allergens: z.array(z.string()).default([]),
  imageUrl: z.string().url().optional().or(z.literal('')),
});

export const createOrderItemSchema = z.object({
  menuItemId: z.string().uuid(),
  quantity: z.number().int().min(1).max(50),
  notes: z.string().max(300).optional(),
  modifiers: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        priceDelta: z.number().nonnegative().default(0),
      }),
    )
    .default([]),
});

export const createGuestOrderSchema = z.object({
  items: z.array(createOrderItemSchema).min(1),
  customerName: z.string().max(100).optional(),
  customerPhone: z.string().max(20).optional(),
  specialInstructions: z.string().max(400).optional(),
  language: z.enum(['en-IN', 'hi-IN', 'mr-IN', 'ta-IN']).default('en-IN'),
  source: z.enum(['MITRA_QR', 'MITRA_APP']).default('MITRA_QR'),
});

export const createMerchantOrderSchema = z.object({
  outletId: z.string().uuid(),
  tableId: z.string().uuid().optional(),
  source: z
    .enum(['WALK_IN', 'MANUAL_POS', 'MITRA_QR', 'MITRA_APP', 'ZOMATO', 'SWIGGY', 'OTHER_AUTHORIZED_CHANNEL'])
    .default('MANUAL_POS'),
  fulfillmentType: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']).default('DINE_IN'),
  items: z.array(createOrderItemSchema).min(1),
  customerName: z.string().max(100).optional(),
  customerPhone: z.string().max(20).optional(),
  specialInstructions: z.string().max(400).optional(),
});

export const adjustInventorySchema = z.object({
  delta: z.number().refine((v) => v !== 0, 'Delta cannot be zero'),
  movementType: z.enum(['PURCHASE', 'ADJUSTMENT', 'WASTAGE', 'RETURN']).default('ADJUSTMENT'),
  reason: z.string().min(2).max(240),
  unitCost: z.number().nonnegative().optional(),
});

export const recordPaymentSchema = z.object({
  orderId: z.string().uuid(),
  method: z.enum(['CASH', 'UPI_SIMULATED', 'CARD_SIMULATED', 'PSP_UPI', 'PSP_CARD']),
  amount: z.number().positive(),
  externalRef: z.string().max(120).optional(),
});

export const createExpenseSchema = z.object({
  outletId: z.string().uuid(),
  categoryName: z.string().min(2).max(80),
  amount: z.number().positive(),
  description: z.string().min(2).max(300),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'UPI', 'CARD']).default('CASH'),
  reference: z.string().max(100).optional(),
  expenseDate: z.string().optional(),
});

export const mitraChatSchema = z.object({
  message: z.string().min(1).max(1000),
  language: z.enum(['en-IN', 'hi-IN', 'mr-IN', 'ta-IN']).default('en-IN'),
  autoDetectLanguage: z.boolean().default(true),
  sessionId: z.string().uuid().optional(),
  clientMessageId: z.string().min(1).max(120).optional(),
  cart: z
    .array(
      z.object({
        menuItemId: z.string().uuid(),
        quantity: z.number().int().min(1),
      }),
    )
    .default([]),
});

export const vyapaarChatSchema = z.object({
  message: z.string().min(1).max(1000),
  outletId: z.string().uuid().optional(),
  sessionId: z.string().uuid().optional(),
  language: z.enum(['en-IN', 'hi-IN', 'mr-IN', 'ta-IN']).default('en-IN'),
});
