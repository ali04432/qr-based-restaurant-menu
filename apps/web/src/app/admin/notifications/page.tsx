'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  ShoppingBag,
  Package,
  CreditCard,
  MessageSquare,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  CheckCheck,
} from 'lucide-react';
import Link from 'next/link';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { adminService } from '../../../services/admin.service';
import { useAuthContext } from '../../../context/AuthContext';
import { AdminNotification, NotificationType, UserRole } from '@qr-menu/shared';

// Map each notification type to an icon and colour scheme
const TYPE_CONFIG: Record<
  NotificationType,
  { icon: React.ComponentType<{ className?: string }>; bg: string; text: string; border: string }
> = {
  ORDER: {
    icon: ShoppingBag,
    bg: 'bg-[#E6A52E]/15',
    text: 'text-[#E6A52E]',
    border: 'border-[#E6A52E]/30',
  },
  STOCK: {
    icon: Package,
    bg: 'bg-amber-500/15',
    text: 'text-amber-400',
    border: 'border-amber-500/30',
  },
  PAYMENT: {
    icon: CreditCard,
    bg: 'bg-emerald-500/15',
    text: 'text-emerald-400',
    border: 'border-emerald-500/30',
  },
  FEEDBACK: {
    icon: MessageSquare,
    bg: 'bg-purple-500/15',
    text: 'text-purple-400',
    border: 'border-purple-500/30',
  },
  SYSTEM: {
    icon: AlertCircle,
    bg: 'bg-[#1B1D20]',
    text: 'text-[#A1A1AA]',
    border: 'border-[#292B2F]',
  }
};

const TYPE_FILTERS: { value: NotificationType | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'ORDER', label: 'Orders' },
  { value: 'STOCK', label: 'Stock' },
  { value: 'PAYMENT', label: 'Payments' },
  { value: 'FEEDBACK', label: 'Feedback' },
  { value: 'SYSTEM', label: 'System' },
];

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export default function AdminNotificationsPage() {
  const { user, token } = useAuthContext();
  const restaurantId = user?.restaurantId || '1';

  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [typeFilter, setTypeFilter] = useState<NotificationType | 'ALL'>('ALL');
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const [markingAllRead, setMarkingAllRead] = useState(false);

  const fetchNotifications = useCallback(async () => {
    if (!token) return;
    try {
      setRefreshing(true);
      const data = await adminService.getNotifications(restaurantId, token);
      setNotifications(data || []);
    } catch (err) {
      console.warn('[AdminNotifications] Failed to fetch notifications', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [restaurantId, token]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  const handleMarkRead = async (id: string) => {
    if (!token) return;
    // Optimistic update
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    try {
      await adminService.markNotificationRead(id, token);
    } catch (err) {
      // Revert on failure
      console.warn('[AdminNotifications] Failed to mark as read', err);
      fetchNotifications();
    }
  };

  const handleMarkAllRead = async () => {
    if (!token) return;
    setMarkingAllRead(true);
    // Optimistic update
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    try {
      await adminService.markAllNotificationsRead(token);
    } catch (err) {
      console.warn('[AdminNotifications] Failed to mark all read', err);
      fetchNotifications();
    } finally {
      setMarkingAllRead(false);
    }
  };

  // Derived counts
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const filtered = notifications.filter((n) => {
    const matchesType = typeFilter === 'ALL' || n.type === typeFilter;
    const matchesRead = !showUnreadOnly || !n.isRead;
    return matchesType && matchesRead;
  });

  return (
    <AdminLayout
      title="Notifications"
      subtitle="Operational Alerts, Order Updates & System Messages"
      requiredRoles={[
        UserRole.SUPER_ADMIN,
        UserRole.ADMIN,
        UserRole.MANAGER,
        UserRole.CHEF,
        UserRole.WAITER,
        UserRole.CASHIER,
      ]}
      onRefresh={fetchNotifications}
      isRefreshing={refreshing}
    >
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <RefreshCw className="w-6 h-6 animate-spin text-[#E6A52E]" />
        </div>
      ) : (
        <div className="space-y-5">
          {/* ── Summary Row ── */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-[#151719] border border-[#292B2F] rounded-2xl px-4 py-4 shadow-xl">
              <p className="text-xs text-[#A1A1AA] font-medium">Total</p>
              <p className="text-2xl font-bold text-[#F5F5F5] mt-0.5">{notifications.length}</p>
            </div>
            <div className="bg-[#151719] border border-[#292B2F] rounded-2xl px-4 py-4 shadow-xl">
              <p className="text-xs text-[#A1A1AA] font-medium">Unread</p>
              <p className="text-2xl font-bold text-rose-400 mt-0.5">{unreadCount}</p>
            </div>
            <div className="bg-[#151719] border border-[#292B2F] rounded-2xl px-4 py-4 shadow-xl">
              <p className="text-xs text-[#A1A1AA] font-medium">Read</p>
              <p className="text-2xl font-bold text-[#A1A1AA] mt-0.5">
                {notifications.length - unreadCount}
              </p>
            </div>
            <div className="bg-[#151719] border border-[#292B2F] rounded-2xl px-4 py-4 shadow-xl">
              <p className="text-xs text-[#A1A1AA] font-medium">Filtered</p>
              <p className="text-2xl font-bold text-[#E6A52E] mt-0.5">{filtered.length}</p>
            </div>
          </div>

          {/* ── Filter Toolbar ── */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            {/* Type Filter Tabs */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {TYPE_FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => setTypeFilter(f.value)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    typeFilter === f.value
                      ? 'bg-[#E6A52E] text-[#08090B] font-bold'
                      : 'bg-[#151719] border border-[#292B2F] text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#1B1D20]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Right actions */}
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-[#A1A1AA] font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showUnreadOnly}
                  onChange={(e) => setShowUnreadOnly(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-[#292B2F] accent-[#E6A52E]"
                />
                Unread only
              </label>

              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={markingAllRead}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#E6A52E] text-[#08090B] text-xs font-bold rounded-xl hover:bg-[#F3BA49] disabled:opacity-50 transition"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  {markingAllRead ? 'Marking...' : 'Mark All Read'}
                </button>
              )}
            </div>
          </div>

          {/* ── Notifications Feed ── */}
          <div className="bg-[#151719] border border-[#292B2F] rounded-2xl overflow-hidden shadow-xl">
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-[#A1A1AA]">
                <BellOff className="w-8 h-8 mb-2 opacity-50" />
                <p className="text-sm font-medium text-[#F5F5F5]">No notifications</p>
                <p className="text-xs mt-1">
                  {showUnreadOnly
                    ? 'All notifications are read.'
                    : "You're all caught up."}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#292B2F]/60">
                {filtered.map((n) => {
                  const cfg = TYPE_CONFIG[n.type as NotificationType] || TYPE_CONFIG.SYSTEM;
                  const Icon = cfg.icon;

                  return (
                    <li
                      key={n.id}
                      className={`flex items-start gap-4 px-5 py-4 transition-colors ${
                        n.isRead ? 'bg-[#151719] hover:bg-[#1B1D20]' : 'bg-[#1B1D20]/80 hover:bg-[#1B1D20]'
                      }`}
                    >
                      {/* Type icon */}
                      <div
                        className={`mt-0.5 shrink-0 w-9 h-9 rounded-xl border flex items-center justify-center ${cfg.bg} ${cfg.border}`}
                      >
                        <Icon className={`w-4 h-4 ${cfg.text}`} />
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <p
                              className={`text-xs font-semibold leading-snug ${
                                n.isRead ? 'text-[#A1A1AA]' : 'text-[#F5F5F5]'
                              }`}
                            >
                              {!n.isRead && (
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#E6A52E] mr-1.5 mb-0.5 align-middle" />
                              )}
                              {n.title}
                            </p>
                            <p
                              className={`text-xs mt-0.5 leading-relaxed ${
                                n.isRead ? 'text-[#A1A1AA]/70' : 'text-[#A1A1AA]'
                              }`}
                            >
                              {n.message}
                            </p>
                          </div>

                          {/* Timestamp + unread dot */}
                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <span className="text-[10px] text-[#A1A1AA] whitespace-nowrap">
                              {timeAgo(n.createdAt)}
                            </span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border uppercase tracking-wide ${cfg.bg} ${cfg.text} ${cfg.border}`}
                            >
                              {n.type}
                            </span>
                          </div>
                        </div>

                        {/* Action row */}
                        <div className="flex items-center gap-3 mt-2">
                          {n.link && (
                            <Link
                              href={n.link}
                              className="flex items-center gap-1 text-[11px] text-[#E6A52E] hover:text-[#F3BA49] font-medium transition"
                            >
                              <ExternalLink className="w-3 h-3" />
                              View
                            </Link>
                          )}
                          {!n.isRead && (
                            <button
                              type="button"
                              onClick={() => handleMarkRead(n.id)}
                              className="flex items-center gap-1 text-[11px] text-[#A1A1AA] hover:text-emerald-400 font-medium transition"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Mark read
                            </button>
                          )}
                          {n.isRead && (
                            <span className="flex items-center gap-1 text-[11px] text-[#A1A1AA]/50">
                              <CheckCircle2 className="w-3 h-3" />
                              Read
                            </span>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* ── Footer hint ── */}
          <p className="text-xs text-[#A1A1AA] text-center">
            Showing {filtered.length} of {notifications.length} notifications.
            New alerts appear automatically when orders, payments, or inventory events occur.
          </p>
        </div>
      )}
    </AdminLayout>
  );
}
