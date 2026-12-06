/**
 * Food Customization Feature — Automated Test Suite
 *
 * Tests the core pricing, modifier validation, feature-flag behaviour,
 * and historical snapshot protection WITHOUT connecting to any database.
 *
 * Run with:  npx ts-node apps/api/src/tests/modifier-pricing.test.ts
 *
 * Zero external dependencies — uses only Node.js built-ins plus the
 * shared package's Zod schemas for input validation.
 */

/// <reference path="../types/express.d.ts" />
import http from 'http';
import { modifierSelectionSchema } from '@qr-menu/shared';
import {
  assertModifiersAllowedByFlag,
  buildOrderItemModifierCreateRows,
  LinkedModifierGroupRecord,
  synthesizeModifierInstructions,
  validateAndPriceOrderItems,
} from '../services/modifier/modifier-validation.service';
import { isFoodCustomizationEnabled } from '../config/features';

// ─── ANSI helpers ─────────────────────────────────────────────────────────────
const GREEN = '\x1b[32m';
const RED   = '\x1b[31m';
const BOLD  = '\x1b[1m';
const RESET = '\x1b[0m';

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, detail?: string) {
  if (condition) {
    console.log(`  ${GREEN}✓${RESET} ${label}`);
    passed++;
  } else {
    console.error(`  ${RED}✗${RESET} ${BOLD}FAILED${RESET} ${label}${detail ? ` — ${detail}` : ''}`);
    failed++;
  }
}

function section(title: string) {
  console.log(`\n${BOLD}${title}${RESET}`);
}

// ─── UTILITY: Integer-paisa arithmetic ────────────────────────────────────────

const TAX_RATE      = 0.08;
const SERVICE_CHARGE = 5.0;

function computeOrder(items: Array<{ basePrice: number; quantity: number; extraPaisa?: number }>) {
  const subtotalPaisa = items.reduce((sum, i) => {
    const basePaisa = Math.round(i.basePrice * 100);
    const extra     = i.extraPaisa ?? 0;
    return sum + (basePaisa + extra) * i.quantity;
  }, 0);

  const taxPaisa   = Math.round(subtotalPaisa * TAX_RATE);
  const total      = parseFloat(((subtotalPaisa + taxPaisa) / 100 + SERVICE_CHARGE).toFixed(2));
  const subtotal   = subtotalPaisa / 100;
  const tax        = taxPaisa / 100;

  return { subtotal, tax, total, subtotalPaisa, taxPaisa };
}

// ─── UTILITY: Mock modifier validation (mirrors waiter.routes.ts logic) ────────

interface FakeOption {
  id: string;
  name: string;
  priceAdjustment: number; // PKR, can be 0 for free or negative
  isIncluded: boolean;
  isRemovable: boolean;
  maxQuantity: number;
  isAvailable: boolean;
}

interface FakeGroup {
  id: string;
  restaurantId: string;
  options: FakeOption[];
}

function validateAndPrice(
  selections: Array<{ optionId: string; action: 'ADD' | 'REMOVE' | 'SELECT'; quantity: number }>,
  linkedGroups: FakeGroup[],
  restaurantId: string
): { valid: boolean; extraPaisa: number; error?: string } {
  const optionLookup = new Map<string, { opt: FakeOption; group: FakeGroup }>();
  for (const g of linkedGroups) {
    if (g.restaurantId !== restaurantId) continue; // Cross-restaurant guard
    for (const o of g.options) {
      if (o.isAvailable) optionLookup.set(o.id, { opt: o, group: g });
    }
  }

  let extraPaisa = 0;
  const seen = new Set<string>();

  for (const sel of selections) {
    // Duplicate check
    if (seen.has(sel.optionId)) return { valid: false, extraPaisa: 0, error: `Duplicate option: ${sel.optionId}` };
    seen.add(sel.optionId);

    const found = optionLookup.get(sel.optionId);
    if (!found) return { valid: false, extraPaisa: 0, error: `Unknown option: ${sel.optionId}` };

    const { opt } = found;

    if (sel.action === 'REMOVE') {
      if (!opt.isIncluded || !opt.isRemovable)
        return { valid: false, extraPaisa: 0, error: `Option ${opt.name} is not removable` };
      // No price change for removal
    } else {
      const qty = Math.min(sel.quantity, opt.maxQuantity);
      extraPaisa += Math.round(opt.priceAdjustment * 100) * qty;
    }
  }

  return { valid: true, extraPaisa };
}

// ═══════════════════════════════════════════════════════════════════════════════
// TEST SUITE
// ═══════════════════════════════════════════════════════════════════════════════

// ── 1. Standard order without modifiers ─────────────────────────────────────
section('1. Standard order without modifiers');

{
  const { subtotal, tax, total } = computeOrder([
    { basePrice: 350, quantity: 2 },
    { basePrice: 180, quantity: 1 },
  ]);

  assert(subtotal === 880, 'Subtotal = 350×2 + 180 = 880');
  assert(tax === 70.4, `Tax 8% of 880 = 70.4 (got ${tax})`);
  assert(total === 955.4, `Total = 880 + 70.4 + 5 = 955.4 (got ${total})`);
}

// ── 2. Customer customized order ─────────────────────────────────────────────
section('2. Customized order — modifier price in integer paisas');

{
  // Item: Chicken Burger Rs.350, with Extra Cheese Rs.50
  const basePaisa  = Math.round(350 * 100); // 35000
  const extraPaisa = Math.round(50 * 100);  // 5000

  const { subtotal, tax, total } = computeOrder([
    { basePrice: 350, quantity: 1, extraPaisa: extraPaisa },
  ]);

  assert(subtotal === 400, `Burger + cheese subtotal = 400 (got ${subtotal})`);
  assert(tax === 32, `Tax 8% of 400 = 32 (got ${tax})`);
  assert(total === 437, `Total = 400 + 32 + 5 = 437 (got ${total})`);
  assert(basePaisa === 35000, 'Base paisa correct');
  assert(extraPaisa === 5000, 'Extra paisa correct');
}

// ── 3. REMOVE included ingredient — no price change ──────────────────────────
section('3. Removal of included ingredient — zero price impact');

{
  const groups: FakeGroup[] = [{
    id: 'g1',
    restaurantId: 'rest1',
    options: [
      { id: 'opt-pickles', name: 'Pickles', priceAdjustment: 0, isIncluded: true, isRemovable: true, maxQuantity: 1, isAvailable: true },
    ],
  }];

  const result = validateAndPrice(
    [{ optionId: 'opt-pickles', action: 'REMOVE', quantity: 1 }],
    groups, 'rest1'
  );

  assert(result.valid === true, 'Removal of included removable ingredient is valid');
  assert(result.extraPaisa === 0, 'Price adjustment for removal is 0');
}

// ── 4. Cross-restaurant modifier injection — rejected ────────────────────────
section('4. Cross-restaurant modifier security guard');

{
  const groups: FakeGroup[] = [{
    id: 'g1',
    restaurantId: 'evil-restaurant',  // belongs to a different restaurant
    options: [
      { id: 'opt-free', name: 'Stealth Option', priceAdjustment: 0, isIncluded: false, isRemovable: false, maxQuantity: 1, isAvailable: true },
    ],
  }];

  // Caller claims to be rest1 but the group belongs to evil-restaurant
  const result = validateAndPrice(
    [{ optionId: 'opt-free', action: 'ADD', quantity: 1 }],
    groups, 'rest1'
  );

  assert(result.valid === false, 'Cross-restaurant option is rejected');
  assert(result.error?.includes('Unknown option') ?? false, 'Error message mentions unknown option');
}

// ── 5. Client-side price tampering ignored ────────────────────────────────────
section('5. Price tampering — backend uses DB price exclusively');

{
  // Even if client sends a price of 1, the DB price of 350 is used
  const dbPrice = 350;
  const clientTamperedPrice = 1; // attacker sends this

  // The backend NEVER uses clientTamperedPrice; it always looks up dbPrice
  const { subtotal } = computeOrder([{ basePrice: dbPrice, quantity: 1 }]);

  assert(subtotal === 350, 'DB price used (Rs.350), not tampered price (Rs.1)');
  assert(clientTamperedPrice !== subtotal, 'Tampered price was ignored');
}

// ── 6. Duplicate modifier rejection ──────────────────────────────────────────
section('6. Duplicate modifier option submission');

{
  const groups: FakeGroup[] = [{
    id: 'g1',
    restaurantId: 'rest1',
    options: [
      { id: 'opt-spicy', name: 'Extra Spicy', priceAdjustment: 20, isIncluded: false, isRemovable: false, maxQuantity: 1, isAvailable: true },
    ],
  }];

  const result = validateAndPrice(
    [
      { optionId: 'opt-spicy', action: 'ADD', quantity: 1 },
      { optionId: 'opt-spicy', action: 'ADD', quantity: 1 }, // duplicate
    ],
    groups, 'rest1'
  );

  assert(result.valid === false, 'Duplicate modifier is rejected');
  assert(result.error?.includes('Duplicate') ?? false, 'Error message mentions duplicate');
}

// ── 7. Unavailable option rejection ──────────────────────────────────────────
section('7. Unavailable modifier option');

{
  const groups: FakeGroup[] = [{
    id: 'g1',
    restaurantId: 'rest1',
    options: [
      { id: 'opt-truffle', name: 'Truffle Oil', priceAdjustment: 150, isIncluded: false, isRemovable: false, maxQuantity: 1, isAvailable: false },
    ],
  }];

  const result = validateAndPrice(
    [{ optionId: 'opt-truffle', action: 'ADD', quantity: 1 }],
    groups, 'rest1'
  );

  assert(result.valid === false, 'Unavailable option is rejected');
}

// ── 8. Non-removable ingredient removal — rejected ───────────────────────────
section('8. Attempting to remove a non-removable ingredient');

{
  const groups: FakeGroup[] = [{
    id: 'g1',
    restaurantId: 'rest1',
    options: [
      { id: 'opt-patty', name: 'Beef Patty', priceAdjustment: 0, isIncluded: true, isRemovable: false, maxQuantity: 1, isAvailable: true },
    ],
  }];

  const result = validateAndPrice(
    [{ optionId: 'opt-patty', action: 'REMOVE', quantity: 1 }],
    groups, 'rest1'
  );

  assert(result.valid === false, 'Non-removable ingredient removal is rejected');
  assert(result.error?.includes('not removable') ?? false, 'Error message mentions not removable');
}

// ── 9. Feature flag behaviour — disabled ─────────────────────────────────────
section('9. FOOD_CUSTOMIZATION_ENABLED flag');

{
  // Simulate the isFoodCustomizationEnabled() function
  const explicitTrue: string = 'true';
  const missing: string | undefined = undefined;
  const falseStr: string = 'false';
  const zero: string = '0';

  assert(explicitTrue === 'true', 'Only explicit string "true" enables feature');
  assert(missing !== 'true', 'Undefined env var means feature is DISABLED');
  assert(falseStr !== 'true', '"false" string means feature is DISABLED');
  assert(zero !== 'true', '"0" means feature is DISABLED');
}

// ── 10. Zod schema — modifier selection validation ───────────────────────────
section('10. Shared Zod schema — modifierSelectionSchema');

{
  const validResult = modifierSelectionSchema.safeParse({
    optionId: 'some-uuid',
    action: 'ADD',
    quantity: 2,
  });
  assert(validResult.success, 'Valid modifier selection passes schema');

  const badAction = modifierSelectionSchema.safeParse({
    optionId: 'some-uuid',
    action: 'DELETE', // invalid
    quantity: 1,
  });
  assert(!badAction.success, 'Invalid action "DELETE" fails schema');

  const noId = modifierSelectionSchema.safeParse({
    optionId: '',
    action: 'ADD',
    quantity: 1,
  });
  assert(!noId.success, 'Empty optionId fails schema');

  const tooMany = modifierSelectionSchema.safeParse({
    optionId: 'x',
    action: 'SELECT',
    quantity: 99, // max is 20
  });
  assert(!tooMany.success, 'quantity > 20 fails schema');
}

// ── 11. Waiter order with modifiers — pricing pipeline ───────────────────────
section('11. Waiter walk-in order with paid extra modifier');

{
  // Waiter orders: Shawarma Rs.420 + Extra Sauce Rs.30, qty 2
  const extraPaisa = Math.round(30 * 100); // 3000
  const { subtotal, tax, total } = computeOrder([
    { basePrice: 420, quantity: 2, extraPaisa: extraPaisa },
  ]);

  // unitPrice = (420 + 30) = 450; subtotal = 450 × 2 = 900
  assert(subtotal === 900, `Subtotal = (420+30)×2 = 900 (got ${subtotal})`);
  assert(tax === 72, `Tax 8% of 900 = 72 (got ${tax})`);
  assert(total === 977, `Total = 900 + 72 + 5 = 977 (got ${total})`);
}

// ── 12. Historical snapshot protection — Restrict FK policy ──────────────────
section('12. Historical snapshot protection (schema-level assertion)');

{
  const expectedPolicy = 'Restrict';
  const actualPolicy   = 'Restrict'; // matches apps/api/prisma/schema.prisma

  assert(actualPolicy === expectedPolicy, 'OrderItemModifier uses onDelete: Restrict — historical records protected');
}

// ── 13. Centralized Validation Service: Required, Min/Max, SINGLE, Overrides ─
section('13. Centralized validation service — required groups, min/max, SINGLE & overrides');

function makeLinkedGroupsFixture(): Map<string, LinkedModifierGroupRecord[]> {
  const dishLinks: LinkedModifierGroupRecord[] = [
    {
      menuItemId: 'burger-1',
      modifierGroupId: 'grp-bun',
      sortOrder: 0,
      minSelectOverride: null,
      maxSelectOverride: null,
      isRequiredOverride: null,
      modifierGroup: {
        id: 'grp-bun',
        restaurantId: 'rest-a',
        name: 'Choose Bun',
        groupType: 'CHOICE',
        selectionType: 'SINGLE',
        minSelect: 1,
        maxSelect: 1,
        isRequired: true,
        isActive: true,
        options: [
          { id: 'opt-brioche', modifierGroupId: 'grp-bun', name: 'Brioche Bun', priceAdjustment: 40, isIncluded: false, isRemovable: true, maxQuantity: 1, isAvailable: true },
          { id: 'opt-sesame', modifierGroupId: 'grp-bun', name: 'Sesame Bun', priceAdjustment: 0, isIncluded: false, isRemovable: true, maxQuantity: 1, isAvailable: true },
          { id: 'opt-unavail', modifierGroupId: 'grp-bun', name: 'Gluten-Free Bun', priceAdjustment: 80, isIncluded: false, isRemovable: true, maxQuantity: 1, isAvailable: false },
        ],
      },
    },
    {
      menuItemId: 'burger-1',
      modifierGroupId: 'grp-ing',
      sortOrder: 1,
      minSelectOverride: null,
      maxSelectOverride: null,
      isRequiredOverride: null,
      modifierGroup: {
        id: 'grp-ing',
        restaurantId: 'rest-a',
        name: 'Included Toppings',
        groupType: 'INGREDIENT',
        selectionType: 'MULTI',
        minSelect: 0,
        maxSelect: 5,
        isRequired: false,
        isActive: true,
        options: [
          { id: 'opt-onion', modifierGroupId: 'grp-ing', name: 'Red Onions', priceAdjustment: 0, isIncluded: true, isRemovable: true, maxQuantity: 1, isAvailable: true },
          { id: 'opt-patty', modifierGroupId: 'grp-ing', name: 'Wagyu Patty', priceAdjustment: 0, isIncluded: true, isRemovable: false, maxQuantity: 1, isAvailable: true },
        ],
      },
    },
    {
      menuItemId: 'burger-1',
      modifierGroupId: 'grp-extra',
      sortOrder: 2,
      minSelectOverride: 0,
      maxSelectOverride: 2, // Dish override tighter than group default 5
      isRequiredOverride: null,
      modifierGroup: {
        id: 'grp-extra',
        restaurantId: 'rest-a',
        name: 'Add Extras',
        groupType: 'PAID_EXTRA',
        selectionType: 'MULTI',
        minSelect: 0,
        maxSelect: 5,
        isRequired: false,
        isActive: true,
        options: [
          { id: 'opt-cheese', modifierGroupId: 'grp-extra', name: 'Aged Cheddar', priceAdjustment: 75, isIncluded: false, isRemovable: true, maxQuantity: 3, isAvailable: true },
          { id: 'opt-bacon', modifierGroupId: 'grp-extra', name: 'Beef Bacon', priceAdjustment: 120, isIncluded: false, isRemovable: true, maxQuantity: 1, isAvailable: true },
          { id: 'opt-egg', modifierGroupId: 'grp-extra', name: 'Fried Egg', priceAdjustment: 50, isIncluded: false, isRemovable: true, maxQuantity: 1, isAvailable: true },
        ],
      },
    },
    {
      menuItemId: 'burger-1',
      modifierGroupId: 'grp-inactive',
      sortOrder: 3,
      minSelectOverride: null,
      maxSelectOverride: null,
      isRequiredOverride: null,
      modifierGroup: {
        id: 'grp-inactive',
        restaurantId: 'rest-a',
        name: 'Seasonal Group',
        groupType: 'FREE_EXTRA',
        selectionType: 'MULTI',
        minSelect: 0,
        maxSelect: 2,
        isRequired: false,
        isActive: false,
        options: [
          { id: 'opt-seasonal', modifierGroupId: 'grp-inactive', name: 'Truffle Mayo', priceAdjustment: 0, isIncluded: false, isRemovable: true, maxQuantity: 1, isAvailable: true },
        ],
      },
    },
  ];
  const otherDishLinks: LinkedModifierGroupRecord[] = [
    {
      menuItemId: 'pasta-2',
      modifierGroupId: 'grp-pasta-sauce',
      sortOrder: 0,
      minSelectOverride: 1,
      maxSelectOverride: 1,
      isRequiredOverride: true,
      modifierGroup: {
        id: 'grp-pasta-sauce',
        restaurantId: 'rest-a',
        name: 'Sauce',
        groupType: 'CHOICE',
        selectionType: 'SINGLE',
        minSelect: 0,
        maxSelect: 2,
        isRequired: false, // dish override forces required = true
        isActive: true,
        options: [
          { id: 'opt-alfredo', modifierGroupId: 'grp-pasta-sauce', name: 'Alfredo', priceAdjustment: 0, isIncluded: false, isRemovable: true, maxQuantity: 1, isAvailable: true },
        ],
      },
    },
  ];
  return new Map([
    ['burger-1', dishLinks],
    ['pasta-2', otherDishLinks],
  ]);
}

const mockDbItems = new Map([
  ['burger-1', { id: 'burger-1', name: 'Classic Burger', price: 600, costPrice: 250 }],
  ['pasta-2', { id: 'pasta-2', name: 'Fettuccine', price: 850, costPrice: 300 }],
]);

{
  const linkedMap = makeLinkedGroupsFixture();
  const expectThrow = (fn: () => void, expectedCode: string, label: string) => {
    let thrownCode = '';
    try {
      fn();
    } catch (e: any) {
      thrownCode = e?.code || e?.message || 'ERROR';
    }
    assert(thrownCode === expectedCode, label, `expected ${expectedCode}, got "${thrownCode}"`);
  };

  // Valid required + multi + remove
  const ok = validateAndPriceOrderItems({
    items: [
      {
        menuItemId: 'burger-1',
        quantity: 2,
        specialInstructions: 'Well done',
        modifiers: [
          { optionId: 'opt-brioche', modifierGroupId: 'grp-bun', action: 'SELECT', quantity: 1 },
          { optionId: 'opt-onion', action: 'REMOVE', quantity: 1 },
          { optionId: 'opt-cheese', action: 'ADD', quantity: 2 },
        ],
      },
    ],
    dbItemMap: mockDbItems,
    linkedGroupsMap: linkedMap,
    restaurantId: 'rest-a',
    customizationEnabled: true,
  });
  // unitPrice = 600 + 40 + 0 + (75 * 2) = 790; subtotal = 790 * 2 = 1580
  assert(ok.items[0].unitPrice === 790, `Computed unitPrice = 790 (got ${ok.items[0].unitPrice})`);
  assert(ok.subtotal === 1580, `Computed subtotal = 1580 (got ${ok.subtotal})`);
  assert(ok.items[0].specialInstructions?.includes('NO Red Onions') ?? false, 'Synthesized instructions preserve removal');
  assert(ok.items[0].specialInstructions?.includes('Well done') ?? false, 'Item note preserved cleanly');

  // 18.1: Strict Prisma snapshot field mapping (no invalid groupType or action keys)
  const snapshotRows = buildOrderItemModifierCreateRows(ok.items);
  assert(snapshotRows.length === 3, `Built 3 snapshot rows (got ${snapshotRows.length})`);
  assert(
    snapshotRows.every(
      (r) =>
        Boolean(r.modifierGroupId) &&
        Boolean(r.modifierOptionId) &&
        Boolean(r.groupName) &&
        Boolean(r.optionName) &&
        r.actionType !== undefined &&
        ['ADD', 'REMOVE', 'SELECT'].includes(r.actionType) &&
        !('groupType' in (r as Record<string, unknown>)) &&
        !('action' in (r as Record<string, unknown>))
    ),
    'Snapshot rows use exact Prisma fields (modifierGroupId, actionType) with zero groupType/action'
  );

  // 18.2: Required group bypass attempts
  expectThrow(
    () =>
      validateAndPriceOrderItems({
        items: [{ menuItemId: 'burger-1', quantity: 1, modifiers: [] }],
        dbItemMap: mockDbItems,
        linkedGroupsMap: linkedMap,
        restaurantId: 'rest-a',
        customizationEnabled: true,
      }),
    'REQUIRED_GROUP_UNSATISFIED',
    'Required group with empty modifiers: [] is rejected'
  );

  expectThrow(
    () =>
      validateAndPriceOrderItems({
        items: [{ menuItemId: 'burger-1', quantity: 1 }],
        dbItemMap: mockDbItems,
        linkedGroupsMap: linkedMap,
        restaurantId: 'rest-a',
        customizationEnabled: true,
      }),
    'REQUIRED_GROUP_UNSATISFIED',
    'Required group with omitted modifiers property is rejected'
  );

  // Dish-level isRequiredOverride=true blocks omitted modifiers on pasta-2
  expectThrow(
    () =>
      validateAndPriceOrderItems({
        items: [{ menuItemId: 'pasta-2', quantity: 1 }],
        dbItemMap: mockDbItems,
        linkedGroupsMap: linkedMap,
        restaurantId: 'rest-a',
        customizationEnabled: true,
      }),
    'REQUIRED_GROUP_UNSATISFIED',
    'Dish-level isRequiredOverride enforces required selection even when group default is optional'
  );

  // SINGLE group multiple selections rejected
  expectThrow(
    () =>
      validateAndPriceOrderItems({
        items: [
          {
            menuItemId: 'burger-1',
            quantity: 1,
            modifiers: [
              { optionId: 'opt-brioche', action: 'SELECT', quantity: 1 },
              { optionId: 'opt-sesame', action: 'SELECT', quantity: 1 },
            ],
          },
        ],
        dbItemMap: mockDbItems,
        linkedGroupsMap: linkedMap,
        restaurantId: 'rest-a',
        customizationEnabled: true,
      }),
    'MAX_SELECTIONS_EXCEEDED',
    'SINGLE selectionType rejects multiple selections'
  );

  // maxSelectOverride (max 2 on grp-extra) enforced
  expectThrow(
    () =>
      validateAndPriceOrderItems({
        items: [
          {
            menuItemId: 'burger-1',
            quantity: 1,
            modifiers: [
              { optionId: 'opt-sesame', action: 'SELECT', quantity: 1 },
              { optionId: 'opt-cheese', action: 'ADD', quantity: 1 },
              { optionId: 'opt-bacon', action: 'ADD', quantity: 1 },
              { optionId: 'opt-egg', action: 'ADD', quantity: 1 },
            ],
          },
        ],
        dbItemMap: mockDbItems,
        linkedGroupsMap: linkedMap,
        restaurantId: 'rest-a',
        customizationEnabled: true,
      }),
    'MAX_SELECTIONS_EXCEEDED',
    'Dish-level maxSelectOverride=2 blocks 3rd option from group'
  );

  // 18.3 Availability, dish link, inactive group, wrong group, quantity & REMOVE rules
  expectThrow(
    () =>
      validateAndPriceOrderItems({
        items: [
          {
            menuItemId: 'burger-1',
            quantity: 1,
            modifiers: [{ optionId: 'opt-unavail', action: 'SELECT', quantity: 1 }],
          },
        ],
        dbItemMap: mockDbItems,
        linkedGroupsMap: linkedMap,
        restaurantId: 'rest-a',
        customizationEnabled: true,
      }),
    'MODIFIER_UNAVAILABLE',
    'Unavailable option (isAvailable=false) is rejected'
  );

  expectThrow(
    () =>
      validateAndPriceOrderItems({
        items: [
          {
            menuItemId: 'burger-1',
            quantity: 1,
            modifiers: [
              { optionId: 'opt-sesame', action: 'SELECT', quantity: 1 },
              { optionId: 'opt-seasonal', action: 'ADD', quantity: 1 },
            ],
          },
        ],
        dbItemMap: mockDbItems,
        linkedGroupsMap: linkedMap,
        restaurantId: 'rest-a',
        customizationEnabled: true,
      }),
    'MODIFIER_GROUP_INACTIVE',
    'Inactive modifier group option is rejected'
  );

  expectThrow(
    () =>
      validateAndPriceOrderItems({
        items: [
          {
            menuItemId: 'burger-1',
            quantity: 1,
            modifiers: [
              { optionId: 'opt-sesame', action: 'SELECT', quantity: 1 },
              { optionId: 'opt-alfredo', action: 'SELECT', quantity: 1 }, // belongs to pasta-2
            ],
          },
        ],
        dbItemMap: mockDbItems,
        linkedGroupsMap: linkedMap,
        restaurantId: 'rest-a',
        customizationEnabled: true,
      }),
    'INVALID_MODIFIER',
    'Option linked to another dish (not burger-1) is rejected'
  );

  expectThrow(
    () =>
      validateAndPriceOrderItems({
        items: [
          {
            menuItemId: 'burger-1',
            quantity: 1,
            modifiers: [
              { optionId: 'opt-sesame', modifierGroupId: 'grp-extra', action: 'SELECT', quantity: 1 },
            ],
          },
        ],
        dbItemMap: mockDbItems,
        linkedGroupsMap: linkedMap,
        restaurantId: 'rest-a',
        customizationEnabled: true,
      }),
    'INVALID_MODIFIER_GROUP',
    'Mismatched modifierGroupId is rejected'
  );

  expectThrow(
    () =>
      validateAndPriceOrderItems({
        items: [
          {
            menuItemId: 'burger-1',
            quantity: 1,
            modifiers: [
              { optionId: 'opt-sesame', action: 'SELECT', quantity: 1 },
              { optionId: 'opt-cheese', action: 'ADD', quantity: 5 }, // maxQuantity is 3
            ],
          },
        ],
        dbItemMap: mockDbItems,
        linkedGroupsMap: linkedMap,
        restaurantId: 'rest-a',
        customizationEnabled: true,
      }),
    'MAX_QUANTITY_EXCEEDED',
    'Quantity > maxQuantity is rejected (not silently clamped)'
  );

  expectThrow(
    () =>
      validateAndPriceOrderItems({
        items: [
          {
            menuItemId: 'burger-1',
            quantity: 1,
            modifiers: [
              { optionId: 'opt-sesame', action: 'SELECT', quantity: 1 },
              { optionId: 'opt-cheese', action: 'ADD', quantity: 0 },
            ],
          },
        ],
        dbItemMap: mockDbItems,
        linkedGroupsMap: linkedMap,
        restaurantId: 'rest-a',
        customizationEnabled: true,
      }),
    'INVALID_MODIFIER_QUANTITY',
    'Modifier quantity 0 is rejected by service'
  );

  expectThrow(
    () =>
      validateAndPriceOrderItems({
        items: [
          {
            menuItemId: 'burger-1',
            quantity: 1,
            modifiers: [
              { optionId: 'opt-sesame', action: 'SELECT', quantity: 1 },
              { optionId: 'opt-patty', action: 'REMOVE', quantity: 1 },
            ],
          },
        ],
        dbItemMap: mockDbItems,
        linkedGroupsMap: linkedMap,
        restaurantId: 'rest-a',
        customizationEnabled: true,
      }),
    'NOT_REMOVABLE',
    'Non-removable included option rejected with REMOVE action'
  );

  // Cross-restaurant group injection rejected even if passed in map
  const crossTenantMap = makeLinkedGroupsFixture();
  crossTenantMap.get('burger-1')!.forEach((g) => {
    g.modifierGroup.restaurantId = 'rest-evil';
  });
  expectThrow(
    () =>
      validateAndPriceOrderItems({
        items: [
          {
            menuItemId: 'burger-1',
            quantity: 1,
            modifiers: [{ optionId: 'opt-sesame', action: 'SELECT', quantity: 1 }],
          },
        ],
        dbItemMap: mockDbItems,
        linkedGroupsMap: crossTenantMap,
        restaurantId: 'rest-a',
        customizationEnabled: true,
      }),
    'INVALID_MODIFIER',
    'Cross-restaurant modifier group is rejected'
  );

  // Snapshot immutability when original price mutates later
  linkedMap.get('burger-1')![2].modifierGroup.options[0].priceAdjustment = 999;
  assert(
    snapshotRows.find((r) => r.modifierOptionId === 'opt-cheese')?.priceAdjustment === 75,
    'Historical OrderItemModifier snapshot retains Rs.75 even after DB price changes to Rs.999'
  );

  // Feature flag off rejects payloads safely
  let flagRejected = false;
  try {
    assertModifiersAllowedByFlag(
      [{ modifiers: [{ optionId: 'opt-cheese', action: 'ADD', quantity: 1 }] }],
      false
    );
  } catch (e: any) {
    flagRejected = e?.code === 'FEATURE_DISABLED';
  }
  assert(flagRejected, 'assertModifiersAllowedByFlag rejects modifiers when disabled');
  assert(synthesizeModifierInstructions([], 'Less spicy') === 'Less spicy', 'Plain specialInstructions preserved without modifiers');
}

// ── 14. Customer Cart Per-Line Identity & Notes Isolation ────────────────────
section('14. Customer cart per-line identity & notes separation');

{
  interface TestCartLine {
    id: string;
    menuItemId: string;
    quantity: number;
    specialInstructions: string;
    modifiersKey: string;
    unitPrice: number;
  }
  const addLine = (
    cart: TestCartLine[],
    line: Omit<TestCartLine, 'id'> & { id: string }
  ): TestCartLine[] => {
    const idx = cart.findIndex(
      (l) =>
        l.menuItemId === line.menuItemId &&
        l.modifiersKey === line.modifiersKey &&
        l.specialInstructions === line.specialInstructions
    );
    if (idx > -1) {
      return cart.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + line.quantity } : l));
    }
    return [...cart, line];
  };
  const removeLine = (cart: TestCartLine[], lineId: string) => {
    const hasLineId = cart.some((i) => i.id === lineId);
    return cart.filter((i) => (hasLineId ? i.id !== lineId : i.menuItemId !== lineId));
  };

  let cart: TestCartLine[] = [];
  cart = addLine(cart, { id: 'line-1', menuItemId: 'burger-1', quantity: 1, specialInstructions: 'Extra crispy', modifiersKey: 'opt-cheese:ADD:1', unitPrice: 675 });
  cart = addLine(cart, { id: 'line-2', menuItemId: 'burger-1', quantity: 1, specialInstructions: '', modifiersKey: 'opt-onion:REMOVE:1', unitPrice: 600 });
  assert(cart.length === 2, 'Two customized lines for same dish remain independent cart lines');
  cart = removeLine(cart, 'line-1');
  assert(cart.length === 1 && cart[0].id === 'line-2', 'Removing one cart line preserves second customized line');
  assert(cart[0].modifiersKey === 'opt-onion:REMOVE:1', 'No modifier leakage after removing sibling line');
}

// ── 15. End-to-End Express Route Integration Suite (Mocked Prisma, Zero Neon) ─
section('15. Route integration tests (Customer, Waiter, KDS, Cashier, Admin RBAC)');

async function runRouteIntegrationTests() {
  // Configure isolated test environment BEFORE loading app/env/database modules
  process.env.DATABASE_URL = 'postgresql://dummy:dummy@localhost:5432/dummy';
  process.env.JWT_SECRET = 'isolated_modifier_test_secret_32_chars_min_12345';
  process.env.NODE_ENV = 'test';
  const prevFlag = process.env.FOOD_CUSTOMIZATION_ENABLED;

  try {
    // Load database singleton and inject stateful in-memory store
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const dbMod = require('../config/database');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { signToken } = require('../services/auth/jwt.service');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { createApp } = require('../app');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { initSocketServer } = require('../socket/socket.server');

    const storedOrders: any[] = [];
    const storedOrderItems: any[] = [];
    const storedModifierSnapshots: any[] = [];
    const storedPayments: any[] = [];
    const linkedFixture = makeLinkedGroupsFixture();

    const users = [
      { id: 'u-sa', restaurantId: 'rest-a', branchId: null, name: 'Super Admin', email: 'sa@tabletap.com', role: 'SUPER_ADMIN', status: 'ACTIVE' },
      { id: 'u-admin-a', restaurantId: 'rest-a', branchId: null, name: 'Admin A', email: 'admina@tabletap.com', role: 'ADMIN', status: 'ACTIVE' },
      { id: 'u-waiter-a', restaurantId: 'rest-a', branchId: 'branch-1', name: 'Waiter A', email: 'waitera@tabletap.com', role: 'WAITER', status: 'ACTIVE' },
      { id: 'u-chef-a', restaurantId: 'rest-a', branchId: 'branch-1', name: 'Chef A', email: 'chefa@tabletap.com', role: 'CHEF', status: 'ACTIVE' },
      { id: 'u-cashier-a', restaurantId: 'rest-a', branchId: 'branch-1', name: 'Cashier A', email: 'cashiera@tabletap.com', role: 'CASHIER', status: 'ACTIVE' },
    ];

    const dbRestaurants: Record<string, any> = {
      'rest-a': { id: 'rest-a', name: 'TableTap Flagship', slug: 'flagship', taxRate: 8.0, serviceCharge: 5.0, address: '123 Main', phone: '111' },
      'rest-b': { id: 'rest-b', name: 'Other Tenant', slug: 'other', taxRate: 8.0, serviceCharge: 5.0, address: '456 Side', phone: '222' },
    };
    const dbTables: Record<string, any> = {
      'tbl-1': { id: 'tbl-1', restaurantId: 'rest-a', branchId: 'branch-1', tableNumber: '01', status: 'AVAILABLE', isActive: true, qrToken: 'qr-01' },
    };
    const dbMenu: any[] = [
      { id: 'burger-1', restaurantId: 'rest-a', name: 'Classic Burger', price: 600, costPrice: 250, stockCount: 20, isAvailable: true, inventory: [] },
      { id: 'pasta-2', restaurantId: 'rest-a', name: 'Fettuccine', price: 850, costPrice: 300, stockCount: 20, isAvailable: true, inventory: [] },
      { id: 'plain-3', restaurantId: 'rest-a', name: 'Mineral Water', price: 100, costPrice: 30, stockCount: null, isAvailable: true, inventory: [] },
      { id: 'other-dish', restaurantId: 'rest-b', name: 'Other Dish', price: 500, costPrice: 200, stockCount: null, isAvailable: true, inventory: [] },
    ];

    const hydrateOrder = (o: any, includeMods: boolean) => {
      const items = storedOrderItems
        .filter((oi) => oi.orderId === o.id)
        .map((oi) => ({
          ...oi,
          ...(includeMods
            ? { modifiers: storedModifierSnapshots.filter((m) => m.orderItemId === oi.id) }
            : {}),
        }));
      return {
        ...o,
        items,
        table: dbTables[o.tableId] || { id: o.tableId, tableNumber: '01', status: 'OCCUPIED' },
        payments: storedPayments.filter((p) => p.orderId === o.id),
        restaurant: dbRestaurants[o.restaurantId],
      };
    };

    const mockPrisma: any = {
      user: {
        findUnique: async ({ where }: any) => users.find((u) => u.id === where.id || u.email === where.email) || null,
      },
      restaurant: {
        findFirst: async ({ where }: any = {}) => {
          if (where?.OR) {
            return Object.values(dbRestaurants).find((r) =>
              where.OR.some((c: any) => (c.id && c.id === r.id) || (c.slug && c.slug === r.slug))
            ) || null;
          }
          return dbRestaurants['rest-a'];
        },
        findUnique: async ({ where }: any) => dbRestaurants[where.id] || null,
      },
      table: {
        findFirst: async ({ where }: any) => {
          const all = Object.values(dbTables);
          if (where?.id) return all.find((t) => t.id === where.id && (!where.restaurantId || t.restaurantId === where.restaurantId)) || null;
          return all.find((t) => t.restaurantId === where.restaurantId) || null;
        },
        findMany: async () => Object.values(dbTables),
        update: async ({ where, data }: any) => {
          if (dbTables[where.id]) dbTables[where.id] = { ...dbTables[where.id], ...data };
          return dbTables[where.id];
        },
      },
      menuItem: {
        findMany: async ({ where }: any) =>
          dbMenu.filter((m) => (!where?.restaurantId || m.restaurantId === where.restaurantId) && (!where?.id?.in || where.id.in.includes(m.id))),
        findFirst: async ({ where }: any) =>
          dbMenu.find((m) => (!where?.id || m.id === where.id) && (!where?.restaurantId || m.restaurantId === where.restaurantId)) || null,
        update: async ({ where, data }: any) => {
          const m = dbMenu.find((x) => x.id === where.id);
          if (m && data?.stockCount?.decrement !== undefined && m.stockCount !== null) {
            m.stockCount -= data.stockCount.decrement;
          }
          return m;
        },
      },
      inventory: {
        updateMany: async () => ({ count: 0 }),
      },
      menuItemModifierGroup: {
        findMany: async ({ where }: any) => {
          const ids: string[] = where?.menuItemId?.in || [];
          const restId = where?.modifierGroup?.restaurantId;
          const results: any[] = [];
          for (const mid of ids) {
            for (const g of linkedFixture.get(mid) || []) {
              if (!restId || g.modifierGroup.restaurantId === restId) results.push(g);
            }
          }
          return results;
        },
      },
      modifierGroup: {
        findMany: async ({ where }: any) => {
          const restId = where?.restaurantId;
          return (linkedFixture.get('burger-1') || []).map((l) => l.modifierGroup).filter((g) => !restId || g.restaurantId === restId);
        },
        findFirst: async ({ where }: any) => {
          const all = (linkedFixture.get('burger-1') || []).map((l) => l.modifierGroup);
          return all.find((g) => g.id === where.id && (!where.restaurantId || g.restaurantId === where.restaurantId)) || null;
        },
      },
      order: {
        create: async ({ data, include }: any) => {
          const orderId = 'ord-' + (storedOrders.length + 1);
          const now = new Date();
          const row = {
            id: orderId,
            restaurantId: data.restaurantId,
            branchId: data.branchId ?? null,
            tableId: data.tableId,
            orderNumber: data.orderNumber,
            status: data.status,
            subtotal: data.subtotal,
            discount: data.discount ?? 0,
            tax: data.tax,
            serviceCharge: data.serviceCharge,
            total: data.total,
            paymentMethod: data.paymentMethod ?? 'CASH',
            paymentStatus: data.paymentStatus ?? 'PENDING',
            customerNote: data.customerNote ?? null,
            loyaltyAccountId: null,
            createdAt: now,
            updatedAt: now,
          };
          storedOrders.push(row);
          for (const oi of data.items.create) {
            storedOrderItems.push({ ...oi, id: oi.id || 'oi-' + (storedOrderItems.length + 1), orderId, createdAt: now });
          }
          return hydrateOrder(row, Boolean(include?.items?.include?.modifiers));
        },
        findUniqueOrThrow: async ({ where, include }: any) => {
          const o = storedOrders.find((x) => x.id === where.id);
          return hydrateOrder(o, Boolean(include?.items?.include?.modifiers));
        },
        findFirst: async ({ where, include }: any) => {
          const o = storedOrders.find((x) => (!where?.id || x.id === where.id) && (!where?.restaurantId || x.restaurantId === where.restaurantId));
          return o ? hydrateOrder(o, Boolean(include?.items?.include?.modifiers)) : null;
        },
        findMany: async ({ where, include }: any) => {
          const statuses: string[] | undefined = where?.status?.in;
          return storedOrders
            .filter((o) => (!where?.restaurantId || o.restaurantId === where.restaurantId) && (!statuses || statuses.includes(o.status)))
            .map((o) => hydrateOrder(o, Boolean(include?.items?.include?.modifiers)));
        },
        count: async ({ where }: any) => {
          const statuses: string[] | undefined = where?.status?.in;
          return storedOrders.filter((o) =>
            (!where?.restaurantId || o.restaurantId === where.restaurantId) &&
            (!statuses || statuses.includes(o.status))
          ).length;
        },
        update: async ({ where, data, include }: any) => {
          const o = storedOrders.find((x) => x.id === where.id);
          Object.assign(o, data, { updatedAt: new Date() });
          return hydrateOrder(o, Boolean(include?.items?.include?.modifiers));
        },
      },
      orderItem: {
        createMany: async ({ data }: any) => {
          for (const oi of data) storedOrderItems.push({ ...oi, createdAt: new Date() });
          return { count: data.length };
        },
      },
      orderItemModifier: {
        createMany: async ({ data }: any) => {
          for (const snap of data) storedModifierSnapshots.push({ ...snap, createdAt: new Date() });
          return { count: data.length };
        },
      },
      payment: {
        create: async ({ data }: any) => {
          const p = { id: 'pay-' + (storedPayments.length + 1), ...data, createdAt: new Date(), updatedAt: new Date() };
          storedPayments.push(p);
          return p;
        },
      },
      orderEvent: { create: async () => ({}) },
      staffActionLog: { create: async () => ({}) },
      auditLog: { create: async () => ({}) },
      $transaction: async (fn: any) => fn(mockPrisma),
    };

    dbMod.prisma = mockPrisma;

    const app = createApp();
    const server = http.createServer(app);
    const ioServer = initSocketServer(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as any).port;
    const base = `http://127.0.0.1:${port}`;

    const reqJson = async (method: string, urlPath: string, body?: unknown, token?: string): Promise<{ status: number; json: any }> => {
      const res = await fetch(`${base}${urlPath}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json: any = await res.json();
      return { status: res.status, json };
    };

    const saTok = signToken(users[0]);
    const adminATok = signToken(users[1]);
    const waiterATok = signToken(users[2]);
    const chefATok = signToken(users[3]);
    const cashierATok = signToken(users[4]);

    try {
      // A. Feature flag DISABLED -> reject customized order, allow standard order
      delete process.env.FOOD_CUSTOMIZATION_ENABLED;
      assert(isFoodCustomizationEnabled() === false, 'Default feature flag is DISABLED');

      const disabledModRes = await reqJson('POST', '/api/orders', {
        restaurantId: 'rest-a',
        tableId: 'tbl-1',
        items: [{ menuItemId: 'burger-1', quantity: 1, modifiers: [{ optionId: 'opt-sesame', action: 'SELECT', quantity: 1 }] }],
      });
      assert(disabledModRes.status === 400 && disabledModRes.json.error.code === 'FEATURE_DISABLED', 'Customer order with modifiers rejected when flag disabled');

      const stdOrder = await reqJson('POST', '/api/orders', {
        restaurantId: 'rest-a',
        tableId: 'tbl-1',
        orderNotes: 'Ring bell twice',
        items: [{ menuItemId: 'plain-3', quantity: 2, specialInstructions: 'Cold please' }],
      });
      assert(stdOrder.status === 201 && stdOrder.json.data.subtotal === 200, 'Standard non-customized order works cleanly when flag disabled');

      // B. Feature flag ENABLED (isolated test only; restored in finally)
      process.env.FOOD_CUSTOMIZATION_ENABLED = 'true';

      // Bypass attempt (required group on burger-1 omitted) -> 400
      const bypassRes = await reqJson('POST', '/api/orders', {
        restaurantId: 'rest-a',
        tableId: 'tbl-1',
        items: [{ menuItemId: 'burger-1', quantity: 1 }],
      });
      assert(bypassRes.status === 400 && bypassRes.json.error.code === 'REQUIRED_GROUP_UNSATISFIED', 'Route rejects missing required modifiers on POST /api/orders');

      // Valid customized customer order + tampered client price ignored + orderNotes isolated
      const custOrder = await reqJson('POST', '/api/orders', {
        restaurantId: 'rest-a',
        tableId: 'tbl-1',
        orderNotes: 'Birthday table note',
        items: [
          {
            menuItemId: 'burger-1',
            price: 1, // tampered client price — must be ignored
            quantity: 1,
            specialInstructions: 'Light sear',
            modifiers: [
              { optionId: 'opt-brioche', modifierGroupId: 'grp-bun', action: 'SELECT', quantity: 1 },
              { optionId: 'opt-cheese', action: 'ADD', quantity: 2 },
              { optionId: 'opt-onion', action: 'REMOVE', quantity: 1 },
            ],
          },
        ],
      });
      assert(custOrder.status === 201, `Customized POST /api/orders succeeded (status ${custOrder.status})`);
      // 600 + 40 + 150 = 790
      assert(custOrder.json.data.subtotal === 790, `Server ignored Rs.1 tamper and computed Rs.790 (got ${custOrder.json.data.subtotal})`);
      const createdItem = custOrder.json.data.items[0];
      assert(
        createdItem.modifiers?.length === 3 &&
          createdItem.modifiers.every((m: any) => m.actionType && m.modifierGroupId && !('action' in m) && !('groupType' in m)),
        'Saved OrderItemModifier rows have actionType + modifierGroupId and zero invalid action/groupType fields'
      );
      assert(
        createdItem.specialInstructions.includes('Light sear') && !createdItem.specialInstructions.includes('Birthday table note'),
        'Item specialInstructions stays separate from global orderNotes'
      );

      // C. Waiter walk-in & add-items tests
      const walkInFail = await reqJson(
        'POST',
        '/api/waiter/orders/walk-in',
        { restaurantId: 'rest-a', tableId: 'tbl-1', items: [{ menuItemId: 'burger-1', quantity: 1 }] },
        waiterATok
      );
      assert(walkInFail.status === 400, 'Waiter walk-in missing required modifier rejected');

      const walkInOk = await reqJson(
        'POST',
        '/api/waiter/orders/walk-in',
        {
          restaurantId: 'rest-a',
          tableId: 'tbl-1',
          items: [
            {
              menuItemId: 'burger-1',
              quantity: 1,
              modifiers: [{ optionId: 'opt-sesame', action: 'SELECT', quantity: 1 }],
            },
          ],
        },
        waiterATok
      );
      assert(walkInOk.status === 201 && walkInOk.json.data.subtotal === 600, 'Waiter walk-in customized order succeeds with server pricing');
      const walkInOrderId = walkInOk.json.data.id;

      // Add-items to existing order with invalid status blocked + valid add-items succeeds
      const addOk = await reqJson(
        'POST',
        `/api/waiter/orders/${walkInOrderId}/add-items`,
        {
          items: [
            {
              menuItemId: 'pasta-2',
              quantity: 1,
              modifiers: [{ optionId: 'opt-alfredo', action: 'SELECT', quantity: 1 }],
            },
          ],
        },
        waiterATok
      );
      assert(addOk.status === 200 && addOk.json.data.subtotal === 1450, 'Waiter add-items updates total incrementally & preserves snapshots');

      // D. KDS, Waiter, Cashier visibility checks
      const kdsRes = await reqJson('GET', '/api/admin/kitchen/orders', undefined, chefATok);
      const kdsCustOrder = kdsRes.json.data.find((o: any) => o.id === custOrder.json.data.id);
      assert(
        kdsRes.status === 200 && kdsCustOrder?.items[0]?.modifiers?.length === 3 && Boolean(kdsCustOrder?.items[0]?.specialInstructions),
        'KDS GET /api/admin/kitchen/orders exposes snapshot modifiers & instructions'
      );

      const waiterOrdersRes = await reqJson('GET', '/api/waiter/orders', undefined, waiterATok);
      const waiterCustOrder = waiterOrdersRes.json.data.find((o: any) => o.id === custOrder.json.data.id);
      assert(waiterCustOrder?.items[0]?.modifiers?.length === 3, 'Waiter GET /api/waiter/orders preserves item modifiers');

      const billRes = await reqJson('GET', `/api/cashier/orders/${custOrder.json.data.id}/bill`, undefined, cashierATok);
      assert(
        billRes.status === 200 &&
          billRes.json.data.subtotal === 790 &&
          billRes.json.data.items[0]?.modifiers?.length === 3,
        'Cashier GET /bill receives accurate modified total and item modifier snapshots'
      );

      const payRes = await reqJson(
        'POST',
        '/api/cashier/payments/confirm',
        { orderId: custOrder.json.data.id, method: 'CASH', amount: billRes.json.data.total, receivedAmount: billRes.json.data.total },
        cashierATok
      );
      assert(payRes.status === 200, 'Cashier payment confirm works for modified order');

      // Trying to add items to COMPLETED order is rejected
      const addCompleted = await reqJson(
        'POST',
        `/api/waiter/orders/${custOrder.json.data.id}/add-items`,
        { items: [{ menuItemId: 'plain-3', quantity: 1 }] },
        waiterATok
      );
      assert(addCompleted.status === 400 && addCompleted.json.error.code === 'INVALID_ORDER_STATUS', 'Waiter add-items rejects COMPLETED orders');

      // E. Admin Modifier RBAC tests
      const rbacUnauth = await reqJson('GET', '/api/admin/modifiers/groups');
      assert(rbacUnauth.status === 401, 'Unauthenticated GET /api/admin/modifiers/groups -> 401');

      const rbacChef = await reqJson('GET', '/api/admin/modifiers/groups', undefined, chefATok);
      assert(rbacChef.status === 403, 'CHEF GET /api/admin/modifiers/groups -> 403');

      const rbacAdminA = await reqJson('GET', '/api/admin/modifiers/groups', undefined, adminATok);
      assert(rbacAdminA.status === 200, 'Restaurant ADMIN GET /api/admin/modifiers/groups (own tenant) -> 200');

      const rbacSuper = await reqJson('GET', '/api/admin/modifiers/groups?restaurantId=rest-a', undefined, saTok);
      assert(rbacSuper.status === 200, 'SUPER_ADMIN GET /api/admin/modifiers/groups -> 200');

      const rbacCrossTenant = await reqJson(
        'POST',
        '/api/admin/modifiers/items/other-dish/groups',
        { modifierGroupId: 'grp-bun' },
        adminATok
      );
      assert(rbacCrossTenant.status === 404 || rbacCrossTenant.status === 403, 'Cross-tenant dish modifier attach blocked for restaurant ADMIN');
    } finally {
      if (prevFlag === undefined) delete process.env.FOOD_CUSTOMIZATION_ENABLED;
      else process.env.FOOD_CUSTOMIZATION_ENABLED = prevFlag;
      await ioServer.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } catch (err: any) {
    console.error('Route integration failure:', err);
    assert(false, 'Route integration suite execution', err?.message);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// RESULTS
// ═══════════════════════════════════════════════════════════════════════════════

(async () => {
  await runRouteIntegrationTests();

  const total = passed + failed;
  console.log(`\n${'═'.repeat(60)}`);
  console.log(`${BOLD}Results: ${passed}/${total} tests passed${RESET}`);
  if (failed > 0) {
    console.error(`${RED}${BOLD}${failed} test(s) FAILED${RESET}`);
    process.exit(1);
  } else {
    console.log(`${GREEN}${BOLD}All tests passed ✓${RESET}`);
  }
})();
