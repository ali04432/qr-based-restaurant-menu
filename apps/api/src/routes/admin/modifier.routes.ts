import { Router, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { prisma } from '../../config/database';
import { sendSuccess, sendCreated } from '../../utils/api-response';
import { AppError } from '../../middleware/error.middleware';
import { authMiddleware, AuthenticatedRequest } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import { UserRole } from '@qr-menu/shared';
import { isFoodCustomizationEnabled } from '../../config/features';

// ============================================================
// Admin Modifier Routes
//
// GET    /api/admin/modifiers/groups              — list all groups for restaurant
// POST   /api/admin/modifiers/groups              — create a modifier group
// PUT    /api/admin/modifiers/groups/:id          — update a modifier group
// PATCH  /api/admin/modifiers/groups/:id/toggle   — toggle active state
// DELETE /api/admin/modifiers/groups/:id          — delete group (if no snapshots)
//
// POST   /api/admin/modifiers/groups/:groupId/options  — create an option
// PUT    /api/admin/modifiers/options/:id              — update an option
// DELETE /api/admin/modifiers/options/:id              — delete an option
//
// GET    /api/admin/modifiers/items/:menuItemId/groups — get groups attached to dish
// POST   /api/admin/modifiers/items/:menuItemId/groups — attach group to dish
// PUT    /api/admin/modifiers/items/:menuItemId/groups/:groupId — update junction overrides
// DELETE /api/admin/modifiers/items/:menuItemId/groups/:groupId — detach group from dish
// ============================================================

const router = Router();

// ── Feature guard: all modifier management routes require the feature to be enabled.
// When FOOD_CUSTOMIZATION_ENABLED is not 'true', return 403 FEATURE_DISABLED
// before any database table is queried, preventing errors on unmigrated databases.
router.use((_req, _res, next) => {
  if (!isFoodCustomizationEnabled()) {
    return next(
      new AppError(
        'Food customization feature is currently disabled. Set FOOD_CUSTOMIZATION_ENABLED=true to enable modifier management.',
        403,
        'FEATURE_DISABLED'
      )
    );
  }
  next();
});

// Platform SUPER_ADMIN manages any tenant; restaurant ADMIN is strictly scoped
// to their own authenticated restaurantId via getRestaurantId().
const authAdmin = [
  authMiddleware,
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
];

// Helper to resolve restaurantId from authenticated user
function getRestaurantId(req: AuthenticatedRequest): string {
  const rid =
    req.user?.role === UserRole.SUPER_ADMIN
      ? (req.query.restaurantId as string) || (req.body && (req.body as any).restaurantId as string) || req.user?.restaurantId
      : req.user?.restaurantId;
  if (!rid) throw new AppError('Restaurant ID required', 400, 'VALIDATION_ERROR');
  return rid;
}

// ── Validation Schemas ─────────────────────────────────────

const groupSchema = z.object({
  name: z.string().min(1).max(100),
  internalName: z.string().max(100).optional().nullable(),
  description: z.string().max(255).optional().nullable(),
  groupType: z.enum(['INGREDIENT', 'FREE_EXTRA', 'PAID_EXTRA', 'CHOICE', 'VARIANT']),
  selectionType: z.enum(['SINGLE', 'MULTI']),
  minSelect: z.number().int().min(0).default(0),
  maxSelect: z.number().int().min(1).nullable().optional(),
  isRequired: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});

const optionSchema = z.object({
  name: z.string().min(1).max(100),
  priceAdjustment: z.number().min(0).default(0),
  isIncluded: z.boolean().default(false),
  isRemovable: z.boolean().default(true),
  maxQuantity: z.number().int().min(1).max(20).default(1),
  sortOrder: z.number().int().default(0),
  isAvailable: z.boolean().default(true),
});

const junctionSchema = z.object({
  sortOrder: z.number().int().default(0),
  minSelectOverride: z.number().int().min(0).nullable().optional(),
  maxSelectOverride: z.number().int().min(1).nullable().optional(),
  isRequiredOverride: z.boolean().nullable().optional(),
});

// ── Modifier Group Endpoints ───────────────────────────────

/**
 * GET /api/admin/modifiers/groups
 * List all modifier groups for the authenticated restaurant.
 */
router.get(
  '/groups',
  ...authAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = getRestaurantId(req);
      const groups = await prisma.modifierGroup.findMany({
        where: { restaurantId },
        include: {
          options: { orderBy: { sortOrder: 'asc' } },
          _count: { select: { menuItemLinks: true } },
        },
        orderBy: { sortOrder: 'asc' },
      });
      return sendSuccess(res, groups);
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * POST /api/admin/modifiers/groups
 * Create a new modifier group.
 */
router.post(
  '/groups',
  ...authAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = getRestaurantId(req);
      const parsed = groupSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new AppError(parsed.error.errors[0].message, 400, 'VALIDATION_ERROR'));
      }
      const group = await prisma.modifierGroup.create({
        data: { id: randomUUID(), restaurantId, ...parsed.data, updatedAt: new Date() },
        include: { options: true },
      });
      return sendCreated(res, group, 'Modifier group created');
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * PUT /api/admin/modifiers/groups/:id
 * Update a modifier group.
 */
router.put(
  '/groups/:id',
  ...authAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = getRestaurantId(req);
      const { id } = req.params;
      const existing = await prisma.modifierGroup.findFirst({ where: { id, restaurantId } });
      if (!existing) return next(new AppError('Modifier group not found', 404, 'NOT_FOUND'));

      const parsed = groupSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return next(new AppError(parsed.error.errors[0].message, 400, 'VALIDATION_ERROR'));
      }
      const updated = await prisma.modifierGroup.update({
        where: { id },
        data: { ...parsed.data, updatedAt: new Date() },
        include: { options: { orderBy: { sortOrder: 'asc' } } },
      });
      return sendSuccess(res, updated, { message: 'Modifier group updated' });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * PATCH /api/admin/modifiers/groups/:id/toggle
 * Toggle isActive for a modifier group.
 */
router.patch(
  '/groups/:id/toggle',
  ...authAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = getRestaurantId(req);
      const { id } = req.params;
      const existing = await prisma.modifierGroup.findFirst({ where: { id, restaurantId } });
      if (!existing) return next(new AppError('Modifier group not found', 404, 'NOT_FOUND'));

      const updated = await prisma.modifierGroup.update({
        where: { id },
        data: { isActive: !existing.isActive, updatedAt: new Date() },
      });
      return sendSuccess(res, updated);
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * DELETE /api/admin/modifiers/groups/:id
 * Delete a modifier group (only if it has no order_item_modifiers snapshots).
 */
router.delete(
  '/groups/:id',
  ...authAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = getRestaurantId(req);
      const { id } = req.params;
      const existing = await prisma.modifierGroup.findFirst({ where: { id, restaurantId } });
      if (!existing) return next(new AppError('Modifier group not found', 404, 'NOT_FOUND'));

      const snapshotCount = await prisma.orderItemModifier.count({ where: { modifierGroupId: id } });
      if (snapshotCount > 0) {
        // Soft-delete: deactivate instead of destroy to preserve snapshots
        await prisma.modifierGroup.update({ where: { id }, data: { isActive: false, updatedAt: new Date() } });
        return sendSuccess(res, { deactivated: true }, { message: 'Group has historical order data and was deactivated instead of deleted' });
      }

      await prisma.modifierGroup.delete({ where: { id } });
      return sendSuccess(res, { deleted: true }, { message: 'Modifier group deleted' });
    } catch (err) {
      return next(err);
    }
  }
);

// ── Modifier Option Endpoints ──────────────────────────────

/**
 * POST /api/admin/modifiers/groups/:groupId/options
 * Add an option to a modifier group.
 */
router.post(
  '/groups/:groupId/options',
  ...authAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = getRestaurantId(req);
      const { groupId } = req.params;

      const group = await prisma.modifierGroup.findFirst({ where: { id: groupId, restaurantId } });
      if (!group) return next(new AppError('Modifier group not found', 404, 'NOT_FOUND'));

      const parsed = optionSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new AppError(parsed.error.errors[0].message, 400, 'VALIDATION_ERROR'));
      }

      // Enforce pricing rules per group type
      const data = { ...parsed.data };
      if (group.groupType === 'INGREDIENT' || group.groupType === 'FREE_EXTRA') {
        data.priceAdjustment = 0;
      }
      if (group.groupType === 'INGREDIENT') {
        data.isIncluded = true;
      }

      const option = await prisma.modifierOption.create({
        data: { id: randomUUID(), modifierGroupId: groupId, ...data, updatedAt: new Date() },
      });
      return sendCreated(res, option, 'Modifier option created');
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * PUT /api/admin/modifiers/options/:id
 * Update a modifier option.
 */
router.put(
  '/options/:id',
  ...authAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = getRestaurantId(req);
      const { id } = req.params;

      const existing = await prisma.modifierOption.findFirst({
        where: { id },
        include: { modifierGroup: true },
      });
      if (!existing || existing.modifierGroup.restaurantId !== restaurantId) {
        return next(new AppError('Modifier option not found', 404, 'NOT_FOUND'));
      }

      const parsed = optionSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return next(new AppError(parsed.error.errors[0].message, 400, 'VALIDATION_ERROR'));
      }

      const data = { ...parsed.data };
      if (existing.modifierGroup.groupType === 'INGREDIENT' || existing.modifierGroup.groupType === 'FREE_EXTRA') {
        data.priceAdjustment = 0;
      }

      const updated = await prisma.modifierOption.update({
        where: { id },
        data: { ...data, updatedAt: new Date() },
      });
      return sendSuccess(res, updated);
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * DELETE /api/admin/modifiers/options/:id
 * Delete a modifier option (only if no snapshots).
 */
router.delete(
  '/options/:id',
  ...authAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = getRestaurantId(req);
      const { id } = req.params;

      const existing = await prisma.modifierOption.findFirst({
        where: { id },
        include: { modifierGroup: true },
      });
      if (!existing || existing.modifierGroup.restaurantId !== restaurantId) {
        return next(new AppError('Modifier option not found', 404, 'NOT_FOUND'));
      }

      const snapshotCount = await prisma.orderItemModifier.count({ where: { modifierOptionId: id } });
      if (snapshotCount > 0) {
        await prisma.modifierOption.update({ where: { id }, data: { isAvailable: false, updatedAt: new Date() } });
        return sendSuccess(res, { deactivated: true }, { message: 'Option has historical data and was deactivated' });
      }

      await prisma.modifierOption.delete({ where: { id } });
      return sendSuccess(res, { deleted: true }, { message: 'Modifier option deleted' });
    } catch (err) {
      return next(err);
    }
  }
);

// ── Menu Item ↔ Modifier Group Junction Endpoints ─────────

/**
 * GET /api/admin/modifiers/items/:menuItemId/groups
 * Get all modifier groups attached to a specific menu item.
 */
router.get(
  '/items/:menuItemId/groups',
  ...authAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = getRestaurantId(req);
      const { menuItemId } = req.params;

      const item = await prisma.menuItem.findFirst({ where: { id: menuItemId, restaurantId } });
      if (!item) return next(new AppError('Menu item not found', 404, 'NOT_FOUND'));

      const links = await prisma.menuItemModifierGroup.findMany({
        where: { menuItemId },
        include: {
          modifierGroup: {
            include: { options: { orderBy: { sortOrder: 'asc' } } },
          },
        },
        orderBy: { sortOrder: 'asc' },
      });

      const result = links.map((link) => ({
        ...link.modifierGroup,
        sortOrder: link.sortOrder,
        minSelectOverride: link.minSelectOverride,
        maxSelectOverride: link.maxSelectOverride,
        isRequiredOverride: link.isRequiredOverride,
      }));

      return sendSuccess(res, result);
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * POST /api/admin/modifiers/items/:menuItemId/groups
 * Attach a modifier group to a menu item.
 * Body: { modifierGroupId, sortOrder?, minSelectOverride?, maxSelectOverride?, isRequiredOverride? }
 */
router.post(
  '/items/:menuItemId/groups',
  ...authAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = getRestaurantId(req);
      const { menuItemId } = req.params;
      const { modifierGroupId } = req.body;

      if (!modifierGroupId) return next(new AppError('modifierGroupId is required', 400, 'VALIDATION_ERROR'));

      const [item, group] = await Promise.all([
        prisma.menuItem.findFirst({ where: { id: menuItemId, restaurantId } }),
        prisma.modifierGroup.findFirst({ where: { id: modifierGroupId, restaurantId } }),
      ]);

      if (!item) return next(new AppError('Menu item not found', 404, 'NOT_FOUND'));
      if (!group) return next(new AppError('Modifier group not found or does not belong to this restaurant', 403, 'FORBIDDEN'));

      const junctionData = junctionSchema.safeParse(req.body);
      if (!junctionData.success) {
        return next(new AppError(junctionData.error.errors[0].message, 400, 'VALIDATION_ERROR'));
      }

      const link = await prisma.menuItemModifierGroup.upsert({
        where: { menuItemId_modifierGroupId: { menuItemId, modifierGroupId } },
        create: { id: randomUUID(), menuItemId, modifierGroupId, ...junctionData.data, updatedAt: new Date() },
        update: { ...junctionData.data, updatedAt: new Date() },
        include: { modifierGroup: { include: { options: true } } },
      });

      return sendCreated(res, link, 'Modifier group attached to menu item');
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * PUT /api/admin/modifiers/items/:menuItemId/groups/:groupId
 * Update junction overrides (sortOrder, minSelectOverride, etc.).
 */
router.put(
  '/items/:menuItemId/groups/:groupId',
  ...authAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = getRestaurantId(req);
      const { menuItemId, groupId } = req.params;

      const item = await prisma.menuItem.findFirst({ where: { id: menuItemId, restaurantId } });
      if (!item) return next(new AppError('Menu item not found', 404, 'NOT_FOUND'));

      const junctionData = junctionSchema.partial().safeParse(req.body);
      if (!junctionData.success) {
        return next(new AppError(junctionData.error.errors[0].message, 400, 'VALIDATION_ERROR'));
      }

      const updated = await prisma.menuItemModifierGroup.update({
        where: { menuItemId_modifierGroupId: { menuItemId, modifierGroupId: groupId } },
        data: { ...junctionData.data, updatedAt: new Date() },
      });
      return sendSuccess(res, updated);
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * DELETE /api/admin/modifiers/items/:menuItemId/groups/:groupId
 * Detach a modifier group from a menu item.
 */
router.delete(
  '/items/:menuItemId/groups/:groupId',
  ...authAdmin,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = getRestaurantId(req);
      const { menuItemId, groupId } = req.params;

      const item = await prisma.menuItem.findFirst({ where: { id: menuItemId, restaurantId } });
      if (!item) return next(new AppError('Menu item not found', 404, 'NOT_FOUND'));

      await prisma.menuItemModifierGroup.delete({
        where: { menuItemId_modifierGroupId: { menuItemId, modifierGroupId: groupId } },
      });

      return sendSuccess(res, { detached: true }, { message: 'Modifier group detached from menu item' });
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
