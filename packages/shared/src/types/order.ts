import { MenuItem } from './menu';

// ============================================================
// Modifier Types
// ============================================================

export type ModifierGroupType = 'INGREDIENT' | 'FREE_EXTRA' | 'PAID_EXTRA' | 'CHOICE' | 'VARIANT';
export type ModifierSelectionType = 'SINGLE' | 'MULTI';
export type ModifierActionType = 'ADD' | 'REMOVE' | 'SELECT';

export interface ModifierOption {
  id: string;
  modifierGroupId: string;
  name: string;
  priceAdjustment: number;
  isIncluded: boolean;
  isRemovable: boolean;
  maxQuantity: number;
  sortOrder: number;
  isAvailable: boolean;
}

export interface ModifierGroup {
  id: string;
  restaurantId: string;
  name: string;
  internalName?: string | null;
  description?: string | null;
  groupType: ModifierGroupType;
  selectionType: ModifierSelectionType;
  minSelect: number;
  maxSelect?: number | null;
  isRequired: boolean;
  sortOrder: number;
  isActive: boolean;
  options: ModifierOption[];
  // Per-dish effective overrides (from MenuItemModifierGroup junction)
  minSelectOverride?: number | null;
  maxSelectOverride?: number | null;
  isRequiredOverride?: boolean | null;
}

/** Represents a customer's selection for one modifier option */
export interface SelectedModifier {
  modifierGroupId?: string;
  modifierGroupName?: string;
  groupName?: string;
  groupType?: string;
  optionId: string;
  optionName: string;
  priceAdjustment: number;
  quantity: number;
  action: ModifierActionType;
}

/** Immutable snapshot stored per order item in order_item_modifiers */
export interface OrderItemModifierSnapshot {
  id?: string;
  modifierGroupId?: string | null;
  modifierOptionId?: string | null;
  groupName: string;
  optionName: string;
  priceAdjustment: number;
  quantity: number;
  actionType: ModifierActionType;
}

// ============================================================
// Cart Types (supports per-line customization with unique cartItemId)
// ============================================================

export interface CartItem {
  id: string;        // Unique UUID per cart line (cartItemId)
  menuItem: MenuItem;
  quantity: number;
  specialInstructions?: string;
  selectedModifiers: SelectedModifier[];
  basePrice: number;         // menuItem.price
  modifiersPrice: number;    // sum of selected paid modifier adjustments
  unitPrice: number;         // basePrice + modifiersPrice
  itemTotal: number;         // unitPrice * quantity
}

// ============================================================
// Order Types
// ============================================================

export type OrderStatus =
  | 'PENDING'
  | 'RECEIVED'
  | 'NEW'
  | 'IN_KITCHEN'
  | 'COOKING'
  | 'PREPARING'
  | 'READY'
  | 'SERVED'
  | 'COMPLETED'
  | 'CANCELLED';
export type PaymentMethod = 'CASH' | 'CARD' | 'ONLINE';

export interface OrderItem {
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  specialInstructions?: string;
  modifiers?: OrderItemModifierSnapshot[];
}

export interface Order {
  id: string;
  restaurantId: string;
  tableId: string;
  tableNumber: string;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  tax: number;
  serviceCharge: number;
  total: number;
  paymentMethod?: PaymentMethod;
  paymentStatus: 'PENDING' | 'PAID' | 'FAILED';
  createdAt: string;
  updatedAt: string;
}

export interface CustomerOrderRequestItem {
  menuItemId: string;
  name?: string;
  price?: number;
  quantity: number;
  specialInstructions?: string;
  /** Modifier selections. Server validates and prices independently. */
  modifiers?: Array<{
    optionId: string;
    action: ModifierActionType;
    quantity: number;
  }>;
}

export interface CustomerOrderRequest {
  restaurantId: string;
  tableId: string;
  branchId?: string;
  customerPhone?: string;
  customerName?: string;
  customerNote?: string;
  orderNotes?: string;
  loyaltyAccountId?: string;
  rewardCode?: string;
  promoCode?: string;
  items: CustomerOrderRequestItem[];
  paymentMethod?: PaymentMethod;
}
