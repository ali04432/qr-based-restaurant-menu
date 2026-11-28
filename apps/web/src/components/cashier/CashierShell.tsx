'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { CashierSidebar } from './CashierSidebar';
import { CashierHeader } from './CashierHeader';
import { OperationalAiAssistant } from '../phase5/OperationalAiAssistant';
import { RealtimeActivityBar } from '../phase5/RealtimeActivityBar';
import { useAuthContext } from '../../context/AuthContext';
import { useSocket } from '../../hooks/useSocket';
import { UserRole } from '@qr-menu/shared';
import { ShieldAlert, Loader2 } from 'lucide-react';

interface CashierShellProps {
  title: string;
  subtitle: string;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

export function CashierShell({
  title,
  subtitle,
  onRefresh,
  isRefreshing = false,
  headerAction,
  children,
}: CashierShellProps) {
  const router = useRouter();
  const { user, token, isAuthenticated, isLoading } = useAuthContext();
  const restaurantId = user?.restaurantId || '1';
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/admin/login?redirect=/cashier');
    }
  }, [isLoading, isAuthenticated, router]);

  const { isConnected } = useSocket({
    restaurantId,
    token: token || undefined,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#08090B] flex flex-col items-center justify-center text-[#A1A1AA] gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-[#F5B342]" />
        <span className="text-xs font-semibold uppercase tracking-wider">Loading Cashier Terminal...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  const userRole = (user?.role as UserRole) || UserRole.WAITER;
  const allowedRoles = [UserRole.CASHIER, UserRole.MANAGER, UserRole.ADMIN, UserRole.SUPER_ADMIN];
  if (!allowedRoles.includes(userRole)) {
    return (
      <div className="min-h-screen bg-[#08090B] text-[#F8FAFC] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#15171A] border border-[#25282D] rounded-2xl p-6 text-center shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto mb-3">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-white tracking-tight">Access Restricted</h2>
          <p className="text-xs text-[#A1A1AA] mt-1 mb-4">
            Your role (<strong className="text-[#F5B342]">{userRole}</strong>) is not authorized to access Cashier POS Billing.
          </p>
          <button
            type="button"
            onClick={() => {
              if (userRole === UserRole.CHEF) router.push('/kds');
              else if (userRole === UserRole.WAITER) router.push('/admin/waiter');
              else router.push('/admin');
            }}
            className="w-full py-2.5 px-4 bg-[#F5B342] hover:bg-[#D6A84F] text-[#08090B] rounded-xl text-xs font-bold transition shadow-md"
          >
            Return to Authorized Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen text-[#F8FAFC] flex font-sans selection:bg-[#F5B342] selection:text-[#08090B] relative"
      style={{
        background:
          'radial-gradient(720px 260px at 92% 0%, rgba(245,179,66,0.10), transparent 70%), #08090B',
      }}
    >
      {/* 232px Sidebar */}
      <CashierSidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 box-border p-[20px_16px] sm:p-[24px_28px] pb-16 flex flex-col gap-[20px]">
        {/* Unified Header */}
        <CashierHeader
          title={title}
          subtitle={subtitle}
          onRefresh={onRefresh}
          isRefreshing={isRefreshing}
          isConnected={isConnected}
          onToggleAi={() => setAiOpen(!aiOpen)}
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
          headerAction={headerAction}
        />

        {/* Page Content Body */}
        <div className="flex-1 flex flex-col gap-[20px]">
          {children}
        </div>
      </main>

      {/* Floating Operational AI Assistant Modal */}
      <OperationalAiAssistant
        role="CASHIER"
        token={token}
        isOpen={aiOpen}
        onClose={() => setAiOpen(false)}
      />

      {/* Real-time Activity Bar */}
      <RealtimeActivityBar />
    </div>
  );
}
