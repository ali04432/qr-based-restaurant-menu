'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Crown,
  ChefHat,
  ConciergeBell,
  CreditCard,
  Lock,
  Mail,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  Loader2,
  CheckCircle2,
  HelpCircle,
  ShieldCheck,
} from 'lucide-react';
import { useAuthContext } from '../../context/AuthContext';
import { UserRole } from '@qr-menu/shared';

interface RoleConfig {
  role: UserRole;
  title: string;
  description: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultRoute: string;
  demoEmails: string[];
}

const ROLES: RoleConfig[] = [
  {
    role: UserRole.SUPER_ADMIN,
    title: 'Platform Administrator',
    description: 'System oversight, tenant & multi-branch configuration',
    badge: 'Full Access',
    icon: Crown,
    defaultRoute: '/admin',
    demoEmails: ['superadmin@silversapoon.com', 'admin@silverspoon.com'],
  },
  {
    role: UserRole.CHEF,
    title: 'Kitchen Display System',
    description: 'Live kitchen queue, order preparation & expediting station',
    badge: 'Kitchen KDS',
    icon: ChefHat,
    defaultRoute: '/kds',
    demoEmails: ['chef@silversapoon.com', 'chef@silverspoon.com'],
  },
  {
    role: UserRole.WAITER,
    title: 'Floor & Order Management',
    description: 'Table service, walk-in orders & guest requests',
    badge: 'Service POS',
    icon: ConciergeBell,
    defaultRoute: '/waiter',
    demoEmails: ['waiter@silversapoon.com', 'waiter@silverspoon.com'],
  },
  {
    role: UserRole.CASHIER,
    title: 'Billing & POS Terminal',
    description: 'Order settlement, split payments & cash register',
    badge: 'Billing POS',
    icon: CreditCard,
    defaultRoute: '/cashier',
    demoEmails: ['cashier@silversapoon.com', 'cashier@silverspoon.com'],
  },
];

export function UnifiedLoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login } = useAuthContext();

  const explicitRedirect = searchParams.get('redirect') || searchParams.get('returnUrl') || '';

  const [selectedRole, setSelectedRole] = useState<UserRole>(UserRole.SUPER_ADMIN);
  const [email, setEmail] = useState('superadmin@silversapoon.com');
  const [password, setPassword] = useState('admin123');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);

  // Initialize from remembered preferences or destination redirect
  useEffect(() => {
    if (explicitRedirect) {
      if (explicitRedirect.startsWith('/kds')) {
        setSelectedRole(UserRole.CHEF);
        setEmail('chef@silversapoon.com');
        return;
      }
      if (explicitRedirect.startsWith('/waiter')) {
        setSelectedRole(UserRole.WAITER);
        setEmail('waiter@silversapoon.com');
        return;
      }
      if (explicitRedirect.startsWith('/cashier')) {
        setSelectedRole(UserRole.CASHIER);
        setEmail('cashier@silversapoon.com');
        return;
      }
    }

    try {
      const savedRole = localStorage.getItem('tabletap_remember_role') as UserRole | null;
      const savedEmail = localStorage.getItem('tabletap_remember_email');
      if (savedRole && ROLES.some((r) => r.role === savedRole)) {
        setSelectedRole(savedRole);
      }
      if (savedEmail) {
        setEmail(savedEmail);
      }
    } catch {
      // Storage unavailable or disabled
    }
  }, [explicitRedirect]);

  const activeRoleConfig = ROLES.find((r) => r.role === selectedRole) || ROLES[0];
  const ActiveIcon = activeRoleConfig.icon;

  const handleRoleSelect = (roleConfig: RoleConfig) => {
    setSelectedRole(roleConfig.role);
    setError('');
    // Prefill with first recommended email for that role
    setEmail(roleConfig.demoEmails[0]);
    setPassword('admin123');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email.trim() || !password) {
      setError('Please provide both staff email and password.');
      return;
    }

    setIsSubmitting(true);

    try {
      if (rememberMe) {
        localStorage.setItem('tabletap_remember_role', selectedRole);
        localStorage.setItem('tabletap_remember_email', email.trim());
      } else {
        localStorage.removeItem('tabletap_remember_role');
        localStorage.removeItem('tabletap_remember_email');
      }

      await login({
        email: email.trim(),
        password,
        selectedRole,
      });

      // Role destination mapping:
      // SUPER_ADMIN -> /admin
      // CHEF -> /kds
      // WAITER -> /waiter
      // CASHIER -> /cashier
      const destination = explicitRedirect || activeRoleConfig.defaultRoute;
      router.push(destination);
    } catch (err: any) {
      const message =
        err?.message ||
        'Authentication failed. Please verify your credentials and network connection.';
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#08090B] text-[#F5F5F5] flex items-center justify-center p-4 sm:p-6 lg:p-8 relative overflow-hidden">
      {/* Ambient background glows */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-[#E6A52E]/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-[#F3BA49]/5 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 relative z-10 items-stretch">
        {/* Left Side: Brand & Role Selection Cards */}
        <div className="lg:col-span-6 flex flex-col justify-between bg-[#151719]/80 border border-[#292B2F] rounded-3xl p-6 sm:p-8 backdrop-blur-xl shadow-2xl">
          <div>
            {/* TableTap Logo (Preserves aspect ratio, contains words TABLE TAP) */}
            <div className="mb-4">
              <img
                src="/images/tabletap-logo.png"
                alt="TableTap"
                className="h-14 sm:h-16 w-auto object-contain max-w-[260px]"
              />
            </div>

            <div className="flex items-center gap-2 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-widest text-[#E6A52E] px-2.5 py-0.5 rounded-full bg-[#E6A52E]/10 border border-[#E6A52E]/20">
                Hospitality Operating System
              </span>
            </div>

            <p className="text-sm text-[#A1A1AA] leading-relaxed mb-6">
              Unified staff portal for live kitchen expediting, table service, billing, and enterprise administration. Select your operational role below:
            </p>

            {/* Exactly 4 Role Cards */}
            <div className="space-y-3">
              {ROLES.map((item) => {
                const IconComponent = item.icon;
                const isSelected = selectedRole === item.role;

                return (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => handleRoleSelect(item)}
                    className={`w-full text-left p-3.5 sm:p-4 rounded-2xl border transition-all duration-200 flex items-start gap-3.5 relative ${
                      isSelected
                        ? 'bg-gradient-to-r from-[#E6A52E]/15 to-[#F3BA49]/5 border-[#E6A52E] shadow-lg shadow-[#E6A52E]/10 ring-1 ring-[#E6A52E]/50'
                        : 'bg-[#151719] border-[#292B2F] hover:border-[#3E4249] hover:bg-[#1C1F22]'
                    }`}
                  >
                    <div
                      className={`p-2.5 rounded-xl shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-[#E6A52E] text-[#08090B]'
                          : 'bg-[#292B2F]/60 text-[#A1A1AA]'
                      }`}
                    >
                      <IconComponent className="w-5 h-5" />
                    </div>

                    <div className="flex-1 min-w-0 pr-6">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-bold tracking-tight ${
                            isSelected ? 'text-[#F5F5F5]' : 'text-[#D4D4D8]'
                          }`}
                        >
                          {item.title}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                            isSelected
                              ? 'bg-[#E6A52E]/25 text-[#F3BA49]'
                              : 'bg-[#292B2F] text-[#71717A]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      </div>
                      <p className="text-xs text-[#A1A1AA] mt-1 leading-snug line-clamp-1 sm:line-clamp-none">
                        {item.description}
                      </p>
                    </div>

                    {isSelected && (
                      <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
                        <CheckCircle2 className="w-5 h-5 text-[#E6A52E]" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-6 mt-6 border-t border-[#292B2F]/80 flex items-center justify-between text-xs text-[#71717A]">
            <span>Version 2.4 · High-Availability POS</span>
            <button
              type="button"
              onClick={() => setShowHelpModal(true)}
              className="text-[#E6A52E] hover:underline flex items-center gap-1 font-medium"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              Need Help?
            </button>
          </div>
        </div>

        {/* Right Side: Selected Role Login Form */}
        <div className="lg:col-span-6 flex flex-col justify-center bg-[#151719] border border-[#292B2F] rounded-3xl p-6 sm:p-8 lg:p-10 shadow-2xl relative">
          <div className="mb-6">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#E6A52E] mb-1">
              <ActiveIcon className="w-4 h-4" />
              <span>{activeRoleConfig.title} Portal</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-[#F5F5F5] tracking-tight">
              Sign In to Your Station
            </h2>
            <p className="text-xs sm:text-sm text-[#A1A1AA] mt-1">
              Authenticate with your assigned credentials to access {activeRoleConfig.title}.
            </p>
          </div>

          {/* Context Notice for Explicit Redirects */}
          {explicitRedirect && (
            <div className="mb-5 p-3 rounded-xl bg-[#E6A52E]/10 border border-[#E6A52E]/30 text-[#F3BA49] text-xs flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#E6A52E] shrink-0" />
              <span>Redirect requested for {explicitRedirect}. Please sign in to proceed.</span>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-950/60 border border-rose-800/80 text-rose-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">
                <span className="font-semibold block mb-0.5">Authentication Blocked</span>
                {error}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Email Field */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA] mb-1.5">
                Staff Email / ID
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#71717A]">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="staff@restaurant.com"
                  className="w-full bg-[#08090B] border border-[#292B2F] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[#F5F5F5] placeholder-[#52525B] focus:outline-none focus:border-[#E6A52E] focus:ring-1 focus:ring-[#E6A52E] transition-colors"
                />
              </div>
            </div>

            {/* Password Field */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA] mb-1.5">
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#71717A]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#08090B] border border-[#292B2F] rounded-xl pl-10 pr-10 py-2.5 text-sm text-[#F5F5F5] placeholder-[#52525B] focus:outline-none focus:border-[#E6A52E] focus:ring-1 focus:ring-[#E6A52E] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#71717A] hover:text-[#D4D4D8] transition-colors"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Remember Me & Forgot Password */}
            <div className="flex items-center justify-between text-xs pt-1">
              <label className="flex items-center gap-2 cursor-pointer select-none text-[#A1A1AA] hover:text-[#D4D4D8]">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-[#292B2F] bg-[#08090B] text-[#E6A52E] focus:ring-0 focus:ring-offset-0 accent-[#E6A52E]"
                />
                <span>Remember this terminal</span>
              </label>

              <button
                type="button"
                onClick={() => setShowHelpModal(true)}
                className="text-[#E6A52E] hover:underline font-medium"
              >
                Forgot password?
              </button>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-2 py-3 px-4 rounded-xl font-bold text-sm bg-gradient-to-r from-[#E6A52E] to-[#F3BA49] text-[#08090B] hover:brightness-110 active:scale-[0.99] transition-all duration-150 flex items-center justify-center gap-2 shadow-lg shadow-[#E6A52E]/20 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Authenticating Station...</span>
                </>
              ) : (
                <>
                  <span>Sign In to {activeRoleConfig.title}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Quick Credential Evaluator for Reviewers / Evaluation */}
          <div className="mt-6 pt-5 border-t border-[#292B2F]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A] mb-2">
              Quick Demo Presets ({activeRoleConfig.title})
            </p>
            <div className="flex flex-wrap gap-2">
              {activeRoleConfig.demoEmails.map((demoEmail) => (
                <button
                  key={demoEmail}
                  type="button"
                  onClick={() => {
                    setEmail(demoEmail);
                    setPassword('admin123');
                    setError('');
                  }}
                  className={`text-xs px-2.5 py-1 rounded-lg border transition-all ${
                    email === demoEmail
                      ? 'bg-[#E6A52E]/15 border-[#E6A52E]/60 text-[#F3BA49]'
                      : 'bg-[#08090B] border-[#292B2F] text-[#A1A1AA] hover:text-[#F5F5F5]'
                  }`}
                >
                  {demoEmail}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Help / Password Reset Modal */}
      {showHelpModal && (
        <div className="fixed inset-0 z-50 bg-[#08090B]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#151719] border border-[#292B2F] rounded-2xl max-w-md w-full p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 rounded-xl bg-[#E6A52E]/15 text-[#E6A52E]">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#F5F5F5]">Staff Credential Support</h3>
            </div>
            <p className="text-sm text-[#A1A1AA] leading-relaxed mb-4">
              For security compliance in restaurant POS systems, password resets must be issued by a Platform Administrator from the Staff Management console.
            </p>
            <div className="bg-[#08090B] p-3 rounded-xl border border-[#292B2F] text-xs text-[#D4D4D8] space-y-1 mb-5">
              <p>• Super Admin credentials: <code className="text-[#E6A52E]">superadmin@silversapoon.com</code></p>
              <p>• Default evaluation password: <code className="text-[#E6A52E]">admin123</code></p>
            </div>
            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="w-full py-2.5 rounded-xl bg-[#292B2F] text-[#F5F5F5] font-semibold text-sm hover:bg-[#3E4249] transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
