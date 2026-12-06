
import { z } from 'zod';

// ============================================================
// Order Zod Schemas
// ============================================================

// Modifier selection sent by customer or waiter.
// Server will verify the option, group link, and calculate its actual price.
export const modifierSelectionSchema = z.object({
  optionId: z.string().min(1, 'Modifier option ID is required'),
  modifierGroupId: z.string().min(1).optional(),
  action: z.enum(['ADD', 'REMOVE', 'SELECT']),
  quantity: z.number().int().min(1, 'Modifier quantity must be at least 1').max(20).default(1),
});

export type ModifierSelectionInput = z.infer<
  typeof modifierSelectionSchema
>;

// ============================================================
// Order Item Schema
// ============================================================

const orderItemSchema = z.object({
  menuItemId: z.string().min(1, 'Invalid menu item ID'),
  name: z.string().optional(),
  price: z.number().optional(),
  quantity: z.number().int().min(1, 'Quantity must be at least 1').max(20),
  specialInstructions: z.string().max(500).trim().optional(),

  // Optional to keep existing orders and clients compatible.
  modifiers: z.array(modifierSelectionSchema).max(50).optional(),
});

/** Payment methods supported by the platform */
const paymentMethodSchema = z.enum(['CASH', 'CARD', 'ONLINE']);

/**
 * Schema for a customer's order request submitted from the QR menu page.
 * Validates restaurant context, table, items, and payment method.
 */
export const customerOrderSchema = z.object({
  restaurantId: z.string().min(1, 'restaurantId is required'),
  tableId: z.string().min(1, 'tableId is required'),
  branchId: z.string().optional().nullable(),
  customerPhone: z.string().optional().nullable(),
  customerName: z.string().optional().nullable(),
  customerNote: z.string().optional().nullable(),
  orderNotes: z.string().optional().nullable(),
  loyaltyAccountId: z.string().optional().nullable(),
  rewardCode: z.string().optional().nullable(),
  promoCode: z.string().optional().nullable(),
  items: z
    .array(orderItemSchema)
    .min(1, 'Order must contain at least one item')
    .max(50, 'Order cannot exceed 50 items'),
  paymentMethod: paymentMethodSchema.optional().default('ONLINE'),
});

/**
 * Schema for updating an order's status (used by kitchen / staff).
 */
export const updateOrderStatusSchema = z.object({
  status: z.enum(
    [
      'PENDING',
      'RECEIVED',
      'NEW',
      'IN_KITCHEN',
      'COOKING',
      'PREPARING',
      'READY',
      'SERVED',
      'COMPLETED',
      'CANCELLED',
    ],
    {
      errorMap: () => ({
        message:
          'status must be one of: PENDING, RECEIVED, NEW, IN_KITCHEN, COOKING, PREPARING, READY, SERVED, COMPLETED, CANCELLED',
      }),
    }
  ),
});

export type CustomerOrderSchema = z.infer<typeof customerOrderSchema>;
export type UpdateOrderStatusSchema = z.infer<typeof updateOrderStatusSchema>;
