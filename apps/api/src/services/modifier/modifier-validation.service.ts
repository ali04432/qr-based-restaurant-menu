import { randomUUID } from 'crypto';
import { ModifierActionType, Prisma } from '@prisma/client';
import { AppError } from '../../middleware/error.middleware';

// ============================================================
// Centralized Food Customization Validation & Pricing Service
//
// Enforces identical business rules, tenant isolation, dish-to-group
// association, required/min/max selection rules, availability, and
// server-authoritative paisa pricing across Customer & Waiter flows.
// ============================================================

export interface SubmittedModifierSelection {
  optionId: string;
  modifierGroupId?: string;
  action: 'ADD' | 'REMOVE' | 'SELECT';
  quantity?: number;
}

export interface OrderItemValidationInput {
  menuItemId: string;
  quantity: number;
  specialInstructions?: string | null;
  modifiers?: SubmittedModifierSelection[];
}

export interface AuthoritativeMenuItem {
  id: string;
  name: string;
  price: number;
  costPrice: number | null;
}

export interface LinkedModifierOptionRecord {
  id: string;
  modifierGroupId: string;
  name: string;
  priceAdjustment: number;
  isIncluded: boolean;
  isRemovable: boolean;
  maxQuantity: number;
  isAvailable: boolean;
}

export interface LinkedModifierGroupRecord {
  menuItemId: string;
  modifierGroupId: string;
  sortOrder: number;
  minSelectOverride: number | null;
  maxSelectOverride: number | null;
  isRequiredOverride: boolean | null;
  modifierGroup: {
    id: string;
    restaurantId: string;
    name: string;
    groupType: string;
    selectionType: string;
    minSelect: number;
    maxSelect: number | null;
    isRequired: boolean;
    isActive: boolean;
    options: LinkedModifierOptionRecord[];
  };
}

export interface ModifierSnapshotDraft {
  modifierGroupId: string;
  modifierOptionId: string;
  groupName: string;
  optionName: string;
  priceAdjustmentPaisas: number;
  quantity: number;
  actionType: ModifierActionType;
}

export interface PreparedOrderItem {
  id: string;
  menuItemId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  unitPricePaisas: number;
  costPriceAtOrder: number;
  subtotal: number;
  subtotalPaisas: number;
  specialInstructions: string | null;
  modifierSnapshots: ModifierSnapshotDraft[];
}

export interface PreparedOrderItemsResult {
  items: PreparedOrderItem[];
  subtotalPaisas: number;
  subtotal: number;
}

/**
 * Rejects any order request containing modifier selections while the
 * FOOD_CUSTOMIZATION_ENABLED feature flag is disabled.
 */
export function assertModifiersAllowedByFlag(
  items: ReadonlyArray<Pick<OrderItemValidationInput, 'modifiers'>>,
  customizationEnabled: boolean
): void {
  if (customizationEnabled) return;

  for (const item of items) {
    if (item.modifiers && item.modifiers.length > 0) {
      throw new AppError(
        'Food customization is currently disabled. Please remove modifier selections and retry.',
        400,
        'FEATURE_DISABLED'
      );
    }
  }
}

/**
 * Fetches all modifier groups (and all their options, active and inactive,
 * so unavailability produces a clear error) linked to the ordered menu items
 * within the authoritative restaurant tenant.
 */
export async function fetchLinkedModifierGroupsMap(
  tx: Prisma.TransactionClient,
  menuItemIds: string[],
  restaurantId: string
): Promise<Map<string, LinkedModifierGroupRecord[]>> {
  const links = await tx.menuItemModifierGroup.findMany({
    where: {
      menuItemId: { in: menuItemIds },
      modifierGroup: { restaurantId },
    },
    include: {
      modifierGroup: {
        include: {
          options: {
            orderBy: { sortOrder: 'asc' },
          },
        },
      },
    },
    orderBy: { sortOrder: 'asc' },
  });

  const grouped = new Map<string, LinkedModifierGroupRecord[]>();
  for (const link of links) {
    const arr = grouped.get(link.menuItemId) || [];
    arr.push(link);
    grouped.set(link.menuItemId, arr);
  }
  return grouped;
}

/**
 * Synthesizes human-readable kitchen instructions from authoritative
 * modifier snapshots paired with item-specific special instructions.
 */
export function synthesizeModifierInstructions(
  snapshots: ReadonlyArray<ModifierSnapshotDraft>,
  itemInstructions?: string | null
): string | null {
  const parts: string[] = [];

  const removes = snapshots
    .filter((m) => m.actionType === 'REMOVE')
    .map((m) => `❌ NO ${m.optionName}`);
  const adds = snapshots
    .filter((m) => m.actionType === 'ADD')
    .map((m) => {
      const amt = m.priceAdjustmentPaisas / 100;
      const qtyPrefix = m.quantity > 1 ? `${m.quantity}x ` : '';
      return amt > 0
        ? `➕ ${qtyPrefix}${m.optionName} (+Rs.${(amt * m.quantity).toFixed(0)})`
        : `➕ ${qtyPrefix}${m.optionName}`;
    });
  const selects = snapshots
    .filter((m) => m.actionType === 'SELECT')
    .map((m) => {
      const amt = m.priceAdjustmentPaisas / 100;
      const qtyPrefix = m.quantity > 1 ? `${m.quantity}x ` : '';
      return amt > 0
        ? `⚡ ${qtyPrefix}${m.optionName} (+Rs.${(amt * m.quantity).toFixed(0)})`
        : `⚡ ${qtyPrefix}${m.optionName}`;
    });

  if (removes.length) parts.push(removes.join(', '));
  if (adds.length) parts.push(adds.join(', '));
  if (selects.length) parts.push(selects.join(', '));
  if (itemInstructions?.trim()) parts.push(itemInstructions.trim());

  return parts.length > 0 ? parts.join(' | ') : null;
}

/**
 * Validates every item's modifiers against dish links, tenant isolation,
 * availability, action rules, required/min/max bounds, and quantities,
 * then computes authoritative integer-paisa prices and snapshot drafts.
 */
export function validateAndPriceOrderItems(params: {
  items: ReadonlyArray<OrderItemValidationInput>;
  dbItemMap: ReadonlyMap<string, AuthoritativeMenuItem>;
  linkedGroupsMap: ReadonlyMap<string, LinkedModifierGroupRecord[]>;
  restaurantId: string;
  customizationEnabled: boolean;
}): PreparedOrderItemsResult {
  const { items, dbItemMap, linkedGroupsMap, restaurantId, customizationEnabled } = params;

  assertModifiersAllowedByFlag(items, customizationEnabled);

  let totalSubtotalPaisas = 0;
  const preparedItems: PreparedOrderItem[] = [];

  for (const reqItem of items) {
    const dbItem = dbItemMap.get(reqItem.menuItemId);
    if (!dbItem) {
      throw new AppError(
        `Menu item "${reqItem.menuItemId}" was not found or is unavailable.`,
        404,
        'ITEM_NOT_FOUND'
      );
    }

    const basePaisas = Math.round(Number(dbItem.price) * 100);
    let modifierExtraPaisas = 0;
    const snapshots: ModifierSnapshotDraft[] = [];

    if (customizationEnabled) {
      const linkedGroups = linkedGroupsMap.get(reqItem.menuItemId) || [];
      const activeGroups: LinkedModifierGroupRecord[] = [];
      const optionLookup = new Map<
        string,
        { option: LinkedModifierOptionRecord; groupLink: LinkedModifierGroupRecord }
      >();
      const inactiveOptionIds = new Set<string>();

      for (const link of linkedGroups) {
        if (link.modifierGroup.restaurantId !== restaurantId) {
          continue;
        }
        if (!link.modifierGroup.isActive) {
          for (const opt of link.modifierGroup.options) {
            inactiveOptionIds.add(opt.id);
          }
          continue;
        }
        activeGroups.push(link);
        for (const opt of link.modifierGroup.options) {
          optionLookup.set(opt.id, { option: opt, groupLink: link });
        }
      }

      const submittedModifiers = reqItem.modifiers ?? [];
      const seenOptionIds = new Set<string>();
      const selectionCountByGroupId = new Map<string, number>();

      for (const sel of submittedModifiers) {
        if (seenOptionIds.has(sel.optionId)) {
          throw new AppError(
            `Duplicate modifier option "${sel.optionId}" in item "${dbItem.name}".`,
            400,
            'DUPLICATE_MODIFIER'
          );
        }
        seenOptionIds.add(sel.optionId);

        if (inactiveOptionIds.has(sel.optionId)) {
          throw new AppError(
            `Modifier group for option "${sel.optionId}" is currently inactive.`,
            400,
            'MODIFIER_GROUP_INACTIVE'
          );
        }

        const found = optionLookup.get(sel.optionId);
        if (!found) {
          throw new AppError(
            `Modifier option "${sel.optionId}" is invalid or not linked to "${dbItem.name}".`,
            400,
            'INVALID_MODIFIER'
          );
        }

        const { option, groupLink } = found;
        const group = groupLink.modifierGroup;

        if (sel.modifierGroupId && sel.modifierGroupId !== group.id) {
          throw new AppError(
            `Modifier option "${option.name}" does not belong to modifier group "${sel.modifierGroupId}".`,
            400,
            'INVALID_MODIFIER_GROUP'
          );
        }

        if (!option.isAvailable) {
          throw new AppError(
            `Modifier option "${option.name}" for "${dbItem.name}" is currently unavailable.`,
            400,
            'MODIFIER_UNAVAILABLE'
          );
        }

        const qty = sel.quantity ?? 1;
        if (!Number.isInteger(qty) || qty < 1) {
          throw new AppError(
            `Quantity for modifier "${option.name}" must be at least 1.`,
            400,
            'INVALID_MODIFIER_QUANTITY'
          );
        }
        if (qty > option.maxQuantity) {
          throw new AppError(
            `Maximum quantity for "${option.name}" is ${option.maxQuantity}.`,
            400,
            'MAX_QUANTITY_EXCEEDED'
          );
        }

        if (sel.action === 'REMOVE') {
          if (!option.isIncluded || !option.isRemovable) {
            throw new AppError(
              `Ingredient "${option.name}" in "${dbItem.name}" cannot be removed.`,
              400,
              'NOT_REMOVABLE'
            );
          }
          snapshots.push({
            modifierGroupId: group.id,
            modifierOptionId: option.id,
            groupName: group.name,
            optionName: option.name,
            priceAdjustmentPaisas: 0,
            quantity: qty,
            actionType: ModifierActionType.REMOVE,
          });
        } else {
          // ADD / SELECT — use authoritative DB price only
          const optionPaisas = Math.round(Number(option.priceAdjustment) * 100);
          modifierExtraPaisas += optionPaisas * qty;

          const prevCount = selectionCountByGroupId.get(group.id) ?? 0;
          selectionCountByGroupId.set(group.id, prevCount + 1);

          snapshots.push({
            modifierGroupId: group.id,
            modifierOptionId: option.id,
            groupName: group.name,
            optionName: option.name,
            priceAdjustmentPaisas: optionPaisas,
            quantity: qty,
            actionType:
              sel.action === 'SELECT'
                ? ModifierActionType.SELECT
                : ModifierActionType.ADD,
          });
        }
      }

      // Always validate ALL active linked groups on the dish, even when
      // reqItem.modifiers is empty or omitted (prevents required-group bypass).
      for (const link of activeGroups) {
        const group = link.modifierGroup;
        const isRequired = link.isRequiredOverride ?? group.isRequired;
        const rawMin = link.minSelectOverride ?? group.minSelect;
        const effectiveMin = isRequired ? Math.max(1, rawMin) : rawMin;

        const rawMax = link.maxSelectOverride ?? group.maxSelect;
        const effectiveMax =
          group.selectionType === 'SINGLE'
            ? rawMax !== null && rawMax !== undefined
              ? Math.min(1, rawMax)
              : 1
            : rawMax;

        const selectedCount = selectionCountByGroupId.get(group.id) ?? 0;

        if (effectiveMin > 0 && selectedCount < effectiveMin) {
          throw new AppError(
            `"${group.name}" requires at least ${effectiveMin} selection(s) for "${dbItem.name}".`,
            400,
            'REQUIRED_GROUP_UNSATISFIED'
          );
        }

        if (
          effectiveMax !== null &&
          effectiveMax !== undefined &&
          effectiveMax > 0 &&
          selectedCount > effectiveMax
        ) {
          throw new AppError(
            `"${group.name}" allows at most ${effectiveMax} selection(s) for "${dbItem.name}".`,
            400,
            'MAX_SELECTIONS_EXCEEDED'
          );
        }
      }
    }

    const unitPricePaisas = basePaisas + modifierExtraPaisas;
    const itemSubtotalPaisas = unitPricePaisas * reqItem.quantity;
    totalSubtotalPaisas += itemSubtotalPaisas;

    const specialInstructions = synthesizeModifierInstructions(
      snapshots,
      reqItem.specialInstructions
    );

    preparedItems.push({
      id: randomUUID(),
      menuItemId: dbItem.id,
      name: dbItem.name,
      quantity: reqItem.quantity,
      unitPrice: unitPricePaisas / 100,
      unitPricePaisas,
      costPriceAtOrder: Number(dbItem.costPrice ?? 0),
      subtotal: itemSubtotalPaisas / 100,
      subtotalPaisas: itemSubtotalPaisas,
      specialInstructions,
      modifierSnapshots: snapshots,
    });
  }

  return {
    items: preparedItems,
    subtotalPaisas: totalSubtotalPaisas,
    subtotal: totalSubtotalPaisas / 100,
  };
}

/**
 * Maps validated modifier snapshot drafts into strictly-typed Prisma
 * OrderItemModifierCreateManyInput rows (with zero invalid fields or `any` casts).
 */
export function buildOrderItemModifierCreateRows(
  preparedItems: ReadonlyArray<Pick<PreparedOrderItem, 'id' | 'modifierSnapshots'>>
): Prisma.OrderItemModifierCreateManyInput[] {
  const rows: Prisma.OrderItemModifierCreateManyInput[] = [];
  for (const item of preparedItems) {
    for (const snap of item.modifierSnapshots) {
      rows.push({
        id: randomUUID(),
        orderItemId: item.id,
        modifierGroupId: snap.modifierGroupId,
        modifierOptionId: snap.modifierOptionId,
        groupName: snap.groupName,
        optionName: snap.optionName,
        priceAdjustment: snap.priceAdjustmentPaisas / 100,
        quantity: snap.quantity,
        actionType: snap.actionType,
      });
    }
  }
  return rows;
}
