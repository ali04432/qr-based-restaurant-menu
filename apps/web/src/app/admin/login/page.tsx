'use client';

import React, { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Store, Crown, Lock, Mail, AlertCircle, ArrowRight, ShieldCheck, User } from 'lucide-react';
import { useAuthContext } from '../../../context/AuthContext';
import { UserRole } from '@qr-menu/shared';

export default function AdminLoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login } = useAuthContext();

  const explicitRedirect = searchParams.get('redirect') || searchParams.get('returnUrl') || '';

  const [email, setEmail] = useState('admin@silverspoon.com');
  const [password, setPassword] = useState('admin123');
  const [selectedRole, setSelectedRole] = useState<UserRole>(UserRole.ADMIN);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const getDefaultRoleRoute = (role: UserRole): string => {
    switch (role) {
      case UserRole.CHEF:
        return '/kds';
      case UserRole.WAITER:
        return '/admin/waiter';
      case UserRole.CASHIER:
        return '/cashier';
      case UserRole.SUPER_ADMIN:
        return '/admin/super-admin';
      case UserRole.ADMIN:
      case UserRole.MANAGER:
      default:
        return '/admin';
    }
  };

  const handleRoleQuickSelect = (role: UserRole, defaultEmail: string) => {
    setSelectedRole(role);
    setEmail(defaultEmail);
    setPassword('admin123');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);

    try {
      await login({ email, password, selectedRole });
      const targetDestination = explicitRedirect || getDefaultRoleRoute(selectedRole);
      router.push(targetDestination);
    } catch (err: any) {
      // Show the actual error — do NOT create a fake session bypass
      const message =
        err?.message ||
        'Login failed. Please check your credentials and ensure the server is running.';
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#08090B] text-[#F5F5F5] flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        {/* Brand Icon */}
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#E6A52E] to-[#D6A84F] flex items-center justify-center text-[#08090B] font-bold mx-auto shadow-lg shadow-[#E6A52E]/20">
          <Crown className="w-6 h-6 text-[#08090B]" />
        </div>

        <h2 className="mt-4 text-center text-2xl font-black tracking-tight text-[#F5F5F5]">
          Silver Sapoon Restaurant OS
        </h2>
        <p className="mt-1 text-center text-xs text-[#A1A1AA] font-medium">
          Enterprise Operations & Administration Portal
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4">
        <div className="bg-[#151719] border border-[#292B2F] py-8 px-6 sm:px-8 rounded-2xl shadow-2xl">
          {explicitRedirect.startsWith('/kds') && (
            <div className="mb-5 p-3 rounded-xl bg-[#E6A52E]/10 border border-[#E6A52E]/30 text-[#F3BA49] text-xs flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#E6A52E] shrink-0" />
              <span>Sign in required to access Kitchen Display System (Chef, Admin, Manager).</span>
            </div>
          )}

          {error && (
            <div className="mb-5 p-3 rounded-xl bg-rose-950/50 border border-rose-800/80 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Quick Role Switcher for Fast Evaluation */}
          <div className="mb-6">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA] mb-2">
              Select Role Profile
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { role: UserRole.ADMIN, label: 'Admin', email: 'admin@silverspoon.com' },
                { role: UserRole.MANAGER, label: 'Manager', email: 'manager@silverspoon.com' },
                { role: UserRole.CHEF, label: 'Chef', email: 'chef@silverspoon.com' },
                { role: UserRole.WAITER, label: 'Waiter', email: 'waiter@silverspoon.com' },
                { role: UserRole.CASHIER, label: 'Cashier', email: 'cashier@silverspoon.com' },
                { role: UserRole.SUPER_ADMIN, label: 'Super Admin', email: 'superadmin@silverspoon.com' },
              ].map((item) => (
                <button
                  key={item.role}
                  type="button"
                  onClick={() => handleRoleQuickSelect(item.role, item.email)}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition text-center ${
                    selectedRole === item.role
                      ? 'bg-[#E6A52E] text-[#08090B] border-[#E6A52E] shadow-xs font-bold'
                      : 'bg-[#1B1D20] text-[#A1A1AA] border-[#292B2F] hover:text-[#F5F5F5] hover:border-[#E6A52E]/40'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#F5F5F5] mb-1">
                Staff Email Address
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#A1A1AA]">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="block w-full pl-9 pr-3 py-2 bg-[#1B1D20] border border-[#292B2F] rounded-xl text-xs text-[#F5F5F5] placeholder-[#A1A1AA] focus:outline-hidden focus:ring-1 focus:ring-[#E6A52E] focus:border-[#E6A52E] transition"
                  placeholder="name@restaurant.com"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F5F5F5] mb-1">
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#A1A1AA]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block w-full pl-9 pr-3 py-2 bg-[#1B1D20] border border-[#292B2F] rounded-xl text-xs text-[#F5F5F5] placeholder-[#A1A1AA] focus:outline-hidden focus:ring-1 focus:ring-[#E6A52E] focus:border-[#E6A52E] transition"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#E6A52E] hover:bg-[#F3BA49] text-[#08090B] rounded-xl text-xs font-bold shadow-md transition disabled:opacity-50 mt-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isSubmitting ? 'Authenticating...' : `Sign In as ${selectedRole}`}</span>
              <ArrowRight className="w-4 h-4 ml-1" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#292B2F] text-center">
            <p className="text-[11px] text-[#A1A1AA]">
              Multi-Tenant Session & Role Authorization Enforced Server-Side
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
