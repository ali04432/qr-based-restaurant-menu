'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthContext } from '../../context/AuthContext';
import { AdminSidebar } from './AdminSidebar';
import { AdminHeader } from './AdminHeader';
import { BranchProvider } from '../../context/BranchContext';
import { UserRole } from '@qr-menu/shared';
import { ShieldAlert, Loader2 } from 'lucide-react';

interface AdminLayoutProps {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  requiredRoles?: UserRole[];
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

export function AdminLayout({
  children,
  title,
  subtitle,
  requiredRoles,
  onRefresh,
  isRefreshing,
}: AdminLayoutProps) {
  const router = useRouter();
  const { user, isAuthenticated, isLoading } = useAuthContext();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/admin/login');
    }
  }, [isLoading, isAuthenticated, router]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#08090B] flex flex-col items-center justify-center text-[#A1A1AA] gap-3">
        <img
          src="/images/tabletap-logo.png"
          alt="TableTap"
          className="h-10 w-auto object-contain mb-1"
        />
        <Loader2 className="w-6 h-6 animate-spin text-[#E6A52E]" />
        <span className="text-xs font-semibold uppercase tracking-wider">Loading TableTap OS...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  // Role verification check
  const userRole = (user?.role as UserRole) || UserRole.WAITER;
  if (requiredRoles && requiredRoles.length > 0 && !requiredRoles.includes(userRole)) {
    return (
      <div className="min-h-screen bg-[#08090B] text-[#F5F5F5] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#151719] border border-[#292B2F] rounded-2xl p-6 text-center shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto mb-3">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-[#F5F5F5] tracking-tight">Access Restricted</h2>
          <p className="text-xs text-[#A1A1AA] mt-1 mb-4">
            Your role (<strong className="text-[#E6A52E]">{userRole}</strong>) is not authorized to access this section.
          </p>
          <button
            type="button"
            onClick={() => {
              switch (userRole) {
                case UserRole.CHEF:
                  router.push('/kds');
                  break;
                case UserRole.WAITER:
                  router.push('/admin/waiter');
                  break;
                case UserRole.CASHIER:
                  router.push('/admin/payments');
                  break;
                case UserRole.SUPER_ADMIN:
                  router.push('/admin/super-admin');
                  break;
                default:
                  router.push('/admin');
                  break;
              }
            }}
            className="w-full py-2.5 px-4 bg-[#E6A52E] hover:bg-[#F3BA49] text-[#08090B] rounded-xl text-xs font-bold transition shadow-md"
          >
            Return to Authorized Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <BranchProvider>
      <div className="min-h-screen bg-[#08090B] text-[#F5F5F5] flex overflow-x-hidden selection:bg-[#E6A52E]/30 selection:text-[#F3BA49]">
        {/* Sidebar */}
        <AdminSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

        {/* Main Panel */}
        <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
          <AdminHeader
            title={title}
            subtitle={subtitle}
            onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
            onRefresh={onRefresh}
            isRefreshing={isRefreshing}
          />

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
            {children}
          </main>
        </div>
      </div>
    </BranchProvider>
  );
}
