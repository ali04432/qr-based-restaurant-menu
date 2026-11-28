'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Store,
  Plus,
  Edit2,
  Trash2,
  Users,
  Grid,
  TrendingUp,
  DollarSign,
  Phone,
  Mail,
  MapPin,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
  PieChart,
  ShieldCheck,
  Building2,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { adminService } from '../../../services/admin.service';
import { useAuthContext } from '../../../context/AuthContext';
import { useBranchContext } from '../../../context/BranchContext';
import { Branch, CreateBranchInput, UpdateBranchInput, UserRole } from '@qr-menu/shared';

interface BranchWithCounts extends Branch {
  _count?: {
    tables: number;
    users: number;
    orders: number;
  };
}

interface ConsolidatedAnalytics {
  summary: {
    totalLocations: number;
    grandTotalRevenue: number;
    grandTotalOrders: number;
    avgRevenuePerLocation: number;
  };
  locations: Array<{
    branchId: string;
    name: string;
    code: string;
    isActive: boolean;
    tablesCount: number;
    staffCount: number;
    totalOrders: number;
    completedOrders: number;
    totalRevenue: number;
    avgOrderValue: number;
    revenueSharePercent: number;
  }>;
}

export default function AdminBranchesPage() {
  const { user, token } = useAuthContext();
  const restaurantId = user?.restaurantId || '1';
  const { refreshBranches } = useBranchContext();

  const [branches, setBranches] = useState<BranchWithCounts[]>([]);
  const [analytics, setAnalytics] = useState<ConsolidatedAnalytics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'LOCATIONS' | 'ANALYTICS'>('LOCATIONS');
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState<CreateBranchInput>({
    name: '',
    code: '',
    address: '',
    phone: '',
    email: '',
    isActive: true,
  });

  const fetchData = useCallback(async () => {
    if (!token) return;
    try {
      setIsLoading(true);
      setError(null);

      const [branchesRes, analyticsRes] = await Promise.allSettled([
        adminService.getBranches(restaurantId, token),
        adminService.getConsolidatedBranchAnalytics(restaurantId, token),
      ]);

      if (branchesRes.status === 'fulfilled') {
        setBranches((branchesRes.value as any) || []);
      }
      if (analyticsRes.status === 'fulfilled') {
        setAnalytics(analyticsRes.value as any);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load branch data');
    } finally {
      setIsLoading(false);
    }
  }, [restaurantId, token]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleOpenCreateModal = () => {
    setEditingBranch(null);
    setFormData({
      name: '',
      code: '',
      address: '',
      phone: '',
      email: '',
      isActive: true,
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (branch: Branch) => {
    setEditingBranch(branch);
    setFormData({
      name: branch.name,
      code: branch.code,
      address: branch.address || '',
      phone: branch.phone || '',
      email: branch.email || '',
      isActive: branch.isActive,
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;

    try {
      setIsSubmitting(true);
      setError(null);

      if (editingBranch) {
        await adminService.updateBranch(
          editingBranch.id,
          {
            name: formData.name,
            code: (formData.code || '').toUpperCase(),
            address: formData.address || undefined,
            phone: formData.phone || undefined,
            email: formData.email || undefined,
            isActive: formData.isActive,
          },
          token
        );
        setSuccessMessage(`Branch '${formData.name}' updated successfully.`);
      } else {
        await adminService.createBranch(
          {
            restaurantId,
            name: formData.name,
            code: (formData.code || '').toUpperCase(),
            address: formData.address || undefined,
            phone: formData.phone || undefined,
            email: formData.email || undefined,
            isActive: formData.isActive,
          },
          token
        );
        setSuccessMessage(`Branch '${formData.name}' created successfully.`);
      }

      setIsModalOpen(false);
      await fetchData();
      await refreshBranches();
    } catch (err: any) {
      setError(err?.message || 'Operation failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (branch: Branch) => {
    if (!token) return;
    const confirmMsg = `Are you sure you want to delete or deactivate '${branch.name}'? Active order histories will be preserved safely.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      setIsLoading(true);
      await adminService.deleteBranch(branch.id, token);
      setSuccessMessage(`Branch '${branch.name}' processed.`);
      await fetchData();
      await refreshBranches();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete branch');
    } finally {
      setIsLoading(false);
    }
  };

  // KPI Calculations
  const totalLocations = branches.length;
  const activeLocations = branches.filter((b) => b.isActive).length;
  const totalTables = branches.reduce((acc, b) => acc + (b._count?.tables || 0), 0);
  const totalStaff = branches.reduce((acc, b) => acc + (b._count?.users || 0), 0);

  return (
    <AdminLayout
      title="Multi-Branch & Location Management"
      subtitle="Configure franchise outlets, compare location revenue, and manage multi-unit operations"
      requiredRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}
      onRefresh={fetchData}
      isRefreshing={isLoading}
    >
      <div className="space-y-6">
        {/* Top Notification Banner */}
        {error && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-sm flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
            <button type="button" onClick={() => setError(null)} className="text-rose-400 hover:text-rose-300">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {successMessage && (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>{successMessage}</span>
            </div>
            <button type="button" onClick={() => setSuccessMessage(null)} className="text-emerald-400 hover:text-emerald-300">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Operational KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#151719] p-5 rounded-2xl border border-[#292B2F] shadow-xl flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#E6A52E]/15 border border-[#E6A52E]/30 flex items-center justify-center text-[#E6A52E] shrink-0">
              <Store className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#A1A1AA] uppercase tracking-wider">Outlets / Branches</p>
              <h3 className="text-2xl font-bold text-[#F5F5F5] mt-0.5">{totalLocations}</h3>
              <p className="text-xs text-emerald-400 font-medium mt-1">
                {activeLocations} Active • {totalLocations - activeLocations} Inactive
              </p>
            </div>
          </div>

          <div className="bg-[#151719] p-5 rounded-2xl border border-[#292B2F] shadow-xl flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#E6A52E]/15 border border-[#E6A52E]/30 flex items-center justify-center text-[#E6A52E] shrink-0">
              <Grid className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#A1A1AA] uppercase tracking-wider">Assigned Tables</p>
              <h3 className="text-2xl font-bold text-[#F5F5F5] mt-0.5">{totalTables}</h3>
              <p className="text-xs text-[#A1A1AA] mt-1">Across all franchise units</p>
            </div>
          </div>

          <div className="bg-[#151719] p-5 rounded-2xl border border-[#292B2F] shadow-xl flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#A1A1AA] uppercase tracking-wider">Deployed Staff</p>
              <h3 className="text-2xl font-bold text-[#F5F5F5] mt-0.5">{totalStaff}</h3>
              <p className="text-xs text-[#A1A1AA] mt-1">Waiters, chefs, managers</p>
            </div>
          </div>

          <div className="bg-[#151719] p-5 rounded-2xl border border-[#292B2F] shadow-xl flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <DollarSign className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#A1A1AA] uppercase tracking-wider">Franchise Revenue</p>
              <h3 className="text-2xl font-bold text-[#F5F5F5] mt-0.5">
                ${analytics?.summary.grandTotalRevenue?.toLocaleString() || '0.00'}
              </h3>
              <p className="text-xs text-emerald-400 font-medium mt-1">
                {analytics?.summary.grandTotalOrders || 0} Total Orders
              </p>
            </div>
          </div>
        </div>

        {/* Tab Navigation & Action Bar */}
        <div className="bg-[#151719] p-3 rounded-2xl border border-[#292B2F] shadow-xl flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('LOCATIONS')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                activeTab === 'LOCATIONS'
                  ? 'bg-[#E6A52E] text-[#08090B] shadow-xs'
                  : 'bg-[#1B1D20] text-[#A1A1AA] hover:text-[#F5F5F5] border border-[#292B2F]'
              }`}
            >
              <Building2 className="w-4 h-4" />
              Branch Outlets ({branches.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ANALYTICS')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                activeTab === 'ANALYTICS'
                  ? 'bg-[#E6A52E] text-[#08090B] shadow-xs'
                  : 'bg-[#1B1D20] text-[#A1A1AA] hover:text-[#F5F5F5] border border-[#292B2F]'
              }`}
            >
              <TrendingUp className="w-4 h-4" />
              Consolidated Performance
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="w-full sm:w-auto px-4 py-2 bg-[#E6A52E] hover:bg-[#F3BA49] text-[#08090B] rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-md"
          >
            <Plus className="w-4 h-4" />
            Add New Branch
          </button>
        </div>

        {/* TAB 1: LOCATIONS LIST */}
        {activeTab === 'LOCATIONS' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {branches.length === 0 ? (
              <div className="col-span-full bg-[#151719] p-12 rounded-2xl border border-[#292B2F] text-center">
                <Store className="w-12 h-12 text-[#A1A1AA]/40 mx-auto mb-3" />
                <h3 className="text-base font-bold text-[#F5F5F5]">No Branch Locations Configured</h3>
                <p className="text-xs text-[#A1A1AA] max-w-md mx-auto mt-1 mb-4">
                  Add your restaurant's branches or franchise outlets to enable location-based menus, tables, staff scheduling, and consolidated reporting.
                </p>
                <button
                  type="button"
                  onClick={handleOpenCreateModal}
                  className="px-4 py-2 bg-[#E6A52E] hover:bg-[#F3BA49] text-[#08090B] rounded-xl text-xs font-bold inline-flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  Create First Branch
                </button>
              </div>
            ) : (
              branches.map((b) => (
                <div
                  key={b.id}
                  className={`bg-[#151719] rounded-2xl border transition shadow-xl hover:border-[#E6A52E]/40 flex flex-col justify-between overflow-hidden ${
                    b.isActive ? 'border-[#292B2F]' : 'border-[#292B2F] opacity-70'
                  }`}
                >
                  <div className="p-5">
                    {/* Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-bold text-[#F5F5F5]">{b.name}</h3>
                          <span className="px-2 py-0.5 rounded-md bg-[#1B1D20] border border-[#292B2F] text-[10px] font-mono font-bold text-[#E6A52E]">
                            {b.code}
                          </span>
                        </div>
                        {b.address && (
                          <p className="text-xs text-[#A1A1AA] flex items-center gap-1.5 mt-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[#E6A52E] shrink-0" />
                            <span className="truncate">{b.address}</span>
                          </p>
                        )}
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                          b.isActive
                            ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400'
                            : 'bg-[#1B1D20] border border-[#292B2F] text-[#A1A1AA]'
                        }`}
                      >
                        {b.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    {/* Contact Info */}
                    <div className="mt-4 pt-3 border-t border-[#292B2F] space-y-1.5 text-xs text-[#A1A1AA]">
                      {b.phone && (
                        <div className="flex items-center gap-2">
                          <Phone className="w-3.5 h-3.5 text-[#E6A52E]" />
                          <span>{b.phone}</span>
                        </div>
                      )}
                      {b.email && (
                        <div className="flex items-center gap-2">
                          <Mail className="w-3.5 h-3.5 text-[#E6A52E]" />
                          <span>{b.email}</span>
                        </div>
                      )}
                    </div>

                    {/* Operational KPI counts */}
                    <div className="mt-4 grid grid-cols-3 gap-2 bg-[#1B1D20] border border-[#292B2F] rounded-xl p-2.5 text-center">
                      <div>
                        <span className="text-[10px] font-semibold text-[#A1A1AA] uppercase">Tables</span>
                        <p className="text-sm font-bold text-[#F5F5F5] mt-0.5">{b._count?.tables ?? 0}</p>
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold text-[#A1A1AA] uppercase">Staff</span>
                        <p className="text-sm font-bold text-[#F5F5F5] mt-0.5">{b._count?.users ?? 0}</p>
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold text-[#A1A1AA] uppercase">Orders</span>
                        <p className="text-sm font-bold text-[#F5F5F5] mt-0.5">{b._count?.orders ?? 0}</p>
                      </div>
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="px-5 py-3 bg-[#0D0F12]/60 border-t border-[#292B2F] flex items-center justify-between">
                    <span className="text-[11px] text-[#A1A1AA]">
                      Added {new Date(b.createdAt).toLocaleDateString()}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(b)}
                        className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#E6A52E] hover:bg-[#1B1D20] border border-[#292B2F] transition"
                        title="Edit branch"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(b)}
                        className="p-1.5 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border border-[#292B2F] transition"
                        title="Delete or deactivate branch"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 2: CONSOLIDATED ANALYTICS */}
        {activeTab === 'ANALYTICS' && (
          <div className="space-y-6">
            {/* Franchise Performance Table */}
            <div className="bg-[#151719] rounded-2xl border border-[#292B2F] overflow-hidden shadow-xl">
              <div className="p-5 border-b border-[#292B2F] flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-[#F5F5F5]">Franchise Revenue & Order Performance</h3>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">Real-time breakdown of volume, revenue share, and table metrics by location</p>
                </div>
                <span className="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  {analytics?.locations.length || 0} Outlets Reporting
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-[#F5F5F5]">
                  <thead className="bg-[#0D0F12] border-b border-[#292B2F] text-[#A1A1AA] uppercase font-semibold">
                    <tr>
                      <th className="py-3 px-4">Location Name</th>
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4 text-center">Tables</th>
                      <th className="py-3 px-4 text-center">Staff</th>
                      <th className="py-3 px-4 text-center">Total Orders</th>
                      <th className="py-3 px-4 text-right">Revenue</th>
                      <th className="py-3 px-4 text-right">Avg Order</th>
                      <th className="py-3 px-4 text-right">Franchise Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#292B2F]/60">
                    {analytics?.locations.map((loc) => (
                      <tr key={loc.branchId} className="hover:bg-[#1B1D20] transition">
                        <td className="py-3 px-4 font-bold text-[#F5F5F5] flex items-center gap-2">
                          <Store className="w-4 h-4 text-[#E6A52E]" />
                          <span>{loc.name}</span>
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-[#A1A1AA]">
                          {loc.code}
                        </td>
                        <td className="py-3 px-4 text-center font-medium text-[#F5F5F5]">
                          {loc.tablesCount}
                        </td>
                        <td className="py-3 px-4 text-center font-medium text-[#F5F5F5]">
                          {loc.staffCount}
                        </td>
                        <td className="py-3 px-4 text-center font-semibold text-[#F5F5F5]">
                          {loc.totalOrders}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-400">
                          ${loc.totalRevenue.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-medium text-[#A1A1AA]">
                          ${loc.avgOrderValue.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <span className="font-bold text-[#F5F5F5]">{loc.revenueSharePercent}%</span>
                            <div className="w-16 h-2 rounded-full bg-[#0D0F12] overflow-hidden">
                              <div
                                className="h-full bg-[#E6A52E] rounded-full"
                                style={{ width: `${Math.min(100, loc.revenueSharePercent)}%` }}
                              />
                            </div>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* MODAL: CREATE / EDIT BRANCH */}
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs animate-in fade-in-50">
            <div className="bg-[#151719] rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[#292B2F]">
              <div className="flex items-center justify-between pb-4 border-b border-[#292B2F]">
                <div className="flex items-center gap-2">
                  <Store className="w-5 h-5 text-[#E6A52E]" />
                  <h3 className="text-base font-bold text-[#F5F5F5]">
                    {editingBranch ? `Edit Branch: ${editingBranch.name}` : 'Add New Branch Location'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="p-1 rounded-lg text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#1B1D20]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#A1A1AA] mb-1">
                      Branch Name <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="e.g. Downtown Flagship"
                      className="w-full text-xs px-3 py-2 rounded-xl bg-[#1B1D20] border border-[#292B2F] text-[#F5F5F5] focus:outline-hidden focus:border-[#E6A52E]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#A1A1AA] mb-1">
                      Branch Code <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.code}
                      onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                      placeholder="e.g. DT-01"
                      className="w-full text-xs font-mono uppercase px-3 py-2 rounded-xl bg-[#1B1D20] border border-[#292B2F] text-[#F5F5F5] focus:outline-hidden focus:border-[#E6A52E]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#A1A1AA] mb-1">Physical Address</label>
                  <input
                    type="text"
                    value={formData.address || ''}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder="e.g. 104 Main Street, Commercial Area"
                    className="w-full text-xs px-3 py-2 rounded-xl bg-[#1B1D20] border border-[#292B2F] text-[#F5F5F5] focus:outline-hidden focus:border-[#E6A52E]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#A1A1AA] mb-1">Phone Number</label>
                    <input
                      type="tel"
                      value={formData.phone || ''}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="+1 (555) 019-2834"
                      className="w-full text-xs px-3 py-2 rounded-xl bg-[#1B1D20] border border-[#292B2F] text-[#F5F5F5] focus:outline-hidden focus:border-[#E6A52E]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#A1A1AA] mb-1">Contact Email</label>
                    <input
                      type="email"
                      value={formData.email || ''}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="branch@restaurant.com"
                      className="w-full text-xs px-3 py-2 rounded-xl bg-[#1B1D20] border border-[#292B2F] text-[#F5F5F5] focus:outline-hidden focus:border-[#E6A52E]"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <input
                    type="checkbox"
                    id="isActive"
                    checked={formData.isActive ?? true}
                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#E6A52E] cursor-pointer"
                  />
                  <label htmlFor="isActive" className="text-xs font-semibold text-[#F5F5F5] cursor-pointer">
                    Branch is currently operational and accepting orders
                  </label>
                </div>

                <div className="pt-4 border-t border-[#292B2F] flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 text-xs font-bold text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#1B1D20] rounded-xl transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-4 py-2 text-xs font-bold text-[#08090B] bg-[#E6A52E] hover:bg-[#F3BA49] rounded-xl transition disabled:opacity-50"
                  >
                    {isSubmitting ? 'Saving...' : editingBranch ? 'Update Branch' : 'Create Branch'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
