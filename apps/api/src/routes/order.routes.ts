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

// ── Feature flag: food customization
// Imported from centralized config — MUST be explicitly 'true' to enable.
import { isFoodCustomizationEnabled } from '../config/features';
const FOOD_CUSTOMIZATION_ENABLED = isFoodCustomizationEnabled();

// ── Synthesize human-readable specialInstructions from modifier selections
function synthesizeModifierString(
  mods: Array<{ action: string; optionName: string; priceAdjustment: number }>,
  itemInstructions?: string | null
): string | null {
  const parts: string[] = [];

  const removes = mods.filter((m) => m.action === 'REMOVE').map((m) => `❌ NO ${m.optionName}`);
  const adds = mods
    .filter((m) => m.action === 'ADD')
    .map((m) =>
      m.priceAdjustment > 0
        ? `➕ ${m.optionName} (+Rs.${m.priceAdjustment.toFixed(0)})`
        : `➕ ${m.optionName}`
    );
  const selects = mods.filter((m) => m.action === 'SELECT').map((m) => `⚡ ${m.optionName}`);

  if (removes.length) parts.push(removes.join(', '));
  if (adds.length) parts.push(adds.join(', '));
  if (selects.length) parts.push(selects.join(', '));

  if (itemInstructions?.trim()) parts.push(itemInstructions.trim());

  return parts.length ? parts.join(' | ') : null;
}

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

  // Feature-flag guard: reject modifier payloads when feature is disabled
  if (!FOOD_CUSTOMIZATION_ENABLED) {
    for (const item of items) {
      if (item.modifiers && item.modifiers.length > 0) {
        return next(
          new AppError(
            'Food customization is currently disabled. Please remove modifier selections and retry.',
            400,
            'FEATURE_DISABLED'
          )
        );
      }
    }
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
    const menuItemIds = items.map((i) => i.menuItemId);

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

    // 3. Fetch authoritative menu items from database
    const dbMenuItems = await prisma.menuItem.findMany({
      where: {
        id: { in: menuItemIds },
        restaurantId,
      },
      include: { inventory: true, category: true },
    });

    const dbItemMap = new Map(dbMenuItems.map((m) => [m.id, m]));

    // 4. Fetch modifier groups linked to ordered menu items (when feature is enabled)
    // Map: menuItemId → array of linked modifier groups with their options
    type LinkedGroup = {
      modifierGroupId: string;
      minSelectOverride: number | null;
      maxSelectOverride: number | null;
      isRequiredOverride: boolean | null;
      sortOrder: number;
      modifierGroup: {
        id: string;
        name: string;
        groupType: string;
        selectionType: string;
        isRequired: boolean;
        minSelect: number;
        maxSelect: number;
        restaurantId: string;
        isActive: boolean;
        options: Array<{
          id: string;
          name: string;
          priceAdjustment: number;
          isIncluded: boolean;
          isRemovable: boolean;
          isAvailable: boolean;
          maxQuantity: number;
        }>;
      };
    };

    const linkedGroupsMap = new Map<string, LinkedGroup[]>();
    if (FOOD_CUSTOMIZATION_ENABLED) {
      const linkedGroups = await (prisma as any).menuItemModifierGroup.findMany({
        where: { menuItemId: { in: menuItemIds } },
        include: {
          modifierGroup: {
            include: {
              options: { where: { isAvailable: true } },
            },
          },
        },
      });
      for (const link of linkedGroups) {
        const arr = linkedGroupsMap.get(link.menuItemId) || [];
        arr.push(link as LinkedGroup);
        linkedGroupsMap.set(link.menuItemId, arr);
      }
    }

    // 5. Validation: Ensure all items exist and are available
    for (const reqItem of items) {
      const dbItem = dbItemMap.get(reqItem.menuItemId);
      if (!dbItem) {
        return next(
          new AppError(`Menu item "${reqItem.menuItemId}" was not found or is unavailable.`, 404, 'ITEM_NOT_FOUND')
        );
      }

      if (!dbItem.isAvailable) {
        return next(
          new AppError(`"${dbItem.name}" is currently unavailable. Please remove it from your cart.`, 400, 'ITEM_UNAVAILABLE')
        );
      }

      // Stock validation
      const inventoryRecord = Array.isArray(dbItem.inventory) && dbItem.inventory.length > 0
        ? dbItem.inventory[0]
        : null;
      const currentStock = dbItem.stockCount ?? inventoryRecord?.stockCount ?? null;
      if (currentStock !== null && currentStock < reqItem.quantity) {
        return next(
          new AppError(
            `Insufficient stock for "${dbItem.name}". Only ${currentStock} portion(s) remaining, but ${reqItem.quantity} requested.`,
            400,
            'INSUFFICIENT_STOCK'
          )
        );
      }

      // 6. Modifier validation per item (when modifiers are submitted)
      if (reqItem.modifiers && reqItem.modifiers.length > 0 && FOOD_CUSTOMIZATION_ENABLED) {
        const linkedGroups = linkedGroupsMap.get(reqItem.menuItemId) || [];

        // Build a flat option lookup: optionId → { option, group }
        const optionLookup = new Map<string, { option: LinkedGroup['modifierGroup']['options'][0]; group: LinkedGroup }>();
        for (const link of linkedGroups) {
          if (!link.modifierGroup.isActive) continue;
          for (const opt of link.modifierGroup.options) {
            optionLookup.set(opt.id, { option: opt, group: link });
          }
        }

        // Check for unknown or unavailable options
        const seenOptionIds = new Set<string>();
        for (const sel of reqItem.modifiers) {
          if (seenOptionIds.has(sel.optionId)) {
            return next(new AppError(`Duplicate modifier option "${sel.optionId}" in item "${dbItem.name}".`, 400, 'DUPLICATE_MODIFIER'));
          }
          seenOptionIds.add(sel.optionId);

          const found = optionLookup.get(sel.optionId);
          if (!found) {
            return next(new AppError(`Modifier option "${sel.optionId}" is invalid or unavailable for "${dbItem.name}".`, 400, 'INVALID_MODIFIER'));
          }

          const { option, group } = found;

          // Validate restaurant ownership
          if (group.modifierGroup.restaurantId !== restaurantId) {
            return next(new AppError('Modifier option does not belong to this restaurant.', 403, 'FORBIDDEN'));
          }

          // Validate REMOVE action — option must be isIncluded && isRemovable
          if (sel.action === 'REMOVE') {
            if (!option.isIncluded || !option.isRemovable) {
              return next(new AppError(`Ingredient "${option.name}" in "${dbItem.name}" cannot be removed.`, 400, 'NOT_REMOVABLE'));
            }
          }

          // Validate quantity per option
          if (sel.quantity > option.maxQuantity) {
            return next(new AppError(`Maximum quantity for "${option.name}" is ${option.maxQuantity}.`, 400, 'MAX_QUANTITY_EXCEEDED'));
          }
        }

        // Validate required groups are satisfied
        for (const link of linkedGroups) {
          if (!link.modifierGroup.isActive) continue;
          const isRequired = link.isRequiredOverride ?? link.modifierGroup.isRequired;
          const minSelect = link.minSelectOverride ?? link.modifierGroup.minSelect;
          const maxSelect = link.maxSelectOverride ?? link.modifierGroup.maxSelect;

          // Count how many selections belong to this group
          const groupOptionIds = new Set(link.modifierGroup.options.map((o) => o.id));
          const groupSelections = (reqItem.modifiers || []).filter(
            (s) => groupOptionIds.has(s.optionId) && s.action !== 'REMOVE'
          );

          if (isRequired && groupSelections.length < minSelect) {
            return next(
              new AppError(
                `"${link.modifierGroup.name}" requires at least ${minSelect} selection(s) for "${dbItem.name}".`,
                400,
                'REQUIRED_GROUP_UNSATISFIED'
              )
            );
          }

          if (maxSelect > 0 && groupSelections.length > maxSelect) {
            return next(
              new AppError(
                `"${link.modifierGroup.name}" allows at most ${maxSelect} selection(s) for "${dbItem.name}".`,
                400,
                'MAX_SELECTIONS_EXCEEDED'
              )
            );
          }
        }
      }
    }

    // 7. Server-side authoritative price calculation (integer paisas to avoid float errors)
    let subtotalPaisas = 0;
    const orderItemsData: Array<{
      id: string;
      menuItemId: string;
      name: string;
      unitPrice: number;
      costPriceAtOrder: number;
      quantity: number;
      subtotal: number;
      specialInstructions: string | null;
      _modifiersForSnapshot: Array<{
        optionId: string;
        action: string;
        quantity: number;
        optionName: string;
        groupName: string;
        groupType: string;
        priceAdjustmentPaisas: number;
      }>;
    }> = items.map((reqItem) => {
      const dbItem = dbItemMap.get(reqItem.menuItemId)!;
      const basePaisas = Math.round(Number(dbItem.price) * 100);
      let modifierPaisas = 0;

      const modifierSnapshots: Array<{
        optionId: string;
        action: string;
        quantity: number;
        optionName: string;
        groupName: string;
        groupType: string;
        priceAdjustmentPaisas: number;
      }> = [];

      if (FOOD_CUSTOMIZATION_ENABLED && reqItem.modifiers && reqItem.modifiers.length > 0) {
        const linkedGroups = linkedGroupsMap.get(reqItem.menuItemId) || [];
        const optionLookup = new Map<string, { option: LinkedGroup['modifierGroup']['options'][0]; group: LinkedGroup }>();
        for (const link of linkedGroups) {
          for (const opt of link.modifierGroup.options) {
            optionLookup.set(opt.id, { option: opt, group: link });
          }
        }

        for (const sel of reqItem.modifiers) {
          const found = optionLookup.get(sel.optionId);
          if (!found) continue;
          const { option, group } = found;

          // Only ADD and SELECT actions add to price. REMOVE is always free.
          const optionPaisas = sel.action !== 'REMOVE'
            ? Math.round(Number(option.priceAdjustment) * 100)
            : 0;
          const lineTotal = optionPaisas * sel.quantity;
          modifierPaisas += lineTotal;

          modifierSnapshots.push({
            optionId: option.id,
            action: sel.action,
            quantity: sel.quantity,
            optionName: option.name,
            groupName: group.modifierGroup.name,
            groupType: group.modifierGroup.groupType,
            priceAdjustmentPaisas: optionPaisas,
          });
        }
      }

      const unitPricePaisas = basePaisas + modifierPaisas;
      const unitPrice = unitPricePaisas / 100;
      const costPriceAtOrder = Number(dbItem.costPrice ?? 0);
      const itemSubtotalPaisas = unitPricePaisas * reqItem.quantity;
      const itemSubtotal = itemSubtotalPaisas / 100;
      subtotalPaisas += itemSubtotalPaisas;

      // Build specialInstructions from modifiers + item-level note (NOT global orderNotes)
      const modsForString = modifierSnapshots.map((s) => ({
        action: s.action,
        optionName: s.optionName,
        priceAdjustment: s.priceAdjustmentPaisas / 100,
      }));
      const specialInstructions = synthesizeModifierString(modsForString, reqItem.specialInstructions);

      return {
        id: randomUUID(),
        menuItemId: dbItem.id,
        name: dbItem.name,
        unitPrice,
        costPriceAtOrder,
        quantity: reqItem.quantity,
        subtotal: itemSubtotal,
        specialInstructions,
        _modifiersForSnapshot: modifierSnapshots,
      };
    });

    const subtotal = subtotalPaisas / 100;

    // ── Loyalty Account Resolution
    let resolvedLoyaltyAccountId: string | null = providedLoyaltyId || null;
    let customerTier: 'BRONZE' | 'SILVER' | 'GOLD' | 'PLATINUM' = 'BRONZE';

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
      customerTier = account.tier;
    } else if (resolvedLoyaltyAccountId) {
      const acc = await prisma.loyaltyAccount.findUnique({ where: { id: resolvedLoyaltyAccountId } });
      if (acc) customerTier = acc.tier;
    }

    // ── Promotional Discount Calculation (operates on subtotal in rupees)
    let discountPaisas = 0;
    if (promoCode) {
      const cleanPromo = promoCode.toUpperCase().trim();
      const promo = await prisma.promotion.findFirst({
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
      const redemption = await prisma.rewardRedemption.findFirst({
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
    const orderNumber = `ORD-${Date.now().toString().slice(-4)}`;

    // Strip internal snapshot field from Prisma create data
    const prismaOrderItemsData = orderItemsData.map(({ _modifiersForSnapshot, ...rest }) => rest);

    // Execute atomic transaction: Create order + decrement inventory + mark redemption + update table
    const finalOrder = await prisma.$transaction(async (tx) => {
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

      // Insert OrderItemModifier snapshots (write-once, never updated)
      if (FOOD_CUSTOMIZATION_ENABLED) {
        const snapshotRows: Array<{
          id: string;
          orderItemId: string;
          modifierOptionId: string;
          optionName: string;
          groupName: string;
          groupType: string;
          action: string;
          quantity: number;
          priceAdjustment: number;
        }> = [];

        for (const reqItem of orderItemsData) {
          if (!reqItem._modifiersForSnapshot.length) continue;
          // Find the created OrderItem by menuItemId (items array ordered same as orderItemsData)
          const createdItem = order.items.find((oi) => oi.menuItemId === reqItem.menuItemId && !snapshotRows.some((s) => s.orderItemId === oi.id));
          if (!createdItem) continue;

          for (const snap of reqItem._modifiersForSnapshot) {
            snapshotRows.push({
              id: randomUUID(),
              orderItemId: createdItem.id,
              modifierOptionId: snap.optionId,
              optionName: snap.optionName,
              groupName: snap.groupName,
              groupType: snap.groupType,
              action: snap.action as any,
              quantity: snap.quantity,
              priceAdjustment: snap.priceAdjustmentPaisas / 100,
            });
          }
        }

        if (snapshotRows.length > 0) {
          await (tx as any).orderItemModifier.createMany({ data: snapshotRows });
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
          metadata: JSON.stringify({ paymentMethod, platform: 'CUSTOMER_APP' })
        }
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

      // Deduct stock for each finite inventory item
      for (const reqItem of items) {
        const dbItem = dbItemMap.get(reqItem.menuItemId)!;
        const hasFiniteStock =
          dbItem.stockCount !== null ||
          (Array.isArray(dbItem.inventory) && dbItem.inventory.length > 0 && dbItem.inventory[0]?.stockCount !== null);

        if (hasFiniteStock) {
          if (dbItem.stockCount !== null) {
            await tx.menuItem.update({
              where: { id: dbItem.id },
              data: {
                stockCount: { decrement: reqItem.quantity },
              },
            });
          }

          await tx.inventory.updateMany({
            where: { menuItemId: dbItem.id },
            data: {
              stockCount: { decrement: reqItem.quantity },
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
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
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

    try {
      const orders = await prisma.order.findMany({
        where: {
          restaurantId,
          ...(status && { status: status as any }),
        },
        include: {
          items: true,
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

      const order = await prisma.$transaction(async (tx) => {
        const updated = await tx.order.update({
          where: { id },
          data: { status },
          include: { items: true, table: { select: { tableNumber: true } } },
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
