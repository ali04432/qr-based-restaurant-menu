"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  X,
  Plus,
  Trash2,
  Edit2,
  SlidersHorizontal,
  Check,
  AlertCircle,
  Layers,
  Sparkles,
  Link as LinkIcon,
  Unlink,
} from "lucide-react";
import { adminService } from "../../services/admin.service";

interface DishModifiersModalProps {
  isOpen: boolean;
  dish: any | null;
  restaurantId: string;
  token: string;
  onClose: () => void;
  onUpdated?: () => void;
}

export default function DishModifiersModal({
  isOpen,
  dish,
  restaurantId,
  token,
  onClose,
  onUpdated,
}: DishModifiersModalProps) {
  const [attachedGroups, setAttachedGroups] = useState<any[]>([]);
  const [allRestaurantGroups, setAllRestaurantGroups] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");
  const [successMsg, setSuccessMsg] = useState<string>("");

  // Sub-forms state
  const [showCreateGroup, setShowCreateGroup] = useState<boolean>(false);
  const [showAttachGroup, setShowAttachGroup] = useState<boolean>(false);
  const [selectedGroupIdToAttach, setSelectedGroupIdToAttach] = useState<string>("");
  const [activeGroupForOptions, setActiveGroupForOptions] = useState<any | null>(null);

  // New Group Form
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupType, setNewGroupType] = useState<string>("INGREDIENT");
  const [newSelectionType, setNewSelectionType] = useState<string>("MULTI");
  const [newIsRequired, setNewIsRequired] = useState(false);
  const [newMinSelect, setNewMinSelect] = useState<number>(0);
  const [newMaxSelect, setNewMaxSelect] = useState<number>(5);

  // New Option Form
  const [newOptName, setNewOptName] = useState("");
  const [newOptPrice, setNewOptPrice] = useState<number>(0);
  const [newOptIncluded, setNewOptIncluded] = useState(true);
  const [newOptRemovable, setNewOptRemovable] = useState(true);

  const fetchAttachedAndAll = useCallback(async () => {
    if (!dish || !token) return;
    setLoading(true);
    setError("");
    try {
      const [attached, all] = await Promise.all([
        adminService.getItemModifierGroups(dish.id, token),
        adminService.getModifierGroups(restaurantId, token),
      ]);
      setAttachedGroups(attached || []);
      setAllRestaurantGroups(all || []);
      if (all && all.length > 0) {
        setSelectedGroupIdToAttach(all[0].id);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load modifier configurations");
    } finally {
      setLoading(false);
    }
  }, [dish, token, restaurantId]);

  useEffect(() => {
    if (isOpen) {
      fetchAttachedAndAll();
    }
  }, [isOpen, fetchAttachedAndAll]);

  if (!isOpen || !dish) return null;

  // Unattached groups available to link
  const attachedGroupIds = new Set(attachedGroups.map((a) => a.modifierGroupId || a.modifierGroup?.id || a.id));
  const unattachedGroups = allRestaurantGroups.filter((g) => !attachedGroupIds.has(g.id));

  // Handle Attach
  const handleAttach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroupIdToAttach || !token) return;
    setError("");
    try {
      await adminService.attachModifierGroupToItem(
        dish.id,
        {
          modifierGroupId: selectedGroupIdToAttach,
          sortOrder: attachedGroups.length,
        },
        token
      );
      setSuccessMsg("Modifier group attached to dish!");
      setShowAttachGroup(false);
      await fetchAttachedAndAll();
      onUpdated?.();
    } catch (err: any) {
      setError(err?.message || "Failed to attach modifier group");
    }
  };

  // Handle Detach
  const handleDetach = async (groupId: string) => {
    if (!confirm("Are you sure you want to remove this modifier group from this dish?")) return;
    setError("");
    try {
      await adminService.detachModifierGroupFromItem(dish.id, groupId, token);
      setSuccessMsg("Modifier group detached!");
      await fetchAttachedAndAll();
      onUpdated?.();
    } catch (err: any) {
      setError(err?.message || "Failed to detach group");
    }
  };

  // Handle Create Group
  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim() || !token) return;
    setError("");
    try {
      const created = await adminService.createModifierGroup(
        {
          restaurantId,
          name: newGroupName.trim(),
          groupType: newGroupType,
          selectionType: newSelectionType,
          isRequired: newIsRequired,
          minSelect: Number(newMinSelect),
          maxSelect: Number(newMaxSelect),
        },
        token
      );

      // Automatically attach to the current dish
      await adminService.attachModifierGroupToItem(
        dish.id,
        {
          modifierGroupId: created.id,
          sortOrder: attachedGroups.length,
        },
        token
      );

      setSuccessMsg(`Created and attached "${created.name}"!`);
      setShowCreateGroup(false);
      setNewGroupName("");
      await fetchAttachedAndAll();
      onUpdated?.();
    } catch (err: any) {
      setError(err?.message || "Failed to create modifier group");
    }
  };

  // Handle Add Option
  const handleAddOption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroupForOptions || !newOptName.trim() || !token) return;
    setError("");
    try {
      await adminService.createModifierOption(
        activeGroupForOptions.id,
        {
          name: newOptName.trim(),
          priceAdjustment:
            activeGroupForOptions.groupType === "INGREDIENT" || activeGroupForOptions.groupType === "FREE_EXTRA"
              ? 0
              : Number(newOptPrice),
          isIncluded: activeGroupForOptions.groupType === "INGREDIENT" ? newOptIncluded : false,
          isRemovable: activeGroupForOptions.groupType === "INGREDIENT" ? newOptRemovable : true,
          maxQuantity: 1,
        },
        token
      );
      setSuccessMsg(`Added option "${newOptName}"!`);
      setNewOptName("");
      setNewOptPrice(0);
      await fetchAttachedAndAll();
      // Refresh active group in modal
      const refreshedAll = await adminService.getModifierGroups(restaurantId, token);
      const updatedActive = refreshedAll.find((g: any) => g.id === activeGroupForOptions.id);
      if (updatedActive) setActiveGroupForOptions(updatedActive);
      onUpdated?.();
    } catch (err: any) {
      setError(err?.message || "Failed to add modifier option");
    }
  };

  // Handle Delete Option
  const handleDeleteOption = async (groupId: string, optionId: string) => {
    if (!confirm("Are you sure you want to delete this option?")) return;
    try {
      await adminService.deleteModifierOption(groupId, optionId, token);
      setSuccessMsg("Option deleted.");
      await fetchAttachedAndAll();
      const refreshedAll = await adminService.getModifierGroups(restaurantId, token);
      const updatedActive = refreshedAll.find((g: any) => g.id === groupId);
      if (updatedActive) setActiveGroupForOptions(updatedActive);
      onUpdated?.();
    } catch (err: any) {
      setError(err?.message || "Failed to delete option");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        className="relative w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl bg-[#151719] border border-[#292B2F] shadow-2xl text-zinc-100 overflow-hidden"
        role="dialog"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#292B2F] bg-[#0D0F12]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-[#E6A52E]/10 border border-[#E6A52E]/30 text-[#E6A52E]">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-wide">
                Modifiers & Ingredients: {dish.name}
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Configure removable ingredients, choices, and paid extras for this item.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#1B1D20] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Alerts */}
        {error && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar text-xs">
          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#1B1D20] border border-[#292B2F]">
            <span className="font-bold text-white uppercase tracking-wider text-[11px]">
              Attached Groups ({attachedGroups.length})
            </span>
            <div className="flex items-center gap-2">
              {unattachedGroups.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowAttachGroup(true);
                    setShowCreateGroup(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25282D] hover:bg-[#2E3238] border border-[#373A40] text-zinc-200 font-semibold transition"
                >
                  <LinkIcon className="w-3.5 h-3.5 text-[#E6A52E]" />
                  Attach Existing Group
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowCreateGroup(true);
                  setShowAttachGroup(false);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E6A52E] hover:bg-[#F3BA49] text-black font-bold transition shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                Create New Group
              </button>
            </div>
          </div>

          {/* Attach Existing Group Sub-form */}
          {showAttachGroup && (
            <form onSubmit={handleAttach} className="p-4 rounded-xl bg-[#1B1D20] border border-[#E6A52E]/30 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#E6A52E]">Link Pre-existing Modifier Group</span>
                <button
                  type="button"
                  onClick={() => setShowAttachGroup(false)}
                  className="text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex gap-3 items-center">
                <select
                  value={selectedGroupIdToAttach}
                  onChange={(e) => setSelectedGroupIdToAttach(e.target.value)}
                  className="flex-1 px-3 py-2 bg-[#0D0F12] border border-[#292B2F] rounded-lg text-white"
                >
                  {unattachedGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.groupType} - {g.options?.length || 0} options)
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#E6A52E] hover:bg-[#F3BA49] text-black font-bold rounded-lg"
                >
                  Link to Dish
                </button>
              </div>
            </form>
          )}

          {/* Create Group Sub-form */}
          {showCreateGroup && (
            <form onSubmit={handleCreateGroup} className="p-4 rounded-xl bg-[#1B1D20] border border-[#E6A52E]/30 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#E6A52E]">Create New Modifier Group for Restaurant</span>
                <button
                  type="button"
                  onClick={() => setShowCreateGroup(false)}
                  className="text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-400 mb-1">Group Name *</label>
                  <input
                    type="text"
                    required
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="e.g., Base Ingredients, Spice Level, Add-ons"
                    className="w-full px-3 py-2 bg-[#0D0F12] border border-[#292B2F] rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Group Type *</label>
                  <select
                    value={newGroupType}
                    onChange={(e) => setNewGroupType(e.target.value)}
                    className="w-full px-3 py-2 bg-[#0D0F12] border border-[#292B2F] rounded-lg text-white"
                  >
                    <option value="INGREDIENT">INGREDIENT (Included removable items)</option>
                    <option value="FREE_EXTRA">FREE_EXTRA (Optional free add-ons)</option>
                    <option value="PAID_EXTRA">PAID_EXTRA (Paid add-ons & upgrades)</option>
                    <option value="CHOICE">CHOICE (Selection choice)</option>
                    <option value="VARIANT">VARIANT (Size, spice, crust)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-zinc-400 mb-1">Selection Mode</label>
                  <select
                    value={newSelectionType}
                    onChange={(e) => setNewSelectionType(e.target.value)}
                    className="w-full px-3 py-2 bg-[#0D0F12] border border-[#292B2F] rounded-lg text-white"
                  >
                    <option value="SINGLE">SINGLE (Radio)</option>
                    <option value="MULTI">MULTI (Checkboxes)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Min Selections</label>
                  <input
                    type="number"
                    min="0"
                    value={newMinSelect}
                    onChange={(e) => setNewMinSelect(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-[#0D0F12] border border-[#292B2F] rounded-lg text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Max Selections</label>
                  <input
                    type="number"
                    min="1"
                    value={newMaxSelect}
                    onChange={(e) => setNewMaxSelect(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-[#0D0F12] border border-[#292B2F] rounded-lg text-white font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="isRequiredGroup"
                  checked={newIsRequired}
                  onChange={(e) => setNewIsRequired(e.target.checked)}
                  className="rounded text-[#E6A52E] focus:ring-[#E6A52E]"
                />
                <label htmlFor="isRequiredGroup" className="text-zinc-300 font-semibold cursor-pointer">
                  Customer must make a selection (Required Group)
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateGroup(false)}
                  className="px-3 py-1.5 rounded-lg text-zinc-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#E6A52E] hover:bg-[#F3BA49] text-black font-bold rounded-lg"
                >
                  Save & Attach to Dish
                </button>
              </div>
            </form>
          )}

          {/* Attached Groups List */}
          {attachedGroups.length === 0 ? (
            <div className="py-12 text-center text-zinc-500">
              No modifier groups attached to this dish yet. Create or attach a group above to allow customer customization.
            </div>
          ) : (
            <div className="space-y-4">
              {attachedGroups.map((link) => {
                const group = link.modifierGroup || link;
                const options = group.options || [];

                return (
                  <div
                    key={group.id}
                    className="rounded-xl border border-[#292B2F] bg-[#1B1D20]/60 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white text-sm">{group.name}</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#E6A52E]/10 text-[#E6A52E] border border-[#E6A52E]/20">
                          {group.groupType}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-zinc-800 text-zinc-300">
                          {group.selectionType}
                        </span>
                        {(link.isRequiredOverride ?? group.isRequired) && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            Required
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveGroupForOptions(
                              activeGroupForOptions?.id === group.id ? null : group
                            )
                          }
                          className="px-2.5 py-1 rounded bg-[#25282D] hover:bg-[#2E3238] text-zinc-200 font-semibold"
                        >
                          {activeGroupForOptions?.id === group.id ? "Hide Options" : `Manage Options (${options.length})`}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDetach(group.id)}
                          className="p-1 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-950/20 transition"
                          title="Detach from this dish"
                        >
                          <Unlink className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Options Preview Pills */}
                    <div className="flex flex-wrap gap-1.5">
                      {options.length === 0 ? (
                        <span className="text-zinc-500 italic text-[11px]">No options in this group yet.</span>
                      ) : (
                        options.map((opt: any) => (
                          <span
                            key={opt.id}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border ${
                              opt.isIncluded
                                ? "bg-emerald-950/30 text-emerald-300 border-emerald-800/40"
                                : "bg-zinc-800/60 text-zinc-200 border-zinc-700/60"
                            }`}
                          >
                            <span>{opt.name}</span>
                            {Number(opt.priceAdjustment) > 0 && (
                              <span className="text-[#E6A52E] font-bold font-mono">
                                +Rs.{Number(opt.priceAdjustment).toFixed(0)}
                              </span>
                            )}
                            {opt.isIncluded && <span className="text-[9px] text-emerald-400">(Included)</span>}
                          </span>
                        ))
                      )}
                    </div>

                    {/* Expanded Options Editor */}
                    {activeGroupForOptions?.id === group.id && (
                      <div className="mt-3 p-3 rounded-lg bg-[#0D0F12] border border-[#292B2F] space-y-3">
                        <span className="font-bold text-white text-[11px]">Add Option to "{group.name}"</span>
                        <form onSubmit={handleAddOption} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <input
                            type="text"
                            required
                            placeholder="Option name (e.g., Jalapenos, Extra Cheese)"
                            value={newOptName}
                            onChange={(e) => setNewOptName(e.target.value)}
                            className="px-2.5 py-1.5 bg-[#1B1D20] border border-[#292B2F] rounded text-white"
                          />
                          {group.groupType !== "INGREDIENT" && group.groupType !== "FREE_EXTRA" ? (
                            <input
                              type="number"
                              min="0"
                              placeholder="Price (Rs)"
                              value={newOptPrice}
                              onChange={(e) => setNewOptPrice(Number(e.target.value))}
                              className="px-2.5 py-1.5 bg-[#1B1D20] border border-[#292B2F] rounded text-white font-mono"
                            />
                          ) : (
                            <div className="px-2.5 py-1.5 bg-[#151719] text-zinc-500 rounded border border-[#292B2F] italic">
                              Rs. 0 (Free)
                            </div>
                          )}

                          {group.groupType === "INGREDIENT" ? (
                            <div className="flex items-center gap-3 px-1">
                              <label className="flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={newOptIncluded}
                                  onChange={(e) => setNewOptIncluded(e.target.checked)}
                                />
                                <span>Included</span>
                              </label>
                              <label className="flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={newOptRemovable}
                                  onChange={(e) => setNewOptRemovable(e.target.checked)}
                                />
                                <span>Removable</span>
                              </label>
                            </div>
                          ) : (
                            <div />
                          )}

                          <button
                            type="submit"
                            className="px-3 py-1.5 bg-[#E6A52E] hover:bg-[#F3BA49] text-black font-bold rounded"
                          >
                            + Add Option
                          </button>
                        </form>

                        {/* List existing options to delete */}
                        {options.length > 0 && (
                          <div className="divide-y divide-[#1B1D20] pt-1">
                            {options.map((opt: any) => (
                              <div key={opt.id} className="flex items-center justify-between py-1.5">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-white">{opt.name}</span>
                                  {Number(opt.priceAdjustment) > 0 && (
                                    <span className="text-[#E6A52E] font-mono">+Rs.{Number(opt.priceAdjustment)}</span>
                                  )}
                                  {opt.isIncluded && <span className="text-emerald-400 text-[10px]">(Default Included)</span>}
                                  {!opt.isRemovable && <span className="text-zinc-500 text-[10px]">(Mandatory)</span>}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteOption(group.id, opt.id)}
                                  className="text-zinc-500 hover:text-rose-400"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#292B2F] bg-[#0D0F12] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#E6A52E] hover:bg-[#F3BA49] text-black font-bold text-xs"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
