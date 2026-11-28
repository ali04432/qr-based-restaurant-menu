'use client';

import React, { useState, useEffect } from 'react';
import {
  Plus,
  Layers,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  X,
  MoveUp,
  MoveDown,
} from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { adminService } from '../../../services/admin.service';
import { useAuthContext } from '../../../context/AuthContext';
import { MenuCategory, UserRole } from '@qr-menu/shared';

export default function AdminCategoriesPage() {
  const { user, token } = useAuthContext();
  const restaurantId = user?.restaurantId || '1';

  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<any | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [orderIndex, setOrderIndex] = useState(0);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchCategories = async () => {
    if (!token) return;
    try {
      setRefreshing(true);
      const data = await adminService.getCategories(restaurantId, token);
      setCategories(data || []);
    } catch (err) {
      console.warn('[AdminCategories] Failed to fetch categories', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, [restaurantId, token]);

  const handleOpenCreate = () => {
    setEditingCategory(null);
    setName('');
    setDescription('');
    setOrderIndex(categories.length + 1);
    setFormError('');
    setModalOpen(true);
  };

  const handleOpenEdit = (cat: any) => {
    setEditingCategory(cat);
    setName(cat.name);
    setDescription(cat.description || '');
    setOrderIndex(cat.order ?? 0);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setFormError('');
    setIsSubmitting(true);

    try {
      if (editingCategory) {
        const updated = await adminService.updateCategory(
          editingCategory.id,
          { name: name.trim(), description: description.trim() || undefined, order: Number(orderIndex) },
          token
        );
        setCategories((prev) => prev.map((c) => (c.id === editingCategory.id ? { ...c, ...updated } : c)));
      } else {
        const created = await adminService.createCategory(
          { restaurantId, name: name.trim(), description: description.trim() || undefined, order: Number(orderIndex) },
          token
        );
        setCategories((prev) => [...prev, created]);
      }
      setModalOpen(false);
    } catch (err: any) {
      setFormError(err.message || 'Failed to save category');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteCategory = async (catId: string, catName: string) => {
    if (!token) return;
    if (!confirm(`Are you sure you want to delete category "${catName}"?`)) return;

    try {
      await adminService.deleteCategory(catId, token);
      setCategories((prev) => prev.filter((c) => c.id !== catId));
    } catch (err: any) {
      alert(err.message || 'Could not delete category. Ensure no menu items are assigned to it.');
    }
  };

  return (
    <AdminLayout
      title="Category Management"
      subtitle="Organize Restaurant Menu Structure & Catalog Hierarchy"
      requiredRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER]}
      onRefresh={fetchCategories}
      isRefreshing={refreshing}
    >
      <div className="flex items-center justify-between mb-6">
        <p className="text-xs text-[#A1A1AA]">
          Categories define the tabs and filter groups presented to guests on the QR digital menu.
        </p>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E6A52E] hover:bg-[#F3BA49] text-[#08090B] text-xs font-bold transition shadow-md"
        >
          <Plus className="w-4 h-4" />
          <span>Add New Category</span>
        </button>
      </div>

      {/* Categories Table */}
      <div className="bg-[#151719] rounded-2xl border border-[#292B2F] shadow-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-[#F5F5F5]">
            <thead className="bg-[#0D0F12] border-b border-[#292B2F] text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
              <tr>
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Category Name</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4">Dishes Count</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#292B2F]/60">
              {categories.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-[#A1A1AA] text-xs">
                    No categories found. Click &quot;Add New Category&quot; to begin.
                  </td>
                </tr>
              ) : (
                categories.map((cat, idx) => (
                  <tr key={cat.id} className="hover:bg-[#1B1D20] transition">
                    <td className="py-3 px-4 font-mono font-bold text-[#E6A52E] text-[11px]">
                      #{cat.order ?? idx + 1}
                    </td>
                    <td className="py-3 px-4 font-bold text-[#F5F5F5]">
                      {cat.name}
                    </td>
                    <td className="py-3 px-4 text-[#A1A1AA] max-w-sm truncate">
                      {cat.description || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-[#F5F5F5]">
                      {cat._count?.menuItems || cat.itemsCount || 0} items
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(cat)}
                          className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#E6A52E] hover:bg-[#1B1D20] border border-[#292B2F] transition"
                          title="Edit Category"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat.id, cat.name)}
                          className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-rose-400 hover:bg-rose-500/10 border border-[#292B2F] transition"
                          title="Delete Category"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Category Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#151719] rounded-2xl border border-[#292B2F] max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#292B2F]">
              <h3 className="text-sm font-bold text-[#F5F5F5]">
                {editingCategory ? 'Edit Category' : 'Create New Category'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-[#A1A1AA] hover:text-[#F5F5F5]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 rounded-xl bg-rose-500/10 text-rose-400 text-xs flex items-center gap-1.5 border border-rose-500/30">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#A1A1AA] mb-1">
                  Category Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Appetizers, Steaks & Grills, Desserts"
                  className="w-full p-2.5 bg-[#1B1D20] border border-[#292B2F] rounded-xl text-xs text-[#F5F5F5] placeholder-[#A1A1AA]/60 focus:outline-hidden focus:border-[#E6A52E]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#A1A1AA] mb-1">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short tagline or notes"
                  className="w-full p-2.5 bg-[#1B1D20] border border-[#292B2F] rounded-xl text-xs text-[#F5F5F5] placeholder-[#A1A1AA]/60 focus:outline-hidden focus:border-[#E6A52E]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#A1A1AA] mb-1">
                  Display Order
                </label>
                <input
                  type="number"
                  min="0"
                  value={orderIndex}
                  onChange={(e) => setOrderIndex(Number(e.target.value))}
                  className="w-full p-2.5 bg-[#1B1D20] border border-[#292B2F] rounded-xl text-xs text-[#F5F5F5] focus:outline-hidden focus:border-[#E6A52E]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#292B2F]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="py-1.5 px-3 rounded-xl text-xs font-semibold text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#1B1D20]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="py-1.5 px-4 rounded-xl text-xs font-bold bg-[#E6A52E] hover:bg-[#F3BA49] text-[#08090B] transition disabled:opacity-50"
                >
                  {isSubmitting ? 'Saving...' : editingCategory ? 'Save Changes' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
