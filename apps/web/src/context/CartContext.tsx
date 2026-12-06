"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { MenuItem as SharedMenuItem, SelectedModifier } from "@qr-menu/shared";

export interface MenuItem {
  id: string;
  restaurantId?: string;
  categoryId?: string;
  name: string;
  category?: string;
  price: number;
  description: string;
  image?: string;
  imageUrl?: string;
  rating?: number;
  badge?: string;
  isSpicy?: boolean;
  isChefSpecial?: boolean;
  isAvailable?: boolean;
  prepTime?: string;
  prepTimeMin?: number;
  prepTimeMax?: number;
  hasAr?: boolean;
  modelUrl?: string | null;
  modifierGroups?: any[];
  hasRequiredModifiers?: boolean;
}

export interface CartItem {
  id: string; // Unique UUID per cart line (cartItemId)
  menuItem: MenuItem;
  quantity: number;
  specialInstructions?: string;
  selectedModifiers: SelectedModifier[];
  basePrice: number;
  modifiersPrice: number;
  unitPrice: number;
  itemTotal: number;
}

interface CartContextType {
  cart: CartItem[];
  tableNumber: string | null;
  addToCart: (
    item: MenuItem,
    quantity?: number,
    specialInstructions?: string,
    selectedModifiers?: SelectedModifier[]
  ) => void;
  removeFromCart: (cartItemId: string) => void;
  updateQuantity: (cartItemId: string, delta: number) => void;
  updateSpecialInstructions: (cartItemId: string, instructions: string) => void;
  updateCartItem: (
    cartItemId: string,
    updates: {
      quantity?: number;
      specialInstructions?: string;
      selectedModifiers?: SelectedModifier[];
    }
  ) => void;
  clearCart: () => void;
  subtotal: number;
  tax: number;
  serviceCharge: number;
  grandTotal: number;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  openDrawer: () => void;
  closeDrawer: () => void;
  favorites: string[];
  toggleFavorite: (itemId: string) => void;

  // Aliases for backward compatibility
  items: CartItem[];
  addItem: (
    item: MenuItem,
    quantity?: number,
    specialInstructions?: string,
    selectedModifiers?: SelectedModifier[]
  ) => void;
  removeItem: (cartItemId: string) => void;
  isDrawerOpen: boolean;
  total: number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const CART_STORAGE_KEY = "silver_sapoon_cart";
const FAVORITES_STORAGE_KEY = "silver_sapoon_favorites";

function generateUUID(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `cart-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

function getModifierFingerprint(modifiers: SelectedModifier[] = []): string {
  const sorted = [...modifiers].sort((a, b) => a.optionId.localeCompare(b.optionId));
  return sorted.map((m) => `${m.optionId}:${m.action}:${m.quantity}`).join("|");
}

function calculateModifiersPrice(modifiers: SelectedModifier[] = []): number {
  return modifiers.reduce((acc, m) => {
    // Only ADD and SELECT actions can carry price
    if (m.action !== "REMOVE" && m.priceAdjustment) {
      return acc + Number(m.priceAdjustment) * (m.quantity || 1);
    }
    return acc;
  }, 0);
}

function normalizeStoredCartItem(raw: any): CartItem {
  const basePrice = Number(raw.menuItem?.price) || Number(raw.basePrice) || 0;
  const selectedModifiers: SelectedModifier[] = Array.isArray(raw.selectedModifiers)
    ? raw.selectedModifiers
    : [];
  const modifiersPrice =
    typeof raw.modifiersPrice === "number"
      ? raw.modifiersPrice
      : calculateModifiersPrice(selectedModifiers);
  const unitPrice =
    typeof raw.unitPrice === "number"
      ? raw.unitPrice
      : Math.round((basePrice + modifiersPrice) * 100) / 100;
  const quantity = Math.max(1, Number(raw.quantity) || 1);
  const itemTotal =
    typeof raw.itemTotal === "number"
      ? raw.itemTotal
      : Math.round(unitPrice * quantity * 100) / 100;

  return {
    id: raw.id || generateUUID(),
    menuItem: {
      ...raw.menuItem,
      image:
        raw.menuItem?.image ||
        raw.menuItem?.imageUrl ||
        "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=800&auto=format&fit=crop&q=85",
      category: raw.menuItem?.category || "Main",
      rating: raw.menuItem?.rating ?? 4.8,
      price: basePrice,
    },
    quantity,
    specialInstructions: raw.specialInstructions || "",
    selectedModifiers,
    basePrice,
    modifiersPrice,
    unitPrice,
    itemTotal,
  };
}

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [tableNumber, setTableNumber] = useState<string | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);

  // Load cart from localStorage on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const storedCart = localStorage.getItem(CART_STORAGE_KEY);
        if (storedCart) {
          const parsed = JSON.parse(storedCart);
          if (Array.isArray(parsed)) {
            setCart(parsed.map(normalizeStoredCartItem));
          }
        }

        const storedFavorites = localStorage.getItem(FAVORITES_STORAGE_KEY);
        if (storedFavorites) {
          setFavorites(JSON.parse(storedFavorites));
        }

        const storedTable = localStorage.getItem("qr_tableNumber");
        if (storedTable) {
          setTableNumber(storedTable);
        }
      } catch (err) {
        console.error("Failed to load cart from storage:", err);
      } finally {
        setIsLoaded(true);
      }
    }
  }, []);

  // Save cart to localStorage on changes
  useEffect(() => {
    if (isLoaded && typeof window !== "undefined") {
      try {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
      } catch (err) {
        console.error("Failed to save cart to storage:", err);
      }
    }
  }, [cart, isLoaded]);

  // Save favorites to localStorage on changes
  useEffect(() => {
    if (isLoaded && typeof window !== "undefined") {
      try {
        localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
      } catch (err) {
        console.error("Failed to save favorites to storage:", err);
      }
    }
  }, [favorites, isLoaded]);

  const addToCart = useCallback(
    (
      item: MenuItem,
      quantity = 1,
      specialInstructions = "",
      selectedModifiers: SelectedModifier[] = []
    ) => {
      const normalizedItem: MenuItem = {
        ...item,
        image:
          item.image ||
          item.imageUrl ||
          "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=800&auto=format&fit=crop&q=85",
        category: item.category || "Main",
        rating: item.rating ?? 4.8,
        price: Number(item.price) || 0,
      };

      const basePrice = Number(normalizedItem.price) || 0;
      const modifiersPrice = calculateModifiersPrice(selectedModifiers);
      const unitPrice = Math.round((basePrice + modifiersPrice) * 100) / 100;
      const incomingFingerprint = getModifierFingerprint(selectedModifiers);

      setCart((prev) => {
        // If an item with the same menuItem.id and identical modifier configuration exists, increment quantity
        const existingIndex = prev.findIndex(
          (line) =>
            line.menuItem.id === item.id &&
            getModifierFingerprint(line.selectedModifiers) === incomingFingerprint &&
            (line.specialInstructions || "") === (specialInstructions || "")
        );

        if (existingIndex > -1) {
          const updated = [...prev];
          const existing = updated[existingIndex];
          const newQty = existing.quantity + quantity;
          updated[existingIndex] = {
            ...existing,
            quantity: newQty,
            itemTotal: Math.round(existing.unitPrice * newQty * 100) / 100,
          };
          return updated;
        }

        // Otherwise create a new independent cart line with unique UUID
        const newCartItem: CartItem = {
          id: generateUUID(),
          menuItem: normalizedItem,
          quantity,
          specialInstructions: specialInstructions || "",
          selectedModifiers,
          basePrice,
          modifiersPrice,
          unitPrice,
          itemTotal: Math.round(unitPrice * quantity * 100) / 100,
        };

        return [...prev, newCartItem];
      });
    },
    []
  );

  const removeFromCart = useCallback((cartItemId: string) => {
    setCart((prev) => {
      const hasLineId = prev.some((i) => i.id === cartItemId);
      return prev.filter((i) => (hasLineId ? i.id !== cartItemId : i.menuItem.id !== cartItemId));
    });
  }, []);

  const updateQuantity = useCallback((cartItemId: string, delta: number) => {
    setCart((prev) => {
      const hasLineId = prev.some((i) => i.id === cartItemId);
      return prev
        .map((i) => {
          const isMatch = hasLineId ? i.id === cartItemId : i.menuItem.id === cartItemId;
          if (isMatch) {
            const newQ = i.quantity + delta;
            if (newQ <= 0) return null;
            return {
              ...i,
              quantity: newQ,
              itemTotal: Math.round(i.unitPrice * newQ * 100) / 100,
            };
          }
          return i;
        })
        .filter(Boolean) as CartItem[];
    });
  }, []);

  const updateSpecialInstructions = useCallback(
    (cartItemId: string, instructions: string) => {
      setCart((prev) => {
        const hasLineId = prev.some((i) => i.id === cartItemId);
        return prev.map((i) =>
          (hasLineId ? i.id === cartItemId : i.menuItem.id === cartItemId)
            ? { ...i, specialInstructions: instructions }
            : i
        );
      });
    },
    []
  );

  const updateCartItem = useCallback(
    (
      cartItemId: string,
      updates: {
        quantity?: number;
        specialInstructions?: string;
        selectedModifiers?: SelectedModifier[];
      }
    ) => {
      setCart((prev) =>
        prev.map((i) => {
          if (i.id === cartItemId) {
            const newQty = updates.quantity !== undefined ? updates.quantity : i.quantity;
            const newModifiers =
              updates.selectedModifiers !== undefined
                ? updates.selectedModifiers
                : i.selectedModifiers;
            const newInstructions =
              updates.specialInstructions !== undefined
                ? updates.specialInstructions
                : i.specialInstructions;

            const basePrice = i.basePrice;
            const modifiersPrice = calculateModifiersPrice(newModifiers);
            const unitPrice = Math.round((basePrice + modifiersPrice) * 100) / 100;
            const itemTotal = Math.round(unitPrice * newQty * 100) / 100;

            return {
              ...i,
              quantity: newQty,
              specialInstructions: newInstructions,
              selectedModifiers: newModifiers,
              modifiersPrice,
              unitPrice,
              itemTotal,
            };
          }
          return i;
        })
      );
    },
    []
  );

  const clearCart = useCallback(() => {
    setCart([]);
    if (typeof window !== "undefined") {
      localStorage.removeItem(CART_STORAGE_KEY);
    }
  }, []);

  const toggleFavorite = useCallback((itemId: string) => {
    setFavorites((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  }, []);

  const subtotal = cart.reduce((acc, item) => acc + (item.itemTotal || 0), 0);
  const tax = Math.round(subtotal * 0.08 * 100) / 100; // 8% tax aligned with backend
  const serviceCharge = subtotal > 0 ? 5.0 : 0; // flat 5.00 aligned with backend
  const grandTotal = Math.round((subtotal + tax + serviceCharge) * 100) / 100;

  return (
    <CartContext.Provider
      value={{
        cart,
        tableNumber,
        addToCart,
        removeFromCart,
        updateQuantity,
        updateSpecialInstructions,
        updateCartItem,
        clearCart,
        subtotal,
        tax,
        serviceCharge,
        grandTotal,
        isCartOpen,
        setIsCartOpen,
        openDrawer: () => setIsCartOpen(true),
        closeDrawer: () => setIsCartOpen(false),
        favorites,
        toggleFavorite,
        items: cart,
        addItem: addToCart,
        removeItem: removeFromCart,
        isDrawerOpen: isCartOpen,
        total: grandTotal,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used within a CartProvider");
  return context;
};

export const useCartContext = useCart;
