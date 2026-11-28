'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  FileSpreadsheet,
  Download,
  Calendar,
  Filter,
  TrendingUp,
  DollarSign,
  Boxes,
  RefreshCw,
  Users,
  Gift,
  Receipt,
  Clock,
  Plus,
  Trash2,
  Play,
  CheckCircle,
  XCircle,
  AlertCircle,
  Loader2,
  Mail,
  ChevronDown,
  ChevronUp,
  Activity,
  RotateCw,
} from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { adminService } from '../../../services/admin.service';
import { useAuthContext } from '../../../context/AuthContext';
import { UserRole } from '@qr-menu/shared';

// ─────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────
type ReportTab = 'sales' | 'profit' | 'inventory' | 'tax' | 'staff' | 'loyalty';
type SectionTab = 'reports' | 'scheduled' | 'jobs';

interface ScheduledReport {
  id: string;
  reportType: string;
  frequency: string;
  recipients: string[];
  format: string;
  isActive: boolean;
  lastRunAt?: string;
  nextRunAt?: string;
  createdAt: string;
}

interface BackgroundJob {
  id: string;
  jobType: string;
  status: string;
  retries: number;
  maxRetries: number;
  error?: string;
  scheduledFor: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
}

interface JobStats {
  pending: number;
  running: number;
  completed: number;
  failed: number;
  recentJobs: BackgroundJob[];
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

// ─────────────────────────────────────────────────────────
// API Helpers
// ─────────────────────────────────────────────────────────
async function apiFetch(path: string, token: string, opts?: RequestInit) {
  const res = await fetch(`${API_BASE}/api${path}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(opts?.headers || {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Request failed' }));
    throw new Error(err.message || 'API error');
  }
  const data = await res.json();
  return data.data ?? data;
}

// ─────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────
function StatCard({ label, value, sub, color = 'gold' }: { label: string; value: string | number; sub?: string; color?: string }) {
  const colorMap: Record<string, string> = {
    blue: 'bg-[#151719] text-[#E6A52E] border-[#292B2F]',
    gold: 'bg-[#151719] text-[#E6A52E] border-[#292B2F]',
    green: 'bg-[#151719] text-emerald-400 border-[#292B2F]',
    amber: 'bg-[#151719] text-[#E6A52E] border-[#292B2F]',
    rose: 'bg-[#151719] text-rose-400 border-[#292B2F]',
    purple: 'bg-[#151719] text-purple-400 border-[#292B2F]',
    teal: 'bg-[#151719] text-emerald-400 border-[#292B2F]',
  };
  return (
    <div className={`border rounded-2xl p-4 shadow-xl ${colorMap[color] || colorMap.gold}`}>
      <p className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">{label}</p>
      <p className="text-2xl font-bold mt-1 text-[#F5F5F5]">{value}</p>
      {sub && <p className="text-xs text-[#A1A1AA] mt-0.5">{sub}</p>}
    </div>
  );
}

function JobStatusBadge({ status }: { status: string }) {
  const map: Record<string, { bg: string; text: string; icon: React.ReactNode }> = {
    PENDING: { bg: 'bg-[#E6A52E]/15 text-[#E6A52E] border border-[#E6A52E]/30', text: 'Pending', icon: <Clock className="w-3 h-3" /> },
    RUNNING: { bg: 'bg-amber-500/15 text-amber-400 border border-amber-500/30', text: 'Running', icon: <Loader2 className="w-3 h-3 animate-spin" /> },
    COMPLETED: { bg: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30', text: 'Completed', icon: <CheckCircle className="w-3 h-3" /> },
    FAILED: { bg: 'bg-rose-500/15 text-rose-400 border border-rose-500/30', text: 'Failed', icon: <XCircle className="w-3 h-3" /> },
  };
  const s = map[status] || { bg: 'bg-[#1B1D20] text-[#A1A1AA] border border-[#292B2F]', text: status, icon: null };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${s.bg}`}>
      {s.icon} {s.text}
    </span>
  );
}

// ─────────────────────────────────────────────────────────
// Main Page
// ─────────────────────────────────────────────────────────
export default function AdminReportsPage() {
  const { user, token } = useAuthContext();
  const restaurantId = user?.restaurantId || '1';
  const isAdmin = user?.role === UserRole.ADMIN || user?.role === UserRole.SUPER_ADMIN;

  // Section tabs
  const [sectionTab, setSectionTab] = useState<SectionTab>('reports');

  // Report state
  const [reportTab, setReportTab] = useState<ReportTab>('sales');
  const [reportData, setReportData] = useState<any | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Scheduled reports state
  const [scheduledReports, setScheduledReports] = useState<ScheduledReport[]>([]);
  const [scheduledLoading, setScheduledLoading] = useState(false);
  const [showNewScheduledForm, setShowNewScheduledForm] = useState(false);
  const [newScheduled, setNewScheduled] = useState({
    reportType: 'SALES',
    frequency: 'DAILY',
    recipients: '',
    format: 'CSV',
  });
  const [scheduledSaving, setScheduledSaving] = useState(false);

  // Job queue state
  const [jobStats, setJobStats] = useState<JobStats | null>(null);
  const [jobsLoading, setJobsLoading] = useState(false);

  // ── Fetch report data
  const fetchReport = useCallback(async () => {
    if (!token) return;
    try {
      setRefreshing(true);
      const params = new URLSearchParams({ restaurantId });
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const data = await apiFetch(`/admin/reports/${reportTab}?${params}`, token);
      setReportData(data);
    } catch (err) {
      console.warn('[AdminReports] Failed to fetch report data', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, restaurantId, reportTab, dateFrom, dateTo]);

  useEffect(() => {
    setLoading(true);
    setReportData(null);
    fetchReport();
  }, [reportTab]);

  // ── Fetch scheduled reports
  const fetchScheduled = useCallback(async () => {
    if (!token) return;
    try {
      setScheduledLoading(true);
      const data = await apiFetch(`/admin/scheduled-reports?restaurantId=${restaurantId}`, token);
      setScheduledReports(Array.isArray(data) ? data : []);
    } catch (err) {
      console.warn('[AdminReports] Failed to fetch scheduled reports', err);
    } finally {
      setScheduledLoading(false);
    }
  }, [token, restaurantId]);

  useEffect(() => {
    if (sectionTab === 'scheduled') fetchScheduled();
  }, [sectionTab, fetchScheduled]);

  // ── Fetch job stats
  const fetchJobStats = useCallback(async () => {
    if (!token) return;
    try {
      setJobsLoading(true);
      const data = await apiFetch(`/admin/jobs/stats?restaurantId=${restaurantId}`, token);
      setJobStats(data);
    } catch (err) {
      console.warn('[AdminReports] Failed to fetch job stats', err);
    } finally {
      setJobsLoading(false);
    }
  }, [token, restaurantId]);

  useEffect(() => {
    if (sectionTab === 'jobs') fetchJobStats();
  }, [sectionTab, fetchJobStats]);

  const handleExportCSV = () => {
    const params = new URLSearchParams({ restaurantId, type: reportTab });
    window.open(`${API_BASE}/api/admin/reports/export?${params}&token=${token}`, '_blank');
  };

  const handleCreateScheduled = async () => {
    if (!token) return;
    if (!newScheduled.recipients.trim()) {
      alert('Please enter at least one email recipient');
      return;
    }
    try {
      setScheduledSaving(true);
      const recipients = newScheduled.recipients.split(',').map((e) => e.trim()).filter(Boolean);
      await apiFetch('/admin/scheduled-reports', token, {
        method: 'POST',
        body: JSON.stringify({ ...newScheduled, recipients, restaurantId }),
      });
      setShowNewScheduledForm(false);
      setNewScheduled({ reportType: 'SALES', frequency: 'DAILY', recipients: '', format: 'CSV' });
      fetchScheduled();
    } catch (err: any) {
      alert(err.message || 'Failed to create scheduled report');
    } finally {
      setScheduledSaving(false);
    }
  };

  const handleDeleteScheduled = async (id: string) => {
    if (!token || !confirm('Delete this scheduled report?')) return;
    try {
      await apiFetch(`/admin/scheduled-reports/${id}`, token, { method: 'DELETE' });
      fetchScheduled();
    } catch (err) {
      console.error('Failed to delete scheduled report', err);
    }
  };

  const handleRunNow = async (id: string) => {
    if (!token) return;
    try {
      const result = await apiFetch(`/admin/scheduled-reports/${id}/run-now`, token, { method: 'POST' });
      alert(`✅ ${result.message}`);
      fetchScheduled();
    } catch (err: any) {
      alert(err.message || 'Failed to dispatch report');
    }
  };

  const handleToggleScheduled = async (id: string, isActive: boolean) => {
    if (!token) return;
    try {
      await apiFetch(`/admin/scheduled-reports/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !isActive }),
      });
      fetchScheduled();
    } catch (err) {
      console.error('Failed to toggle scheduled report', err);
    }
  };

  const handleRetryJob = async (id: string) => {
    if (!token) return;
    try {
      await apiFetch(`/admin/jobs/${id}/retry`, token, { method: 'POST' });
      fetchJobStats();
    } catch (err: any) {
      alert(err.message || 'Failed to retry job');
    }
  };

  const handlePurgeJobs = async () => {
    if (!token || !confirm('Purge all completed/failed jobs older than 7 days?')) return;
    try {
      const result = await apiFetch(`/admin/jobs/purge?restaurantId=${restaurantId}&olderThanDays=7`, token, { method: 'DELETE' });
      alert(`✅ ${result.message}`);
      fetchJobStats();
    } catch (err: any) {
      alert(err.message || 'Failed to purge jobs');
    }
  };

  // ─────────────────────────────────────────────────────────
  // Report tab definitions
  // ─────────────────────────────────────────────────────────
  const reportTabs: Array<{ id: ReportTab; label: string; icon: React.ReactNode }> = [
    { id: 'sales', label: 'Sales', icon: <DollarSign className="w-4 h-4" /> },
    { id: 'profit', label: 'Profit', icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'inventory', label: 'Inventory', icon: <Boxes className="w-4 h-4" /> },
    { id: 'tax', label: 'Tax', icon: <Receipt className="w-4 h-4" /> },
    { id: 'staff', label: 'Staff', icon: <Users className="w-4 h-4" /> },
    { id: 'loyalty', label: 'Loyalty', icon: <Gift className="w-4 h-4" /> },
  ];

  // ─────────────────────────────────────────────────────────
  // Render report content by type
  // ─────────────────────────────────────────────────────────
  function renderReportContent() {
    if (loading) {
      return (
        <div className="flex items-center justify-center py-20 text-[#A1A1AA]">
          <Loader2 className="w-8 h-8 animate-spin mr-3 text-[#E6A52E]" />
          <span>Generating report...</span>
        </div>
      );
    }
    if (!reportData) return null;

    // ── Sales Report
    if (reportTab === 'sales') {
      const rows = reportData.rows || [];
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <StatCard label="Total Orders" value={reportData.totalOrders || 0} color="gold" />
            <StatCard label="Total Sales" value={`Rs. ${(reportData.totalSales || 0).toLocaleString()}`} color="green" />
          </div>
          <div className="overflow-x-auto rounded-2xl border border-[#292B2F]">
            <table className="w-full text-sm text-[#F5F5F5]">
              <thead className="bg-[#0D0F12] border-b border-[#292B2F]">
                <tr>
                  {['Order #', 'Table', 'Date', 'Item', 'Category', 'Unit Price', 'Qty', 'Subtotal', 'Payment', 'Status'].map(h => (
                    <th key={h} className="text-left px-3 py-2.5 text-xs font-semibold text-[#A1A1AA]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 100).map((row: any, i: number) => (
                  <tr key={i} className="border-b border-[#292B2F]/60 hover:bg-[#1B1D20]">
                    <td className="px-3 py-2 font-mono text-xs text-[#E6A52E]">{row.orderNumber}</td>
                    <td className="px-3 py-2">{row.tableNumber}</td>
                    <td className="px-3 py-2 text-xs text-[#A1A1AA]">{new Date(row.date).toLocaleDateString()}</td>
                    <td className="px-3 py-2 font-medium">{row.itemName}</td>
                    <td className="px-3 py-2 text-[#A1A1AA]">{row.categoryName}</td>
                    <td className="px-3 py-2">Rs. {row.unitPrice}</td>
                    <td className="px-3 py-2 text-center">{row.quantity}</td>
                    <td className="px-3 py-2 font-semibold">Rs. {row.subtotal}</td>
                    <td className="px-3 py-2">{row.paymentMethod}</td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${row.paymentStatus === 'PAID' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-[#E6A52E]/15 text-[#E6A52E] border border-[#E6A52E]/30'}`}>
                        {row.paymentStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 100 && <p className="text-center text-xs text-[#A1A1AA] py-3">Showing 100 of {rows.length} rows. Export CSV for full data.</p>}
          </div>
        </div>
      );
    }

    // ── Profit Report
    if (reportTab === 'profit') {
      const rows = Array.isArray(reportData) ? reportData : (reportData.rows || []);
      const totalRevenue = rows.reduce((s: number, r: any) => s + r.totalRevenue, 0);
      const totalProfit = rows.reduce((s: number, r: any) => s + r.grossProfit, 0);
      const avgMargin = rows.length > 0 ? rows.reduce((s: number, r: any) => s + r.profitMargin, 0) / rows.length : 0;
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <StatCard label="Total Revenue" value={`Rs. ${totalRevenue.toLocaleString()}`} color="gold" />
            <StatCard label="Gross Profit" value={`Rs. ${totalProfit.toLocaleString()}`} color="green" />
            <StatCard label="Avg. Margin" value={`${avgMargin.toFixed(1)}%`} color="teal" />
          </div>
          <div className="overflow-x-auto rounded-2xl border border-[#292B2F]">
            <table className="w-full text-sm text-[#F5F5F5]">
              <thead className="bg-[#0D0F12] border-b border-[#292B2F]">
                <tr>
                  {['Item', 'Category', 'Units Sold', 'Revenue', 'Cost', 'Gross Profit', 'Margin'].map(h => (
                    <th key={h} className="text-left px-3 py-2.5 text-xs font-semibold text-[#A1A1AA]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.sort((a: any, b: any) => b.grossProfit - a.grossProfit).map((r: any, i: number) => (
                  <tr key={i} className="border-b border-[#292B2F]/60 hover:bg-[#1B1D20]">
                    <td className="px-3 py-2 font-medium">{r.itemName}</td>
                    <td className="px-3 py-2 text-[#A1A1AA]">{r.category}</td>
                    <td className="px-3 py-2 text-center">{r.unitsSold}</td>
                    <td className="px-3 py-2">Rs. {r.totalRevenue.toLocaleString()}</td>
                    <td className="px-3 py-2 text-[#A1A1AA]">Rs. {r.totalCost.toLocaleString()}</td>
                    <td className="px-3 py-2 font-semibold text-emerald-400">Rs. {r.grossProfit.toLocaleString()}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 bg-[#0D0F12] rounded-full h-1.5 max-w-16">
                          <div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${Math.min(100, r.profitMargin)}%` }} />
                        </div>
                        <span className="text-xs font-bold">{r.profitMargin}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // ── Inventory Report
    if (reportTab === 'inventory') {
      const rows = reportData.rows || [];
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <StatCard label="Total Items" value={reportData.totalItems || 0} color="gold" />
            <StatCard label="Total Valuation" value={`Rs. ${(reportData.totalValuation || 0).toLocaleString()}`} color="purple" />
          </div>
          <div className="overflow-x-auto rounded-2xl border border-[#292B2F]">
            <table className="w-full text-sm text-[#F5F5F5]">
              <thead className="bg-[#0D0F12] border-b border-[#292B2F]">
                <tr>
                  {['Item', 'Category', 'Stock', 'Cost Price', 'Selling Price', 'Valuation', 'Status'].map(h => (
                    <th key={h} className="text-left px-3 py-2.5 text-xs font-semibold text-[#A1A1AA]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r: any, i: number) => (
                  <tr key={i} className="border-b border-[#292B2F]/60 hover:bg-[#1B1D20]">
                    <td className="px-3 py-2 font-medium">{r.itemName}</td>
                    <td className="px-3 py-2 text-[#A1A1AA]">{r.category}</td>
                    <td className="px-3 py-2 font-bold">{r.stockCount}</td>
                    <td className="px-3 py-2">Rs. {r.costPrice}</td>
                    <td className="px-3 py-2">Rs. {r.sellingPrice}</td>
                    <td className="px-3 py-2 font-semibold">Rs. {r.totalValuation.toLocaleString()}</td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${r.status === 'IN_STOCK' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : r.status === 'LOW_STOCK' ? 'bg-[#E6A52E]/15 text-[#E6A52E] border border-[#E6A52E]/30'
                            : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                        }`}>{r.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // ── Tax Report
    if (reportTab === 'tax') {
      const s = reportData.summary || {};
      const pmBreakdown = reportData.paymentMethodBreakdown || [];
      const monthly = reportData.monthlyBreakdown || [];
      return (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total Orders" value={s.totalOrders || 0} color="gold" />
            <StatCard label="Total Subtotal" value={`Rs. ${(s.totalSubtotal || 0).toLocaleString()}`} color="teal" />
            <StatCard label="Tax Collected" value={`Rs. ${(s.totalTaxCollected || 0).toLocaleString()}`} color="amber" />
            <StatCard label="Effective Rate" value={`${s.effectiveTaxRate || 0}%`} color="purple" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[#292B2F] overflow-hidden bg-[#1B1D20]">
              <div className="bg-[#0D0F12] px-4 py-3 border-b border-[#292B2F]">
                <h4 className="font-semibold text-[#F5F5F5] text-sm">Payment Method Breakdown</h4>
              </div>
              <table className="w-full text-sm text-[#F5F5F5]">
                <thead className="border-b border-[#292B2F]">
                  <tr>
                    {['Method', 'Orders', 'Subtotal', 'Tax', 'Total'].map(h => (
                      <th key={h} className="text-left px-3 py-2 text-xs font-semibold text-[#A1A1AA]">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pmBreakdown.map((pm: any) => (
                    <tr key={pm.paymentMethod} className="border-b border-[#292B2F]/60">
                      <td className="px-3 py-2 font-medium">{pm.paymentMethod}</td>
                      <td className="px-3 py-2">{pm.count}</td>
                      <td className="px-3 py-2">Rs. {pm.subtotal.toLocaleString()}</td>
                      <td className="px-3 py-2 text-[#E6A52E] font-semibold">Rs. {pm.tax.toLocaleString()}</td>
                      <td className="px-3 py-2 font-bold">Rs. {pm.total.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="rounded-2xl border border-[#292B2F] overflow-hidden bg-[#1B1D20]">
              <div className="bg-[#0D0F12] px-4 py-3 border-b border-[#292B2F]">
                <h4 className="font-semibold text-[#F5F5F5] text-sm">Monthly Tax Summary</h4>
              </div>
              <table className="w-full text-sm text-[#F5F5F5]">
                <thead className="border-b border-[#292B2F]">
                  <tr>
                    {['Month', 'Orders', 'Tax Collected', 'Revenue'].map(h => (
                      <th key={h} className="text-left px-3 py-2 text-xs font-semibold text-[#A1A1AA]">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {monthly.slice(-12).map((m: any) => (
                    <tr key={m.month} className="border-b border-[#292B2F]/60">
                      <td className="px-3 py-2 font-medium">{m.month}</td>
                      <td className="px-3 py-2">{m.orders}</td>
                      <td className="px-3 py-2 text-[#E6A52E] font-semibold">Rs. {m.taxCollected.toLocaleString()}</td>
                      <td className="px-3 py-2 font-bold">Rs. {m.revenue.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      );
    }

    // ── Staff Report
    if (reportTab === 'staff') {
      const s = reportData.summary || {};
      const rows = reportData.rows || [];
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <StatCard label="Total Staff" value={s.totalStaff || 0} color="gold" />
            <StatCard label="Orders Handled" value={s.totalOrdersHandled || 0} color="teal" />
            <StatCard label="Avg Revenue / Staff" value={`Rs. ${(s.avgRevenuePerStaff || 0).toLocaleString()}`} color="green" />
          </div>
          <div className="overflow-x-auto rounded-2xl border border-[#292B2F]">
            <table className="w-full text-sm text-[#F5F5F5]">
              <thead className="bg-[#0D0F12] border-b border-[#292B2F]">
                <tr>
                  {['Staff Member', 'Role', 'Orders Served', 'Revenue', 'Completed', 'Avg. Time (min)'].map(h => (
                    <th key={h} className="text-left px-3 py-2.5 text-xs font-semibold text-[#A1A1AA]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r: any, i: number) => (
                  <tr key={i} className="border-b border-[#292B2F]/60 hover:bg-[#1B1D20]">
                    <td className="px-3 py-2">
                      <div className="font-medium">{r.name}</div>
                      <div className="text-xs text-[#A1A1AA]">{r.email}</div>
                    </td>
                    <td className="px-3 py-2">
                      <span className="px-2 py-0.5 bg-[#1B1D20] border border-[#292B2F] text-[#E6A52E] rounded text-xs font-semibold">{r.role}</span>
                    </td>
                    <td className="px-3 py-2 font-bold text-center">{r.ordersServed}</td>
                    <td className="px-3 py-2 font-semibold text-emerald-400">Rs. {r.totalRevenue.toLocaleString()}</td>
                    <td className="px-3 py-2 text-center">{r.completedOrders}</td>
                    <td className="px-3 py-2 text-center">
                      {r.avgProcessingMinutes > 0 ? `${r.avgProcessingMinutes} min` : '—'}
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr><td colSpan={6} className="text-center py-10 text-[#A1A1AA]">No staff data found for the selected period.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // ── Loyalty Report
    if (reportTab === 'loyalty') {
      const s = reportData.summary || {};
      const tierDist: Record<string, number> = reportData.tierDistribution || {};
      const topRewards = reportData.topRewards || [];
      const topCustomers = reportData.topCustomers || [];
      const tierColors: Record<string, string> = {
        BRONZE: 'bg-amber-600', SILVER: 'bg-zinc-400', GOLD: 'bg-[#E6A52E]', PLATINUM: 'bg-purple-500',
      };
      return (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total Members" value={s.totalMembers || 0} color="purple" />
            <StatCard label="Points in Circulation" value={(s.totalPointsInCirculation || 0).toLocaleString()} color="gold" />
            <StatCard label="Points Earned" value={(s.totalPointsEarned || 0).toLocaleString()} color="green" />
            <StatCard label="Redemptions" value={s.totalRedemptions || 0} color="amber" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Tier distribution */}
            <div className="rounded-2xl border border-[#292B2F] bg-[#1B1D20] p-4">
              <h4 className="font-semibold text-[#F5F5F5] text-sm mb-3">Member Tier Distribution</h4>
              <div className="space-y-2">
                {Object.entries(tierDist).map(([tier, count]) => {
                  const total = Object.values(tierDist).reduce((a, b) => a + b, 0) || 1;
                  const pct = ((count / total) * 100).toFixed(0);
                  return (
                    <div key={tier}>
                      <div className="flex justify-between text-xs mb-1 text-[#F5F5F5]">
                        <span className="font-semibold">{tier}</span>
                        <span>{count} ({pct}%)</span>
                      </div>
                      <div className="bg-[#0D0F12] rounded-full h-2">
                        <div className={`h-2 rounded-full ${tierColors[tier] || 'bg-[#A1A1AA]'}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            {/* Top rewards */}
            <div className="rounded-2xl border border-[#292B2F] bg-[#1B1D20] overflow-hidden">
              <div className="bg-[#0D0F12] px-4 py-3 border-b border-[#292B2F]">
                <h4 className="font-semibold text-[#F5F5F5] text-sm">Top Redeemed Rewards</h4>
              </div>
              <div className="divide-y divide-[#292B2F]/60">
                {topRewards.length === 0 ? (
                  <p className="p-4 text-sm text-[#A1A1AA]">No redemptions yet.</p>
                ) : topRewards.map((r: any, i: number) => (
                  <div key={i} className="px-4 py-2.5 flex justify-between items-center text-[#F5F5F5]">
                    <span className="text-sm font-medium">{r.name}</span>
                    <span className="text-xs bg-purple-500/15 text-purple-400 border border-purple-500/30 px-2 py-0.5 rounded-full font-semibold">{r.count}x</span>
                  </div>
                ))}
              </div>
            </div>
            {/* Top customers */}
            <div className="rounded-2xl border border-[#292B2F] bg-[#1B1D20] overflow-hidden">
              <div className="bg-[#0D0F12] px-4 py-3 border-b border-[#292B2F]">
                <h4 className="font-semibold text-[#F5F5F5] text-sm">Top Loyalty Members</h4>
              </div>
              <div className="divide-y divide-[#292B2F]/60">
                {topCustomers.length === 0 ? (
                  <p className="p-4 text-sm text-[#A1A1AA]">No members yet.</p>
                ) : topCustomers.slice(0, 5).map((c: any, i: number) => (
                  <div key={i} className="px-4 py-2.5 flex justify-between items-center text-[#F5F5F5]">
                    <div>
                      <div className="text-sm font-medium">{c.name}</div>
                      <div className="text-xs text-[#A1A1AA]">{c.phone}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-bold text-purple-400">{c.pointsBalance.toLocaleString()} pts</div>
                      <div className={`text-xs font-semibold ${c.tier === 'PLATINUM' ? 'text-purple-400' :
                          c.tier === 'GOLD' ? 'text-[#E6A52E]' :
                            c.tier === 'SILVER' ? 'text-[#A1A1AA]' : 'text-amber-500'
                        }`}>{c.tier}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      );
    }

    return null;
  }

  // ─────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────
  return (
    <AdminLayout requiredRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER]}>
      <div className="p-6 space-y-6 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#F5F5F5]">Reports & Analytics</h1>
            <p className="text-[#A1A1AA] text-sm mt-0.5">Business intelligence, scheduled reports &amp; background jobs</p>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="flex gap-1 bg-[#151719] border border-[#292B2F] rounded-xl p-1 w-fit">
          {([
            { id: 'reports', label: 'Reports', icon: <FileSpreadsheet className="w-4 h-4" /> },
            { id: 'scheduled', label: 'Scheduled', icon: <Calendar className="w-4 h-4" /> },
            { id: 'jobs', label: 'Job Queue', icon: <Activity className="w-4 h-4" /> },
          ] as Array<{ id: SectionTab; label: string; icon: React.ReactNode }>).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSectionTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${sectionTab === tab.id
                  ? 'bg-[#E6A52E] text-[#08090B] shadow-sm'
                  : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
            >
              {tab.icon} {tab.label}
            </button>
          ))}
        </div>

        {/* ── REPORTS SECTION ── */}
        {sectionTab === 'reports' && (
          <div className="space-y-5">
            {/* Report type tabs */}
            <div className="flex flex-wrap gap-2">
              {reportTabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setReportTab(tab.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition-all ${reportTab === tab.id
                      ? 'bg-[#E6A52E] text-[#08090B] border-[#E6A52E]'
                      : 'bg-[#151719] text-[#A1A1AA] border-[#292B2F] hover:text-[#F5F5F5] hover:border-[#E6A52E]/40'
                    }`}
                >
                  {tab.icon} {tab.label}
                </button>
              ))}
            </div>

            {/* Date filter + actions */}
            <div className="flex flex-wrap gap-3 items-center bg-[#151719] border border-[#292B2F] rounded-2xl p-4">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-[#E6A52E]" />
                <span className="text-sm font-semibold text-[#A1A1AA]">Filter:</span>
              </div>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="bg-[#1B1D20] border border-[#292B2F] text-[#F5F5F5] rounded-xl px-3 py-1.5 text-sm focus:border-[#E6A52E] outline-none"
              />
              <span className="text-[#A1A1AA] text-sm">to</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="bg-[#1B1D20] border border-[#292B2F] text-[#F5F5F5] rounded-xl px-3 py-1.5 text-sm focus:border-[#E6A52E] outline-none"
              />
              <button
                onClick={fetchReport}
                disabled={refreshing}
                className="flex items-center gap-2 px-4 py-1.5 bg-[#E6A52E] text-[#08090B] rounded-xl text-sm font-bold hover:bg-[#F3BA49] disabled:opacity-50"
              >
                {refreshing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                Apply
              </button>
              <button
                onClick={handleExportCSV}
                className="ml-auto flex items-center gap-2 px-4 py-1.5 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-500"
              >
                <Download className="w-4 h-4" /> Export CSV
              </button>
            </div>

            {/* Report content */}
            <div className="bg-[#151719] border border-[#292B2F] rounded-2xl p-5 shadow-xl">
              {renderReportContent()}
            </div>
          </div>
        )}

        {/* ── SCHEDULED REPORTS SECTION ── */}
        {sectionTab === 'scheduled' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-[#A1A1AA]">Automatically dispatch reports via email on a recurring schedule.</p>
              {isAdmin && (
                <button
                  onClick={() => setShowNewScheduledForm(!showNewScheduledForm)}
                  className="flex items-center gap-2 px-4 py-2 bg-[#E6A52E] text-[#08090B] rounded-xl text-sm font-bold hover:bg-[#F3BA49]"
                >
                  <Plus className="w-4 h-4" />
                  {showNewScheduledForm ? 'Cancel' : 'New Schedule'}
                </button>
              )}
            </div>

            {/* Create form */}
            {showNewScheduledForm && (
              <div className="bg-[#151719] border border-[#E6A52E]/40 rounded-2xl p-5 space-y-4 shadow-xl">
                <h3 className="font-semibold text-[#E6A52E]">Create Scheduled Report</h3>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#A1A1AA] mb-1">Report Type</label>
                    <select
                      value={newScheduled.reportType}
                      onChange={(e) => setNewScheduled({ ...newScheduled, reportType: e.target.value })}
                      className="w-full bg-[#1B1D20] border border-[#292B2F] text-[#F5F5F5] rounded-xl px-3 py-2 text-sm focus:border-[#E6A52E] outline-none"
                    >
                      {['SALES', 'PROFIT', 'INVENTORY', 'TAX', 'STAFF', 'LOYALTY'].map(t => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#A1A1AA] mb-1">Frequency</label>
                    <select
                      value={newScheduled.frequency}
                      onChange={(e) => setNewScheduled({ ...newScheduled, frequency: e.target.value })}
                      className="w-full bg-[#1B1D20] border border-[#292B2F] text-[#F5F5F5] rounded-xl px-3 py-2 text-sm focus:border-[#E6A52E] outline-none"
                    >
                      <option value="DAILY">Daily (6 AM)</option>
                      <option value="WEEKLY">Weekly</option>
                      <option value="MONTHLY">Monthly</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#A1A1AA] mb-1">Format</label>
                    <select
                      value={newScheduled.format}
                      onChange={(e) => setNewScheduled({ ...newScheduled, format: e.target.value })}
                      className="w-full bg-[#1B1D20] border border-[#292B2F] text-[#F5F5F5] rounded-xl px-3 py-2 text-sm focus:border-[#E6A52E] outline-none"
                    >
                      <option value="CSV">CSV</option>
                      <option value="PDF">PDF</option>
                    </select>
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-xs font-semibold text-[#A1A1AA] mb-1">Recipients (comma-separated emails)</label>
                    <input
                      type="text"
                      value={newScheduled.recipients}
                      onChange={(e) => setNewScheduled({ ...newScheduled, recipients: e.target.value })}
                      placeholder="manager@restaurant.com, owner@restaurant.com"
                      className="w-full bg-[#1B1D20] border border-[#292B2F] text-[#F5F5F5] rounded-xl px-3 py-2 text-sm focus:border-[#E6A52E] outline-none"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setShowNewScheduledForm(false)}
                    className="px-4 py-2 border border-[#292B2F] rounded-xl text-sm text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#1B1D20]"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleCreateScheduled}
                    disabled={scheduledSaving}
                    className="flex items-center gap-2 px-4 py-2 bg-[#E6A52E] text-[#08090B] rounded-xl text-sm font-bold hover:bg-[#F3BA49] disabled:opacity-50"
                  >
                    {scheduledSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    Create Schedule
                  </button>
                </div>
              </div>
            )}

            {/* Scheduled reports list */}
            {scheduledLoading ? (
              <div className="flex justify-center py-12 text-[#A1A1AA]">
                <Loader2 className="w-6 h-6 animate-spin text-[#E6A52E]" />
              </div>
            ) : scheduledReports.length === 0 ? (
              <div className="text-center py-16 text-[#A1A1AA]">
                <Calendar className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p className="text-sm">No scheduled reports configured yet.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {scheduledReports.map((sr) => (
                  <div key={sr.id} className={`bg-[#151719] border rounded-2xl p-4 ${sr.isActive ? 'border-[#292B2F]' : 'border-[#292B2F] opacity-60'}`}>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className={`w-2 h-2 rounded-full mt-2 ${sr.isActive ? 'bg-emerald-500' : 'bg-[#A1A1AA]'}`} />
                        <div>
                          <div className="font-semibold text-[#F5F5F5]">{sr.reportType} Report</div>
                          <div className="text-sm text-[#A1A1AA]">
                            {sr.frequency} · {sr.format} · {sr.recipients.length} recipient{sr.recipients.length !== 1 ? 's' : ''}
                          </div>
                          <div className="text-xs text-[#A1A1AA]/80 mt-1">
                            <Mail className="w-3 h-3 inline mr-1 text-[#E6A52E]" />
                            {sr.recipients.join(', ')}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-xs text-[#A1A1AA] text-right">
                          {sr.lastRunAt && <div>Last: {new Date(sr.lastRunAt).toLocaleDateString()}</div>}
                          {sr.nextRunAt && <div>Next: {new Date(sr.nextRunAt).toLocaleDateString()}</div>}
                        </div>
                        {isAdmin && (
                          <>
                            <button
                              onClick={() => handleRunNow(sr.id)}
                              title="Run Now"
                              className="p-1.5 bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 rounded-lg border border-emerald-500/30"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleToggleScheduled(sr.id, sr.isActive)}
                              title={sr.isActive ? 'Pause' : 'Activate'}
                              className={`p-1.5 rounded-lg border ${sr.isActive ? 'bg-[#E6A52E]/15 text-[#E6A52E] border-[#E6A52E]/30' : 'bg-[#1B1D20] text-[#A1A1AA] border-[#292B2F]'}`}
                            >
                              {sr.isActive ? <AlertCircle className="w-3.5 h-3.5" /> : <CheckCircle className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              onClick={() => handleDeleteScheduled(sr.id)}
                              title="Delete"
                              className="p-1.5 bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 rounded-lg border border-rose-500/30"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── JOB QUEUE SECTION ── */}
        {sectionTab === 'jobs' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <p className="text-sm text-[#A1A1AA]">Monitor background job execution, retry failures, and purge old logs.</p>
              <div className="flex gap-2">
                <button
                  onClick={fetchJobStats}
                  disabled={jobsLoading}
                  className="flex items-center gap-2 px-3 py-1.5 border border-[#292B2F] bg-[#151719] rounded-xl text-sm text-[#F5F5F5] hover:bg-[#1B1D20] disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${jobsLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                {isAdmin && (
                  <button
                    onClick={handlePurgeJobs}
                    className="flex items-center gap-2 px-3 py-1.5 bg-rose-500/15 text-rose-400 border border-rose-500/30 rounded-xl text-sm hover:bg-rose-500/25"
                  >
                    <Trash2 className="w-4 h-4" /> Purge Old Jobs
                  </button>
                )}
              </div>
            </div>

            {jobsLoading && !jobStats ? (
              <div className="flex justify-center py-12 text-[#A1A1AA]">
                <Loader2 className="w-6 h-6 animate-spin text-[#E6A52E]" />
              </div>
            ) : jobStats ? (
              <>
                {/* Stats */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <StatCard label="Pending" value={jobStats.pending} color="amber" />
                  <StatCard label="Running" value={jobStats.running} color="gold" />
                  <StatCard label="Completed" value={jobStats.completed} color="green" />
                  <StatCard label="Failed" value={jobStats.failed} color="rose" />
                </div>

                {/* Recent jobs table */}
                <div className="bg-[#151719] border border-[#292B2F] rounded-2xl overflow-hidden shadow-xl">
                  <div className="bg-[#0D0F12] px-4 py-3 border-b border-[#292B2F] flex justify-between items-center">
                    <h4 className="font-semibold text-[#F5F5F5] text-sm">Recent Jobs (last 20)</h4>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-[#F5F5F5]">
                      <thead className="border-b border-[#292B2F]">
                        <tr>
                          {['Job Type', 'Status', 'Retries', 'Scheduled', 'Completed', 'Error', 'Actions'].map(h => (
                            <th key={h} className="text-left px-3 py-2.5 text-xs font-semibold text-[#A1A1AA]">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {jobStats.recentJobs.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="text-center py-10 text-[#A1A1AA]">No jobs in queue.</td>
                          </tr>
                        ) : (jobStats.recentJobs as BackgroundJob[]).map((job) => (
                          <tr key={job.id} className="border-b border-[#292B2F]/60 hover:bg-[#1B1D20]">
                            <td className="px-3 py-2.5">
                              <span className="font-mono text-xs bg-[#1B1D20] border border-[#292B2F] text-[#E6A52E] px-2 py-0.5 rounded">{job.jobType}</span>
                            </td>
                            <td className="px-3 py-2.5"><JobStatusBadge status={job.status} /></td>
                            <td className="px-3 py-2.5 text-center text-xs">{job.retries}/{job.maxRetries}</td>
                            <td className="px-3 py-2.5 text-xs text-[#A1A1AA]">{new Date(job.scheduledFor).toLocaleTimeString()}</td>
                            <td className="px-3 py-2.5 text-xs text-[#A1A1AA]">
                              {job.completedAt ? new Date(job.completedAt).toLocaleTimeString() : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-xs text-rose-400 max-w-xs truncate">
                              {job.error || '—'}
                            </td>
                            <td className="px-3 py-2.5">
                              {job.status === 'FAILED' && isAdmin && (
                                <button
                                  onClick={() => handleRetryJob(job.id)}
                                  title="Retry"
                                  className="p-1.5 bg-[#E6A52E]/15 text-[#E6A52E] hover:bg-[#E6A52E]/25 rounded-lg border border-[#E6A52E]/30"
                                >
                                  <RotateCw className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : null}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
