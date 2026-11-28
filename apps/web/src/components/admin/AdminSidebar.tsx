'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  ShoppingBag,
  ChefHat,
  ConciergeBell,
  Grid,
  QrCode,
  UtensilsCrossed,
  Layers,
  Boxes,
  Users,
  CreditCard,
  TrendingUp,
  FileSpreadsheet,
  MessageSquare,
  Tag,
  Bot,
  Bell,
  Gift,
  Calendar,
  Plug,
  Settings,
  Store,
  Crown,
  Shield,
  ShieldAlert,
  ChevronRight,
  LogOut,
  X,
  UserCheck,
  Box,
} from 'lucide-react';
import { useAuthContext } from '../../context/AuthContext';
import { UserRole } from '@qr-menu/shared';

interface AdminSidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  allowedRoles?: UserRole[];
  badge?: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    name: 'Overview',
    href: '/admin',
    icon: LayoutDashboard,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER],
  },
  {
    name: 'Orders',
    href: '/admin/orders',
    icon: ShoppingBag,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER, UserRole.CHEF, UserRole.WAITER, UserRole.CASHIER],
  },
  {
    name: 'Kitchen Display',
    href: '/kds',
    icon: ChefHat,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER, UserRole.CHEF],
  },
  {
    name: 'Waiter Panel',
    href: '/admin/waiter',
    icon: ConciergeBell,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER, UserRole.WAITER, UserRole.CASHIER],
  },
  {
    name: 'Tables & QR',
    href: '/admin/tables',
    icon: QrCode,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER, UserRole.WAITER],
  },
  {
    name: 'Menu Items',
    href: '/admin/menu',
    icon: UtensilsCrossed,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER, UserRole.CHEF],
  },
  {
    name: 'Categories',
    href: '/admin/categories',
    icon: Layers,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER],
  },
  {
    name: 'Inventory',
    href: '/admin/inventory',
    icon: Boxes,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER, UserRole.CHEF],
  },
  {
    name: 'Staff & Payroll',
    href: '/admin/staff',
    icon: Users,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER],
  },
  {
    name: 'Payments',
    href: '/admin/payments',
    icon: CreditCard,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER, UserRole.CASHIER, UserRole.WAITER],
  },
  {
    name: 'Analytics & Profit',
    href: '/admin/analytics',
    icon: TrendingUp,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER],
  },
  {
    name: 'Reports & Export',
    href: '/admin/reports',
    icon: FileSpreadsheet,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER],
  },
  {
    name: 'Customer Feedback',
    href: '/admin/feedback',
    icon: MessageSquare,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER],
  },
  {
    name: 'Customers & History',
    href: '/admin/customers',
    icon: UserCheck,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER],
  },
  {
    name: 'Promotions',
    href: '/admin/promotions',
    icon: Tag,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER],
  },
  {
    name: 'AI Business Assistant',
    href: '/admin/ai',
    icon: Bot,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER],
  },
  {
    name: 'AR / 3D Assets',
    href: '/admin/ar',
    icon: Box,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER],
  },
  {
    name: 'Events',
    href: '/admin/events',
    icon: Calendar,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER],
  },
  {
    name: 'Notifications',
    href: '/admin/notifications',
    icon: Bell,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER, UserRole.CHEF, UserRole.WAITER, UserRole.CASHIER],
  },
  {
    name: 'Loyalty & Rewards',
    href: '/admin/loyalty',
    icon: Gift,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER],
  },
  {
    name: 'Hardware & Integrations',
    href: '/admin/integrations',
    icon: Plug,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN],
  },
  {
    name: 'Branches & Locations',
    href: '/admin/branches',
    icon: Store,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN],
  },
  {
    name: 'Plan & Billing',
    href: '/admin/subscription',
    icon: Crown,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN],
  },
  {
    name: 'Platform Super Admin',
    href: '/admin/super-admin',
    icon: Shield,
    allowedRoles: [UserRole.SUPER_ADMIN],
    badge: 'SUPER',
  },
  {
    name: 'Audit & Security',
    href: '/admin/audit',
    icon: ShieldAlert,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER],
  },
  {
    name: 'Settings',
    href: '/admin/settings',
    icon: Settings,
    allowedRoles: [UserRole.SUPER_ADMIN, UserRole.ADMIN],
  },
];


export function AdminSidebar({ isOpen, onClose }: AdminSidebarProps) {
  const pathname = usePathname();
  const { user, logout } = useAuthContext();

  const userRole = (user?.role as UserRole) || UserRole.ADMIN;

  const filteredNav = NAV_ITEMS.filter((item) => {
    if (!item.allowedRoles) return true;
    return item.allowedRoles.includes(userRole);
  });

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-xs z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar Shell */}
      <aside
        className={`fixed top-0 left-0 bottom-0 w-64 bg-[#0D0F12] border-r border-[#292B2F] z-50 flex flex-col transition-transform duration-200 ease-in-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="h-20 flex items-center justify-between px-5 border-b border-[#292B2F] bg-[#08090B]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#E6A52E] to-[#D6A84F] flex items-center justify-center text-[#08090B] font-black shadow-md shadow-[#E6A52E]/20">
              <Crown className="w-5 h-5 text-[#08090B]" />
            </div>
            <div>
              <span className="font-bold text-sm tracking-tight text-[#F5F5F5] block">
                Silver Sapoon
              </span>
              <span className="text-[10px] font-semibold text-[#E6A52E] block tracking-wide">
                Good Food &middot; Good Mood
              </span>
            </div>
          </div>

          {onClose && (
            <button
              onClick={onClose}
              className="lg:hidden p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#1B1D20] transition"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* User Role Indicator */}
        <div className="px-5 py-3 bg-[#151719]/60 border-b border-[#292B2F] flex items-center justify-between">
          <div className="truncate pr-2">
            <p className="text-xs font-semibold text-[#F5F5F5] truncate">{user?.name || 'Staff User'}</p>
            <p className="text-[10px] font-mono text-[#A1A1AA] truncate">{user?.email || 'staff@restaurant.com'}</p>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#E6A52E]/15 text-[#E6A52E] border border-[#E6A52E]/30 uppercase tracking-wider shrink-0">
            {userRole}
          </span>
        </div>

        {/* Navigation List */}
        <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-0.5 scrollbar-thin scrollbar-thumb-[#292B2F]">
          <div className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
            Management Navigation
          </div>

          {filteredNav.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === '/admin'
                ? pathname === '/admin'
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition group ${
                  isActive
                    ? 'bg-[#151719] text-[#F5F5F5] font-bold border-l-2 border-[#E6A52E] pl-2.5 shadow-sm'
                    : 'text-[#A1A1AA] hover:bg-[#151719]/70 hover:text-[#F5F5F5]'
                }`}
              >
                <div className="flex items-center gap-3 truncate">
                  <Icon
                    className={`w-4 h-4 shrink-0 transition ${
                      isActive ? 'text-[#E6A52E]' : 'text-[#A1A1AA] group-hover:text-[#F5F5F5]'
                    }`}
                  />
                  <span className="truncate">{item.name}</span>
                </div>

                {isActive ? (
                  <ChevronRight className="w-3.5 h-3.5 text-[#E6A52E] shrink-0" />
                ) : item.badge ? (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#E6A52E]/15 text-[#E6A52E] border border-[#E6A52E]/30">
                    {item.badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        {/* Bottom Actions */}
        <div className="p-3 border-t border-[#292B2F] bg-[#08090B] space-y-1">
          <Link
            href="/"
            target="_blank"
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-[#A1A1AA] hover:bg-[#151719] hover:text-[#F5F5F5] transition"
          >
            <UtensilsCrossed className="w-4 h-4 text-[#E6A52E]" />
            <span>Open Customer QR Menu</span>
          </Link>

          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 transition text-left"
          >
            <LogOut className="w-4 h-4 text-rose-500" />
            <span>Sign Out Session</span>
          </button>
        </div>
      </aside>
    </>
  );
}
