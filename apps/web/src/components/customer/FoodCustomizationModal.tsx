"use client";

import React, { useState, useEffect, useMemo } from "react";
import Image from "next/image";
import { X, Plus, Minus, Check, AlertCircle, Sparkles } from "lucide-react";
import { MenuItem, CartItem } from "../../context/CartContext";
import {
  SelectedModifier,
  ModifierGroup,
  ModifierOption,
} from "@qr-menu/shared";

interface FoodCustomizationModalProps {
  isOpen: boolean;
  item: MenuItem | null;
  initialCartItemId?: string;
  initialModifiers?: SelectedModifier[];
  initialQuantity?: number;
  initialInstructions?: string;
  onClose: () => void;
  onConfirm: (data: {
    cartItemId?: string;
    selectedModifiers: SelectedModifier[];
    quantity: number;
    specialInstructions: string;
  }) => void;
}

export default function FoodCustomizationModal({
  isOpen,
  item,
  initialCartItemId,
  initialModifiers = [],
  initialQuantity = 1,
  initialInstructions = "",
  onClose,
  onConfirm,
}: FoodCustomizationModalProps) {
  const [quantity, setQuantity] = useState<number>(initialQuantity);
  const [specialInstructions, setSpecialInstructions] = useState<string>(initialInstructions);

  // Map of optionId -> SelectedModifier
  const [selectedModsMap, setSelectedModsMap] = useState<Map<string, SelectedModifier>>(new Map());

  // Initialize state when item or initial modifiers change
  useEffect(() => {
    if (!isOpen || !item) return;

    setQuantity(initialQuantity > 0 ? initialQuantity : 1);
    setSpecialInstructions(initialInstructions || "");

    const newMap = new Map<string, SelectedModifier>();

    if (initialModifiers && initialModifiers.length > 0) {
      initialModifiers.forEach((mod) => {
        newMap.set(mod.optionId, { ...mod });
      });
    } else {
      // Default initialization based on group rules
      const groups = item.modifierGroups || [];
      groups.forEach((group: any) => {
        const options: any[] = group.options || [];

        // For INGREDIENT group: included items are default present. We do NOT add a REMOVE action by default.
        // For required CHOICE or VARIANT with SINGLE selection: if none selected and minSelect >= 1, preselect first option or default
        const isSingle = group.selectionType === "SINGLE";
        const isRequired = group.isRequired || (group.minSelect && group.minSelect > 0);

        if (isRequired && isSingle && options.length > 0) {
          const defaultOpt = options.find((o) => o.isDefault) || options[0];
          if (defaultOpt) {
            newMap.set(defaultOpt.id, {
              modifierGroupId: group.id,
              optionId: defaultOpt.id,
              action: "SELECT",
              quantity: 1,
              optionName: defaultOpt.name,
              groupName: group.name,
              groupType: group.groupType,
              priceAdjustment: Number(defaultOpt.priceAdjustment) || 0,
            });
          }
        }
      });
    }

    setSelectedModsMap(newMap);
  }, [isOpen, item, initialModifiers, initialQuantity, initialInstructions]);

  if (!isOpen || !item) return null;

  const modifierGroups = item.modifierGroups || [];

  // Handle ingredient toggle (included vs removed)
  const handleToggleIngredient = (option: any, group: any) => {
    setSelectedModsMap((prev) => {
      const next = new Map(prev);
      const isCurrentlyRemoved = next.get(option.id)?.action === "REMOVE";

      if (isCurrentlyRemoved) {
        // Customer restores the included ingredient -> delete the REMOVE record
        next.delete(option.id);
      } else {
        // Customer wants to remove the included ingredient
        if (option.isRemovable) {
          next.set(option.id, {
            modifierGroupId: group.id,
            optionId: option.id,
            action: "REMOVE",
            quantity: 1,
            optionName: option.name,
            groupName: group.name,
            groupType: group.groupType,
            priceAdjustment: 0,
          });
        }
      }
      return next;
    });
  };

  // Handle single-select choice / variant
  const handleSelectSingle = (option: any, group: any) => {
    setSelectedModsMap((prev) => {
      const next = new Map(prev);
      // Remove any existing selection in this same group
      (group.options || []).forEach((opt: any) => {
        next.delete(opt.id);
      });

      next.set(option.id, {
        modifierGroupId: group.id,
        optionId: option.id,
        action: "SELECT",
        quantity: 1,
        optionName: option.name,
        groupName: group.name,
        groupType: group.groupType,
        priceAdjustment: Number(option.priceAdjustment) || 0,
      });
      return next;
    });
  };

  // Handle multi-select extra / choice
  const handleToggleMulti = (option: any, group: any) => {
    setSelectedModsMap((prev) => {
      const next = new Map(prev);
      if (next.has(option.id)) {
        next.delete(option.id);
      } else {
        // Check maxSelect limit for this group
        const groupOptions = new Set((group.options || []).map((o: any) => o.id));
        const currentGroupSelections = Array.from(next.values()).filter(
          (m) => groupOptions.has(m.optionId) && m.action !== "REMOVE"
        );
        const max = group.maxSelectOverride ?? group.maxSelect;
        if (max > 0 && currentGroupSelections.length >= max) {
          return prev; // Reached max
        }

        const action = group.groupType === "CHOICE" || group.groupType === "VARIANT" ? "SELECT" : "ADD";
        next.set(option.id, {
          modifierGroupId: group.id,
          optionId: option.id,
          action,
          quantity: 1,
          optionName: option.name,
          groupName: group.name,
          groupType: group.groupType,
          priceAdjustment: Number(option.priceAdjustment) || 0,
        });
      }
      return next;
    });
  };

  // Validation: Check if all required groups are satisfied
  const validationErrors: string[] = [];
  modifierGroups.forEach((group: any) => {
    const isRequired = group.isRequiredOverride ?? group.isRequired;
    const min = group.minSelectOverride ?? group.minSelect ?? 0;
    const max = group.maxSelectOverride ?? group.maxSelect ?? 0;

    const groupOptions = new Set((group.options || []).map((o: any) => o.id));
    const currentSelections = Array.from(selectedModsMap.values()).filter(
      (m) => groupOptions.has(m.optionId) && m.action !== "REMOVE"
    );

    const effectiveMin = isRequired ? Math.max(1, min) : min;
    if (effectiveMin > 0 && currentSelections.length < effectiveMin) {
      validationErrors.push(`Please select at least ${effectiveMin} option for "${group.name}".`);
    } else if (max > 0 && currentSelections.length > max) {
      validationErrors.push(`You can select at most ${max} option(s) for "${group.name}".`);
    }
  });

  const isValid = validationErrors.length === 0;

  // Real-time authoritative price calculation
  const basePrice = Number(item.price) || 0;
  const modifiersPrice = Array.from(selectedModsMap.values()).reduce((sum, mod) => {
    if (mod.action !== "REMOVE" && mod.priceAdjustment) {
      return sum + Number(mod.priceAdjustment) * (mod.quantity || 1);
    }
    return sum;
  }, 0);
  const unitPrice = Math.round((basePrice + modifiersPrice) * 100) / 100;
  const totalPrice = Math.round(unitPrice * quantity * 100) / 100;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;

    onConfirm({
      cartItemId: initialCartItemId,
      selectedModifiers: Array.from(selectedModsMap.values()),
      quantity,
      specialInstructions: specialInstructions.trim(),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-lg max-h-[92vh] flex flex-col rounded-2xl bg-[var(--bg-secondary,#18181b)] border border-[var(--border-color,#27272a)] shadow-2xl overflow-hidden text-zinc-100"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color,#27272a)] bg-[var(--bg-primary,#09090b)]/80">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[var(--accent-gold,#f59e0b)]" />
            <h2 id="modal-title" className="text-lg font-bold text-white tracking-wide">
              Customize {item.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6 custom-scrollbar">
          {/* Item summary banner */}
          <div className="flex gap-4 items-center p-3 rounded-xl bg-zinc-900/80 border border-zinc-800">
            {item.image && (
              <div className="relative w-16 h-16 rounded-lg overflow-hidden flex-shrink-0 border border-zinc-700">
                <Image
                  src={item.image}
                  alt={item.name}
                  fill
                  className="object-cover"
                />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <h3 className="font-semibold text-white truncate">{item.name}</h3>
              <p className="text-xs text-zinc-400 line-clamp-1">{item.description}</p>
              <div className="mt-1 text-sm font-bold text-[var(--accent-gold,#f59e0b)]">
                Base: Rs. {basePrice.toFixed(0)}
                {modifiersPrice > 0 && (
                  <span className="text-xs text-zinc-400 ml-2 font-normal">
                    (+Rs. {modifiersPrice.toFixed(0)} extras)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Modifier Groups */}
          {modifierGroups.length === 0 ? (
            <p className="text-sm text-zinc-400 text-center py-4">
              No specific customizations configured for this item. You can add special instructions below.
            </p>
          ) : (
            modifierGroups.map((group: any) => {
              const isSingle = group.selectionType === "SINGLE";
              const isRequired = group.isRequiredOverride ?? group.isRequired;
              const min = group.minSelectOverride ?? group.minSelect ?? 0;
              const max = group.maxSelectOverride ?? group.maxSelect ?? 0;

              return (
                <div
                  key={group.id}
                  className="space-y-3 p-4 rounded-xl bg-zinc-900/50 border border-zinc-800/80"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white tracking-wide">
                          {group.name}
                        </span>
                        {isRequired && (
                          <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            Required
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {group.groupType === "INGREDIENT"
                          ? "Uncheck to remove included ingredients"
                          : isSingle
                          ? "Choose 1 option"
                          : max > 0
                          ? `Select up to ${max} option(s)`
                          : min > 0
                          ? `Select at least ${min} option(s)`
                          : "Optional"}
                      </p>
                    </div>
                  </div>

                  {/* Options list */}
                  <div className="space-y-2 pt-1">
                    {(group.options || []).map((option: any) => {
                      const isIngredientGroup = group.groupType === "INGREDIENT";

                      if (isIngredientGroup) {
                        // Included removable ingredient
                        const isRemoved = selectedModsMap.get(option.id)?.action === "REMOVE";
                        const isIncluded = option.isIncluded;

                        return (
                          <label
                            key={option.id}
                            className={`flex items-center justify-between p-3 rounded-lg border transition-all cursor-pointer ${
                              isRemoved
                                ? "bg-red-950/20 border-red-800/40 opacity-70 text-zinc-400"
                                : "bg-zinc-800/40 border-zinc-750 hover:border-zinc-600 text-white"
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={!isRemoved}
                                onChange={() => handleToggleIngredient(option, group)}
                                disabled={!option.isRemovable}
                                className="w-4 h-4 rounded text-amber-500 focus:ring-amber-500 bg-zinc-900 border-zinc-700"
                              />
                              <span className="text-sm font-medium">
                                {option.name}
                                {!option.isRemovable && (
                                  <span className="text-[10px] text-zinc-500 ml-2">(Mandatory)</span>
                                )}
                              </span>
                            </div>
                            <span className="text-xs text-zinc-400">
                              {isRemoved ? "Removed ❌" : "Included"}
                            </span>
                          </label>
                        );
                      }

                      // CHOICE / VARIANT / EXTRAS
                      const isSelected = selectedModsMap.has(option.id) && selectedModsMap.get(option.id)?.action !== "REMOVE";
                      const priceAdj = Number(option.priceAdjustment) || 0;

                      return (
                        <label
                          key={option.id}
                          className={`flex items-center justify-between p-3 rounded-lg border transition-all cursor-pointer ${
                            isSelected
                              ? "bg-amber-500/10 border-amber-500/40 text-amber-200"
                              : "bg-zinc-800/40 border-zinc-750 hover:border-zinc-600 text-zinc-200"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type={isSingle ? "radio" : "checkbox"}
                              name={isSingle ? `group-${group.id}` : undefined}
                              checked={isSelected}
                              onChange={() => {
                                if (isSingle) {
                                  handleSelectSingle(option, group);
                                } else {
                                  handleToggleMulti(option, group);
                                }
                              }}
                              className="w-4 h-4 text-amber-500 focus:ring-amber-500 bg-zinc-900 border-zinc-700"
                            />
                            <span className="text-sm font-medium">{option.name}</span>
                          </div>
                          <span className="text-xs font-semibold text-zinc-300">
                            {priceAdj > 0 ? `+Rs. ${priceAdj.toFixed(0)}` : "Free"}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}

          {/* Special Instructions */}
          <div className="space-y-2">
            <label
              htmlFor="special-instructions"
              className="text-xs font-semibold uppercase tracking-wider text-zinc-400"
            >
              Special Cooking Instructions (Optional)
            </label>
            <textarea
              id="special-instructions"
              rows={2}
              maxLength={250}
              value={specialInstructions}
              onChange={(e) => setSpecialInstructions(e.target.value)}
              placeholder="E.g., extra crispy, less salt, sauce on the side..."
              className="w-full px-3 py-2 text-sm rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-colors"
            />
          </div>

          {/* Validation Warnings */}
          {validationErrors.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs space-y-1">
              {validationErrors.map((err, i) => (
                <div key={i} className="flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{err}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer with Quantity & Confirmation */}
        <div className="p-4 border-t border-[var(--border-color,#27272a)] bg-[var(--bg-primary,#09090b)] flex items-center justify-between gap-4">
          {/* Quantity Selector */}
          <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-xl px-2 py-1">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              disabled={quantity <= 1}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
              aria-label="Decrease quantity"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-6 text-center font-bold text-sm text-white">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(20, q + 1))}
              disabled={quantity >= 20}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
              aria-label="Increase quantity"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {/* Confirm Button */}
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!isValid}
            className={`flex-1 flex items-center justify-between px-5 py-3 rounded-xl font-bold text-sm transition-all ${
              isValid
                ? "bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-zinc-950 shadow-lg shadow-amber-500/20 active:scale-[0.99]"
                : "bg-zinc-800 text-zinc-500 cursor-not-allowed border border-zinc-700"
            }`}
          >
            <span>{initialCartItemId ? "Update Item" : "Add to Order"}</span>
            <span className="text-xs px-2 py-1 rounded bg-black/20 font-mono">
              Rs. {totalPrice.toFixed(0)}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
