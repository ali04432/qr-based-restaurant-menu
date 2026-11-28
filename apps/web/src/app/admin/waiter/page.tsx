'use client';

import React, { useState, useEffect } from 'react';
import {
  ConciergeBell,
  CheckCircle2,
  Clock,
  UtensilsCrossed,
  Layers,
  Sparkles,
  RefreshCw,
  UserCheck,
  DollarSign,
  AlertCircle,
} from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { adminService } from '../../../services/admin.service';
import { useAuthContext } from '../../../context/AuthContext';
import { useSocket } from '../../../hooks/useSocket';
import { UserRole } from '@qr-menu/shared';

export default function WaiterPanelPage() {
  const { user, token } = useAuthContext();
  const restaurantId = user?.restaurantId || '1';

  const [readyOrders, setReadyOrders] = useState<any[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const { on } = useSocket({
    restaurantId,
    token: token || undefined,
  });

  // Subscribe to live order status events
  useEffect(() => {
    const unsub = on<any>('order.statusUpdated', (updated) => {
      if (updated.status === 'READY') {
        setReadyOrders((prev) => {
          if (prev.some((o) => o.id === updated.id)) return prev;
          return [updated, ...prev];
        });
      } else if (['SERVED', 'COMPLETED', 'CANCELLED'].includes(updated.status)) {
        setReadyOrders((prev) => prev.filter((o) => o.id !== updated.id));
      }
    });
    return unsub;
  }, [on]);

  const fetchData = async () => {
    if (!token) return;
    try {
      setRefreshing(true);
      const [ordersData, tablesData] = await Promise.all([
        adminService.getReadyOrders(restaurantId, token),
        adminService.getWaiterTables(restaurantId, token),
      ]);
      setReadyOrders(ordersData || []);
      setTables(tablesData || []);
    } catch (err) {
      console.warn('[WaiterPanel] Error fetching waiter data', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [restaurantId, token]);

  const handleMarkServed = async (orderId: string) => {
    if (!token) return;
    try {
      await adminService.serveOrder(orderId, token);
      setReadyOrders((prev) => prev.filter((o) => o.id !== orderId));
    } catch (err) {
      console.error('[WaiterPanel] Failed to mark served', err);
    }
  };

  const handleOpenTable = async (tableId: string) => {
    if (!token) return;
    try {
      await adminService.openTable(tableId, token);
      setTables((prev) =>
        prev.map((t) => (t.id === tableId ? { ...t, status: 'OCCUPIED' } : t))
      );
    } catch (err) {
      console.error('[WaiterPanel] Failed to open table', err);
    }
  };

  const handleClearTable = async (tableId: string) => {
    if (!token) return;
    try {
      await adminService.updateTable(tableId, { isActive: true } as any, token);
      setTables((prev) =>
        prev.map((t) => (t.id === tableId ? { ...t, status: 'AVAILABLE', activeOrderCount: 0, currentBill: 0 } : t))
      );
    } catch (err) {
      console.error('[WaiterPanel] Failed to clear table', err);
    }
  };

  return (
    <AdminLayout
      title="Waiter Operations Panel"
      subtitle="Floor Matrix, Table Seating & Ready-to-Serve Delivery"
      requiredRoles={[
        UserRole.SUPER_ADMIN,
        UserRole.ADMIN,
        UserRole.MANAGER,
        UserRole.WAITER,
        UserRole.CASHIER,
      ]}
      onRefresh={fetchData}
      isRefreshing={refreshing}
    >
      {/* Ready to Serve Orders Banner / Queue */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <ConciergeBell className="w-5 h-5 text-[#E6A52E]" />
            <h2 className="text-sm font-bold text-[#F5F5F5] uppercase tracking-wider">
              Ready for Table Delivery ({readyOrders.length})
            </h2>
          </div>
          {readyOrders.length > 0 && (
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E6A52E]/15 text-[#E6A52E] border border-[#E6A52E]/30">
              Deliver hot dishes to guests
            </span>
          )}
        </div>

        {readyOrders.length === 0 ? (
          <div className="bg-[#151719] rounded-2xl border border-[#292B2F] p-6 text-center shadow-xl">
            <p className="text-xs text-[#A1A1AA]">
              No orders waiting in the pass. When kitchen marks an order READY, it will appear here immediately.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {readyOrders.map((ord) => (
              <div
                key={ord.id}
                className="bg-[#151719] rounded-2xl border-2 border-[#E6A52E]/70 shadow-xl p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between pb-2 border-b border-[#292B2F]">
                    <span className="font-mono font-bold text-[#F5F5F5]">{ord.orderNumber}</span>
                    <span className="px-2 py-0.5 rounded-lg font-black text-xs bg-[#E6A52E]/15 text-[#E6A52E] border border-[#E6A52E]/30">
                      Table {ord.table?.tableNumber || ord.tableNumber || ord.tableId?.replace(/^t-/, '') || '01'}
                    </span>
                  </div>

                  <div className="py-3 space-y-1.5 text-xs">
                    {ord.items?.map((item: any) => (
                      <div key={item.id} className="space-y-0.5">
                        <div className="flex justify-between font-semibold text-[#F5F5F5]">
                          <span>
                            <strong className="text-[#E6A52E]">{item.quantity}x </strong>
                            {item.name}
                          </span>
                        </div>
                        {item.specialInstructions && (
                          <div className="text-[10px] text-amber-300/90 italic pl-5">
                            {item.specialInstructions}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleMarkServed(ord.id)}
                  className="w-full mt-2 py-2 px-3 bg-[#E6A52E] hover:bg-[#F3BA49] text-[#08090B] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-xs"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Delivered to Table (Mark SERVED)</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Table Floor Plan Matrix */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-[#F5F5F5] uppercase tracking-wider">
            Restaurant Floor & Table Status ({tables.length} Tables)
          </h2>
          <div className="flex items-center gap-3 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-emerald-400">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              Available
            </span>
            <span className="flex items-center gap-1.5 font-medium text-[#E6A52E]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#E6A52E]" />
              Occupied
            </span>
            <span className="flex items-center gap-1.5 font-medium text-[#A1A1AA]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#A1A1AA]" />
              Dirty / Reset
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {tables.map((table) => {
            const isOccupied = table.status === 'OCCUPIED' || table.activeOrderCount > 0;
            const isAvailable = table.status === 'AVAILABLE' && !isOccupied;

            return (
              <div
                key={table.id}
                className={`bg-[#151719] rounded-2xl border p-4 shadow-xl flex flex-col justify-between transition ${
                  isOccupied
                    ? 'border-[#E6A52E]/60 bg-[#E6A52E]/5'
                    : isAvailable
                    ? 'border-[#292B2F] hover:border-emerald-500/50'
                    : 'border-[#292B2F] bg-[#1B1D20]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-base font-black text-[#F5F5F5] font-mono">
                      Table {table.tableNumber}
                    </span>
                    <span
                      className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                        isOccupied
                          ? 'bg-[#E6A52E]/15 text-[#E6A52E] border border-[#E6A52E]/30'
                          : isAvailable
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : 'bg-[#1B1D20] text-[#A1A1AA] border border-[#292B2F]'
                      }`}
                    >
                      {table.status}
                    </span>
                  </div>

                  <div className="mt-2 text-[11px] text-[#A1A1AA] space-y-0.5">
                    <p>Capacity: {table.capacity || 4} Guests</p>
                    {isOccupied ? (
                      <p className="font-semibold text-[#F5F5F5]">
                        Bill: Rs. {table.currentBill?.toLocaleString() || '0'} ({table.activeOrderCount || 1} ord)
                      </p>
                    ) : (
                      <p className="text-emerald-400 font-medium">Ready for guests</p>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-2 border-t border-[#292B2F]">
                  {isAvailable ? (
                    <button
                      type="button"
                      onClick={() => handleOpenTable(table.id)}
                      className="w-full py-1.5 px-2 rounded-xl bg-[#E6A52E] hover:bg-[#F3BA49] text-[#08090B] text-[11px] font-bold transition"
                    >
                      Seat Guests
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleClearTable(table.id)}
                      className="w-full py-1.5 px-2 rounded-xl bg-[#1B1D20] hover:bg-[#292B2F] text-[#F5F5F5] border border-[#292B2F] text-[11px] font-bold transition"
                    >
                      Clear & Reset
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AdminLayout>
  );
}
