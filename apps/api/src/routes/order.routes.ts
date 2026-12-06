import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { prisma } from '../config/database';
import { sendSuccess, sendCreated } from '../utils/api-response';
import { AppError } from '../middleware/error.middleware';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import { UserRole } from '@qr-menu/shared';
import { customerOrderSchema } from '@qr-menu/shared';
import { emitToRestaurant } from '../socket/socket.server';
import { SOCKET_EVENTS } from '../socket/events';

// ============================================================
// Order Routes
//
// POST /api/orders                     – customer places order (with inventory deduction)
// GET  /api/orders/:id                 – get order status (public by ID)
// GET  /api/orders?restaurantId=<id>   – list orders for restaurant (staff)
// PATCH /api/orders/:id/status         – update order status (kitchen/waiter staff)
// ============================================================

const router = Router();

import { isFoodCustomizationEnabled } from '../config/features';
import {
  assertModifiersAllowedByFlag,
  buildOrderItemModifierCreateRows,
  fetchLinkedModifierGroupsMap,
  validateAndPriceOrderItems,
} from '../services/modifier/modifier-validation.service';

/**
 * POST /api/orders
 * Customer places a new order with server-side stock validation & atomic inventory deduction.
 */
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  const parsed = customerOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return next(new AppError(parsed.error.errors[0].message, 400, 'VALIDATION_ERROR'));
  }

  const {
    restaurantId: rawRestaurantId,
    tableId,
    branchId,
    customerName,
    customerPhone,
    customerNote,
    orderNotes,
    loyaltyAccountId: providedLoyaltyId,
    rewardCode,
    promoCode,
    items,
    paymentMethod,
  } = parsed.data;

  const customizationEnabled = isFoodCustomizationEnabled();

  // Feature-flag guard: reject modifier payloads when feature is disabled
  try {
    assertModifiersAllowedByFlag(items, customizationEnabled);
  } catch (flagErr) {
    return next(flagErr);
  }

  try {
    // 1. Authoritative Restaurant Resolution (supports UUID, slug, or single-tenant default)
    let restaurant = rawRestaurantId
      ? await prisma.restaurant.findFirst({
        where: {
          OR: [{ id: rawRestaurantId }, { slug: rawRestaurantId }],
        },
      })
      : null;

    if (!restaurant) {
      restaurant = await prisma.restaurant.findFirst({
        orderBy: { createdAt: 'asc' },
      });
    }

    if (!restaurant) {
      return next(new AppError('The specified restaurant does not exist.', 404, 'RESTAURANT_NOT_FOUND'));
    }

    const restaurantId = restaurant.id;
    const uniqueMenuItemIds = Array.from(new Set(items.map((i) => i.menuItemId)));

    const TAX_RATE = 0.08; // 8%
    const SERVICE_CHARGE = 5.0; // flat 5.00

    // 2. Multi-format Table Resolution
    const trimmedTable = String(tableId).trim();
    const strippedTable = trimmedTable.replace(/^(t-|table-)/i, '');
    const paddedTable = strippedTable.padStart(2, '0');
    const unpaddedTable = strippedTable.replace(/^0+/, '') || strippedTable;

    const table = await prisma.table.findFirst({
      where: {
        restaurantId,
        OR: [
          { id: trimmedTable },
          { tableNumber: trimmedTable },
          { tableNumber: strippedTable },
          { tableNumber: paddedTable },
          { tableNumber: unpaddedTable },
          { qrToken: trimmedTable },
        ],
      },
    });
    if (!table) {
      return next(new AppError('The selected table is invalid or does not belong to this restaurant.', 400, 'INVALID_TABLE'));
    }
    const resolvedTableId = table.id;

    // ── Loyalty Account Resolution
    let resolvedLoyaltyAccountId: string | null = providedLoyaltyId || null;
    if (customerPhone) {
      const cleanPhone = customerPhone.trim();
      const account = await prisma.loyaltyAccount.upsert({
        where: {
          restaurantId_phone: {
            restaurantId,
            phone: cleanPhone,
          },
        },
        update: {
          updatedAt: new Date(),
        },
        create: {
          id: randomUUID(),
          restaurantId,
          phone: cleanPhone,
          pointsBalance: 0,
          lifetimePoints: 0,
          tier: 'BRONZE',
          updatedAt: new Date(),
        },
      });
      resolvedLoyaltyAccountId = account.id;
    }

    const orderNumber = `ORD-${Date.now().toString().slice(-4)}`;

    // Execute atomic transaction: Validate DB items/stock/modifiers against current tx state -> Price -> Persist
    const finalOrder = await prisma.$transaction(async (tx) => {
      // 3. Fetch authoritative menu items inside transaction
      const dbMenuItems = await tx.menuItem.findMany({
        where: {
          id: { in: uniqueMenuItemIds },
          restaurantId,
        },
        include: { inventory: true, category: true },
      });

      const dbItemMap = new Map(dbMenuItems.map((m) => [m.id, m]));

      // Aggregate total quantity requested per menuItemId (handles duplicate items with different modifiers)
      const requestedQtyByItem = new Map<string, number>();
      for (const reqItem of items) {
        const dbItem = dbItemMap.get(reqItem.menuItemId);
        if (!dbItem) {
          throw new AppError(`Menu item "${reqItem.menuItemId}" was not found or is unavailable.`, 404, 'ITEM_NOT_FOUND');
        }
        if (!dbItem.isAvailable) {
          throw new AppError(`"${dbItem.name}" is currently unavailable. Please remove it from your cart.`, 400, 'ITEM_UNAVAILABLE');
        }
        requestedQtyByItem.set(
          reqItem.menuItemId,
          (requestedQtyByItem.get(reqItem.menuItemId) ?? 0) + reqItem.quantity
        );
      }

      for (const [menuItemId, totalQty] of requestedQtyByItem.entries()) {
        const dbItem = dbItemMap.get(menuItemId)!;
        const inventoryRecord = Array.isArray(dbItem.inventory) && dbItem.inventory.length > 0
          ? dbItem.inventory[0]
          : null;
        const currentStock = dbItem.stockCount ?? inventoryRecord?.stockCount ?? null;
        if (currentStock !== null && currentStock < totalQty) {
          throw new AppError(
            `Insufficient stock for "${dbItem.name}". Only ${currentStock} portion(s) remaining, but ${totalQty} requested.`,
            400,
            'INSUFFICIENT_STOCK'
          );
        }
      }

      // 4. Fetch dish-linked modifier groups inside transaction (when feature is enabled)
      const linkedGroupsMap = customizationEnabled
        ? await fetchLinkedModifierGroupsMap(tx, uniqueMenuItemIds, restaurantId)
        : new Map();

      // 5. Centralized modifier validation (including required groups when modifiers empty/omitted) & authoritative paisa pricing
      const {
        items: preparedItems,
        subtotalPaisas,
        subtotal,
      } = validateAndPriceOrderItems({
        items,
        dbItemMap,
        linkedGroupsMap,
        restaurantId,
        customizationEnabled,
      });

      // ── Promotional Discount Calculation (operates on subtotal in rupees)
      let discountPaisas = 0;
      if (promoCode) {
        const cleanPromo = promoCode.toUpperCase().trim();
        const promo = await tx.promotion.findFirst({
          where: { restaurantId, code: cleanPromo, isActive: true },
        });
        if (promo && (!promo.minOrderAmount || subtotal >= promo.minOrderAmount)) {
          if (promo.discountType === 'PERCENTAGE') {
            discountPaisas += Math.round((subtotalPaisas * promo.discountValue) / 100);
          } else {
            discountPaisas += Math.min(subtotalPaisas, Math.round(promo.discountValue * 100));
          }
        }
      }

      // ── Reward Voucher Calculation
      let appliedRewardRedemptionId: string | null = null;
      if (rewardCode) {
        const cleanReward = rewardCode.toUpperCase().trim();
        const redemption = await tx.rewardRedemption.findFirst({
          where: {
            restaurantId,
            code: cleanReward,
            status: 'ACTIVE',
            expiresAt: { gt: new Date() },
          },
          include: { reward: true },
        });

        if (redemption) {
          appliedRewardRedemptionId = redemption.id;
          if (redemption.reward.rewardType === 'DISCOUNT_PERCENT') {
            discountPaisas += Math.round((subtotalPaisas * redemption.reward.discountValue) / 100);
          } else if (redemption.reward.rewardType === 'DISCOUNT_FIXED') {
            discountPaisas += Math.min(subtotalPaisas, Math.round(redemption.reward.discountValue * 100));
          } else if (redemption.reward.rewardType === 'FREE_ITEM' && redemption.reward.menuItemId) {
            const freeItem = dbItemMap.get(redemption.reward.menuItemId);
            if (freeItem) {
              discountPaisas += Math.round(Number(freeItem.price) * 100);
            }
          }
        }
      }

      discountPaisas = Math.min(subtotalPaisas, discountPaisas);
      const discount = discountPaisas / 100;
      const discountedSubtotalPaisas = subtotalPaisas - discountPaisas;
      const taxPaisas = Math.round(discountedSubtotalPaisas * TAX_RATE);
      const tax = taxPaisas / 100;
      const serviceChargePaisas = Math.round(SERVICE_CHARGE * 100);
      const totalPaisas = discountedSubtotalPaisas + taxPaisas + serviceChargePaisas;
      const total = totalPaisas / 100;

      const prismaOrderItemsData = preparedItems.map((pi) => ({
        id: pi.id,
        menuItemId: pi.menuItemId,
        name: pi.name,
        unitPrice: pi.unitPrice,
        costPriceAtOrder: pi.costPriceAtOrder,
        quantity: pi.quantity,
        subtotal: pi.subtotal,
        specialInstructions: pi.specialInstructions,
      }));

      const order = await tx.order.create({
        data: {
          restaurantId,
          branchId: branchId || null,
          tableId: resolvedTableId,
          loyaltyAccountId: resolvedLoyaltyAccountId,
          rewardRedemptionId: appliedRewardRedemptionId,
          orderNumber,
          status: 'RECEIVED' as any,
          subtotal,
          discount,
          tax,
          serviceCharge: SERVICE_CHARGE,
          total,
          paymentMethod: paymentMethod ?? 'ONLINE',
          paymentStatus: 'PENDING',
          customerNote: [customerName ? `Customer: ${customerName}` : '', customerNote || orderNotes || ''].filter(Boolean).join(' | ') || null,
          items: {
            create: prismaOrderItemsData,
          },
        },
        include: {
          items: true,
          table: { select: { tableNumber: true } },
        },
      });

      // Insert OrderItemModifier snapshots using strict Prisma typing (no invalid fields)
      if (customizationEnabled) {
        const snapshotRows = buildOrderItemModifierCreateRows(preparedItems);
        if (snapshotRows.length > 0) {
          await tx.orderItemModifier.createMany({ data: snapshotRows });
        }
      }

      // Record Order Creation Event
      await tx.orderEvent.create({
        data: {
          id: randomUUID(),
          restaurantId,
          orderId: order.id,
          userId: req.user?.id || null,
          statusFrom: null,
          statusTo: 'RECEIVED',
          eventType: 'ORDER_CREATED',
          metadata: JSON.stringify({ paymentMethod, platform: 'CUSTOMER_APP' }),
        },
      });

      // If reward voucher was applied, mark it as REDEEMED
      if (appliedRewardRedemptionId) {
        await tx.rewardRedemption.update({
          where: { id: appliedRewardRedemptionId },
          data: {
            status: 'REDEEMED',
            orderId: order.id,
            redeemedAt: new Date(),
          },
        });
      }

      // Deduct stock once per unique menuItemId using aggregated quantity
      for (const [menuItemId, totalQty] of requestedQtyByItem.entries()) {
        const dbItem = dbItemMap.get(menuItemId)!;
        const hasFiniteStock =
          dbItem.stockCount !== null ||
          (Array.isArray(dbItem.inventory) && dbItem.inventory.length > 0 && dbItem.inventory[0]?.stockCount !== null);

        if (hasFiniteStock) {
          if (dbItem.stockCount !== null) {
            await tx.menuItem.update({
              where: { id: dbItem.id },
              data: {
                stockCount: { decrement: totalQty },
              },
            });
          }

          await tx.inventory.updateMany({
            where: { menuItemId: dbItem.id },
            data: {
              stockCount: { decrement: totalQty },
            },
          });
        }
      }

      // Mark table status as OCCUPIED
      await tx.table.update({
        where: { id: resolvedTableId },
        data: { status: 'OCCUPIED' },
      }).catch(() => {
        // Safe catch
      });

      if (customizationEnabled) {
        return tx.order.findUniqueOrThrow({
          where: { id: order.id },
          include: {
            items: { include: { modifiers: true } },
            table: { select: { tableNumber: true } },
          },
        });
      }

      return order;
    }, { maxWait: 10000, timeout: 30000 });

    // Attach tableNumber for KDS display and ensure full frontend items compatibility
    const enrichedOrder: any = {
      ...finalOrder,
      items: finalOrder.items || (finalOrder as any).orderItems || [],
      orderItems: (finalOrder as any).orderItems || finalOrder.items || [],
      tableNumber: table.tableNumber || finalOrder.table?.tableNumber || '01',
    };

    // Emit real-time WebSocket event to kitchen and staff
    try {
      emitToRestaurant(restaurantId, SOCKET_EVENTS.ORDER_CREATED, enrichedOrder);
      console.log(`[Socket] Emitted ${SOCKET_EVENTS.ORDER_CREATED} for order ${finalOrder.id} to restaurant ${restaurantId}`);
    } catch (e) {
      console.warn('[Socket] Could not broadcast order.created', e);
    }

    return sendCreated(res, enrichedOrder, 'Order placed successfully');
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/orders/:id
 * Retrieve a single order by ID. Used for customer order tracking.
 */
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  const { id } = req.params;

  try {
    const customizationEnabled = isFoodCustomizationEnabled();
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: customizationEnabled ? { include: { modifiers: true } } : true,
        table: { select: { tableNumber: true } },
      },
    });

    if (!order) {
      return next(new AppError('Order not found', 404, 'NOT_FOUND'));
    }

    return sendSuccess(res, {
      ...order,
      tableNumber: order.table?.tableNumber || order.tableId.replace(/^t-/, '') || '01',
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/orders?restaurantId=<id>&status=<status>
 * List all orders for a restaurant. Requires staff authentication.
 */
router.get(
  '/',
  authMiddleware,
  requireRole(
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.MANAGER,
    UserRole.CHEF,
    UserRole.WAITER,
    UserRole.CASHIER
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    const { restaurantId, status } = req.query as { restaurantId?: string; status?: string };

    if (!restaurantId) {
      return next(new AppError('restaurantId query parameter is required', 400, 'VALIDATION_ERROR'));
    }

    if (req.user?.role !== UserRole.SUPER_ADMIN && req.user?.restaurantId && restaurantId !== req.user.restaurantId) {
      return next(new AppError('You do not have access to this restaurant orders', 403, 'FORBIDDEN'));
    }

    try {
      const customizationEnabled = isFoodCustomizationEnabled();
      const orders = await prisma.order.findMany({
        where: {
          restaurantId,
          ...(status && { status: status as any }),
        },
        include: {
          items: customizationEnabled ? { include: { modifiers: true } } : true,
          table: { select: { tableNumber: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });

      const formatted = orders.map((o) => ({
        ...o,
        tableNumber: o.table?.tableNumber || o.tableId.replace(/^t-/, '') || '01',
      }));

      return sendSuccess(res, formatted);
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * PATCH /api/orders/:id/status
 * Update order status (e.g. kitchen marks COOKING → READY).
 */
router.patch(
  '/:id/status',
  authMiddleware,
  requireRole(
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.MANAGER,
    UserRole.CHEF,
    UserRole.WAITER,
    UserRole.CASHIER
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    const { id } = req.params;
    const { status } = req.body;

    const validStatuses = [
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
    ];
    if (!status || !validStatuses.includes(status)) {
      return next(new AppError(`status must be one of: ${validStatuses.join(', ')}`, 400, 'VALIDATION_ERROR'));
    }

    try {
      const existingOrder = await prisma.order.findUnique({ where: { id } });
      if (!existingOrder) {
        return next(new AppError('Order not found', 404, 'NOT_FOUND'));
      }

      if (req.user?.role !== UserRole.SUPER_ADMIN && existingOrder.restaurantId !== req.user?.restaurantId) {
        return next(new AppError('You do not have access to this order', 403, 'FORBIDDEN'));
      }

      const customizationEnabled = isFoodCustomizationEnabled();
      const order = await prisma.$transaction(async (tx) => {
        const updated = await tx.order.update({
          where: { id },
          data: { status },
          include: {
            items: customizationEnabled ? { include: { modifiers: true } } : true,
            table: { select: { tableNumber: true } },
          },
        });

        // Record status change event
        if (existingOrder.status !== status) {
          await tx.orderEvent.create({
            data: {
              id: randomUUID(),
              restaurantId: existingOrder.restaurantId,
              orderId: existingOrder.id,
              userId: req.user?.id || null,
              statusFrom: existingOrder.status,
              statusTo: status,
              eventType: 'STATUS_CHANGED',
              metadata: JSON.stringify({ actorRole: req.user?.role || 'SYSTEM' })
            }
          });
        }

        return updated;
      });

      // ── Loyalty Points Accrual on Completion
      if (status === 'COMPLETED' && order.loyaltyAccountId) {
        try {
          const account = await prisma.loyaltyAccount.findUnique({
            where: { id: order.loyaltyAccountId },
          });
          if (account) {
            const existingTx = await prisma.loyaltyTransaction.findFirst({
              where: { orderId: order.id, points: { gt: 0 } },
            });
            if (!existingTx) {
              const basePoints = Math.floor(order.total / 100);
              const multipliers: Record<string, number> = { BRONZE: 1.0, SILVER: 1.2, GOLD: 1.5, PLATINUM: 2.0 };
              const multiplier = multipliers[account.tier] || 1.0;
              const pointsEarned = Math.max(1, Math.round(basePoints * multiplier));
              const newLifetime = account.lifetimePoints + pointsEarned;
              const newTier = newLifetime >= 4000 ? 'PLATINUM' : newLifetime >= 1500 ? 'GOLD' : newLifetime >= 500 ? 'SILVER' : 'BRONZE';

              await prisma.$transaction([
                prisma.loyaltyAccount.update({
                  where: { id: account.id },
                  data: {
                    pointsBalance: { increment: pointsEarned },
                    lifetimePoints: { increment: pointsEarned },
                    tier: newTier as any,
                  },
                }),
                prisma.loyaltyTransaction.create({
                  data: {
                    id: randomUUID(),
                    restaurantId: order.restaurantId,
                    loyaltyAccountId: account.id,
                    orderId: order.id,
                    points: pointsEarned,
                    description: `Earned ${pointsEarned} points from Order #${order.orderNumber}`,
                  },
                }),
              ]);
            }
          }
        } catch (loyaltyErr) {
          console.warn('[Loyalty] Could not accrue points for completed order:', loyaltyErr);
        }
      }

      const enriched = {
        ...order,
        tableNumber: order.table?.tableNumber || order.tableId.replace(/^t-/, '') || '01',
      };

      try {
        emitToRestaurant(order.restaurantId, SOCKET_EVENTS.ORDER_STATUS_CHANGED, enriched);
        emitToRestaurant(order.restaurantId, SOCKET_EVENTS.KITCHEN_ORDER_UPDATED, enriched);
      } catch (e) {
        console.warn('[Socket] Could not broadcast status update', e);
      }

      return sendSuccess(res, enriched, { message: `Order status updated to ${status}` });
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
