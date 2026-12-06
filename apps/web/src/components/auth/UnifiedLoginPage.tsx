'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Shield,
  Star,
  ChefHat,
  ConciergeBell,
  Wallet,
  Lock,
  Award,
  Mail,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { useAuthContext } from '../../context/AuthContext';
import { UserRole } from '@qr-menu/shared';

interface RoleOption {
  role: UserRole;
  label: string;
  description: string;
  loginHeading: string;
  loginSubtitle: string;
  submitLabel: string;
  defaultRoute: string;
}

const ROLE_OPTIONS: RoleOption[] = [
  {
    role: UserRole.SUPER_ADMIN,
    label: 'Super Admin',
    description: 'Platform Control',
    loginHeading: 'Super Admin Login',
    loginSubtitle: 'Access your platform dashboard',
    submitLabel: 'Login as Super Admin',
    defaultRoute: '/admin',
  },
  {
    role: UserRole.CHEF,
    label: 'Chef',
    description: 'Kitchen Display',
    loginHeading: 'Chef Login',
    loginSubtitle: 'Access your kitchen dashboard',
    submitLabel: 'Login as Chef',
    defaultRoute: '/kds',
  },
  {
    role: UserRole.WAITER,
    label: 'Waiter',
    description: 'Service Staff',
    loginHeading: 'Waiter Login',
    loginSubtitle: 'Access your service dashboard',
    submitLabel: 'Login as Waiter',
    defaultRoute: '/waiter',
  },
  {
    role: UserRole.CASHIER,
    label: 'Cashier',
    description: 'Billing & Payments',
    loginHeading: 'Cashier Login',
    loginSubtitle: 'Access your billing & payments dashboard',
    submitLabel: 'Login as Cashier',
    defaultRoute: '/cashier',
  },
];

function RoleCardIcon({ role, selected }: { role: UserRole; selected: boolean }) {
  const colorClass = selected ? 'text-[#08090B]' : 'text-[#E6A52E]';
  switch (role) {
    case UserRole.SUPER_ADMIN:
      return (
        <span className={`relative inline-flex items-center justify-center w-5 h-5 ${colorClass}`}>
          <Shield className="w-5 h-5" />
          <Star className="w-2.5 h-2.5 absolute fill-current" />
        </span>
      );
    case UserRole.CHEF:
      return <ChefHat className={`w-5 h-5 ${colorClass}`} />;
    case UserRole.WAITER:
      return <ConciergeBell className={`w-5 h-5 ${colorClass}`} />;
    case UserRole.CASHIER:
    default:
      return <Wallet className={`w-5 h-5 ${colorClass}`} />;
  }
}

function resolveAuthorizedRoute(actualRole: UserRole, explicitRedirect: string): string {
  const defaultRouteForRole = (() => {
    switch (actualRole) {
      case UserRole.CHEF:
        return '/kds';
      case UserRole.WAITER:
        return '/waiter';
      case UserRole.CASHIER:
        return '/cashier';
      case UserRole.SUPER_ADMIN:
      case UserRole.ADMIN:
      case UserRole.MANAGER:
      default:
        return '/admin';
    }
  })();

  if (!explicitRedirect || !explicitRedirect.startsWith('/')) {
    return defaultRouteForRole;
  }

  // Enforce server-verified role authorization for any explicit redirect target
  if (explicitRedirect.startsWith('/admin/super-admin')) {
    return actualRole === UserRole.SUPER_ADMIN ? explicitRedirect : defaultRouteForRole;
  }
  if (explicitRedirect.startsWith('/admin')) {
    return [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER].includes(actualRole)
      ? explicitRedirect
      : defaultRouteForRole;
  }
  if (explicitRedirect.startsWith('/kds')) {
    return [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER, UserRole.CHEF].includes(actualRole)
      ? explicitRedirect
      : defaultRouteForRole;
  }
  if (explicitRedirect.startsWith('/waiter')) {
    return [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER, UserRole.WAITER].includes(actualRole)
      ? explicitRedirect
      : defaultRouteForRole;
  }
  if (explicitRedirect.startsWith('/cashier')) {
    return [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER, UserRole.CASHIER].includes(actualRole)
      ? explicitRedirect
      : defaultRouteForRole;
  }

  return defaultRouteForRole;
}

export function UnifiedLoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login } = useAuthContext();

  const rolePanelRef = useRef<HTMLDivElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  const explicitRedirect = searchParams.get('redirect') || searchParams.get('returnUrl') || '';

  const [selectedRole, setSelectedRole] = useState<UserRole>(UserRole.SUPER_ADMIN);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);

  useEffect(() => {
    if (explicitRedirect) {
      if (explicitRedirect.startsWith('/kds')) {
        setSelectedRole(UserRole.CHEF);
        return;
      }
      if (explicitRedirect.startsWith('/waiter')) {
        setSelectedRole(UserRole.WAITER);
        return;
      }
      if (explicitRedirect.startsWith('/cashier')) {
        setSelectedRole(UserRole.CASHIER);
        return;
      }
    }

    try {
      const savedRole = localStorage.getItem('tabletap_remember_role') as UserRole | null;
      const savedEmail = localStorage.getItem('tabletap_remember_email');
      if (savedRole && ROLE_OPTIONS.some((r) => r.role === savedRole)) {
        setSelectedRole(savedRole);
      }
      if (savedEmail) {
        setEmail(savedEmail);
      }
    } catch {
      // Storage unavailable
    }
  }, [explicitRedirect]);

  const activeRole = ROLE_OPTIONS.find((r) => r.role === selectedRole) || ROLE_OPTIONS[0];

  const handleSelectRole = (role: UserRole) => {
    setSelectedRole(role);
    setError('');
    emailInputRef.current?.focus();
  };

  const handleBackToRoles = () => {
    setError('');
    rolePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid registered email address.');
      return;
    }

    if (!password) {
      setError('Please enter your account password.');
      return;
    }

    setIsSubmitting(true);

    try {
      if (rememberMe) {
        localStorage.setItem('tabletap_remember_role', selectedRole);
        localStorage.setItem('tabletap_remember_email', trimmedEmail);
      } else {
        localStorage.removeItem('tabletap_remember_role');
        localStorage.removeItem('tabletap_remember_email');
      }

      const authenticatedUser = await login({
        email: trimmedEmail,
        password,
        selectedRole,
        rememberMe,
      });

      const targetDestination = resolveAuthorizedRoute(authenticatedUser.role, explicitRedirect);
      router.push(targetDestination);
    } catch (err: any) {
      const message =
        err?.message ||
        'Unable to sign in. Please verify your email, password, and selected role.';
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#08090B] text-[#F5F5F5] relative overflow-x-hidden flex items-center justify-center px-4 py-8 sm:px-6 lg:px-10">
      {/* Subtle warm restaurant interior radial lighting (non-neon, restrained dark luxury) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 18% 22%, rgba(230, 165, 46, 0.08) 0%, transparent 45%), radial-gradient(circle at 82% 78%, rgba(214, 168, 79, 0.05) 0%, transparent 48%)',
        }}
      />

      <div className="relative z-10 w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
        {/* LEFT SECTION — Branding, Heading, Role Selection & Value Props */}
        <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
          {/* Top Brand Bar with subtle vertical accent separator */}
          <div>
            <div className="flex items-center gap-4 mb-6">
              <img
                src="/images/tabletap-logo.png"
                alt="TableTap logo"
                className="h-14 sm:h-16 w-auto object-contain max-w-[180px]"
              />
              <div className="h-9 w-px bg-[#E6A52E]/35" />
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#A1A1AA]">
                Hospitality OS
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.12] text-[#F5F5F5]">
              Smart Restaurant
              <span className="block text-[#E6A52E]">Management</span>
            </h1>

            <p className="mt-3 text-sm sm:text-base text-[#A1A1AA] font-medium tracking-wide">
              Manage Orders &bull; Track Operations &bull; Grow Your Business
            </p>
          </div>

          {/* Dark Role-Selection Panel */}
          <div
            ref={rolePanelRef}
            className="rounded-2xl bg-[#121418] border border-[#262930] p-5 sm:p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold uppercase tracking-[0.14em] text-[#D4D4D8]">
                Select Your Role
              </h2>
              <span className="text-xs text-[#A1A1AA]">4 Access Portals</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ROLE_OPTIONS.map((item) => {
                const isSelected = selectedRole === item.role;

                return (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => handleSelectRole(item.role)}
                    aria-pressed={isSelected}
                    className={`w-full text-left rounded-xl p-4 border transition-all duration-200 flex items-center gap-3.5 cursor-pointer ${
                      isSelected
                        ? 'bg-[#1B1810] border-[#E6A52E] shadow-[0_0_24px_rgba(230,165,46,0.16)]'
                        : 'bg-[#16181D] border-[#262930] hover:border-[#3A3E48] hover:bg-[#191C22]'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-[#E6A52E]'
                          : 'bg-[#1F2229] border border-[#2E323C]'
                      }`}
                    >
                      <RoleCardIcon role={item.role} selected={isSelected} />
                    </div>

                    <div className="min-w-0">
                      <div
                        className={`text-sm font-bold leading-snug ${
                          isSelected ? 'text-[#F5F5F5]' : 'text-[#E4E4E7]'
                        }`}
                      >
                        {item.label}
                      </div>
                      <div className="text-xs text-[#A1A1AA] mt-0.5 truncate">
                        {item.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Value Propositions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#121418] border border-[#23262E] p-4 flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-[#E6A52E]/10 border border-[#E6A52E]/25 flex items-center justify-center text-[#E6A52E] shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#F5F5F5]">Secure &amp; Protected</p>
                <p className="text-[11px] text-[#A1A1AA] mt-0.5">Your data is safe with us.</p>
              </div>
            </div>

            <div className="rounded-xl bg-[#121418] border border-[#23262E] p-4 flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-[#E6A52E]/10 border border-[#E6A52E]/25 flex items-center justify-center text-[#E6A52E] shrink-0">
                <Award className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#F5F5F5]">Built for Excellence</p>
                <p className="text-[11px] text-[#A1A1AA] mt-0.5">Modern Restaurant Solution.</p>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT SECTION — Dynamic Role Login Card */}
        <div className="lg:col-span-6 flex items-center">
          <div className="w-full rounded-3xl bg-[#121418] border border-[#262930] p-6 sm:p-8 lg:p-10 shadow-2xl">
            {/* Top Role Header + Back to Roles */}
            <div className="flex items-center justify-between gap-3 mb-6">
              <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-[#191C22] border border-[#2D313B]">
                <span className="w-2 h-2 rounded-full bg-[#E6A52E]" />
                <span className="text-xs font-semibold text-[#E6A52E]">
                  {activeRole.label} Portal
                </span>
              </div>

              <button
                type="button"
                onClick={handleBackToRoles}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#E6A52E] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Roles</span>
              </button>
            </div>

            <div className="mb-6">
              <h2 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#F5F5F5]">
                {activeRole.loginHeading}
              </h2>
              <p className="mt-1.5 text-sm text-[#A1A1AA]">{activeRole.loginSubtitle}</p>
            </div>

            {explicitRedirect && (
              <div className="mb-5 p-3 rounded-xl bg-[#1B1810] border border-[#E6A52E]/35 text-[#F3BA49] text-xs flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#E6A52E] shrink-0" />
                <span>Please sign in with your authorized account to continue.</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mb-5 p-3.5 rounded-xl bg-rose-950/60 border border-rose-800/80 text-rose-200 text-xs flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <span className="font-semibold block mb-0.5">Authentication Failed</span>
                  {error}
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#D4D4D8] mb-2"
                >
                  Registered Email Address
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#71717A]">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    ref={emailInputRef}
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@restaurant.com"
                    className="w-full bg-[#0B0D10] border border-[#292C34] rounded-xl pl-10 pr-4 py-3 text-sm text-[#F5F5F5] placeholder-[#52525B] focus:outline-none focus:border-[#E6A52E] focus:ring-1 focus:ring-[#E6A52E] transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#D4D4D8] mb-2"
                >
                  Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#71717A]">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full bg-[#0B0D10] border border-[#292C34] rounded-xl pl-10 pr-11 py-3 text-sm text-[#F5F5F5] placeholder-[#52525B] focus:outline-none focus:border-[#E6A52E] focus:ring-1 focus:ring-[#E6A52E] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#71717A] hover:text-[#E4E4E7] transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
                <label className="flex items-center gap-2 cursor-pointer select-none text-[#A1A1AA] hover:text-[#E4E4E7]">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-[#2E323C] bg-[#0B0D10] accent-[#E6A52E] cursor-pointer"
                  />
                  <span>Remember Me</span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowForgotModal(true)}
                  className="text-[#E6A52E] hover:text-[#F3BA49] hover:underline font-medium cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3.5 px-5 rounded-xl font-bold text-sm bg-[#E6A52E] hover:bg-[#F3BA49] text-[#08090B] transition-colors flex items-center justify-center gap-2 shadow-lg shadow-[#E6A52E]/15 disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Authenticating...</span>
                  </>
                ) : (
                  <>
                    <span>{activeRole.submitLabel}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-[#23262E] text-center">
              <p className="text-xs text-[#71717A] leading-relaxed">
                Sign in with your individual registered staff credentials. Account creation and role assignment are managed exclusively by your Super Admin.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Password Recovery Modal */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#121418] border border-[#262930] rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 rounded-xl bg-[#E6A52E]/15 text-[#E6A52E] border border-[#E6A52E]/25">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#F5F5F5]">Password Recovery</h3>
            </div>
            <p className="text-sm text-[#A1A1AA] leading-relaxed mb-5">
              For staff account security, employee password resets are issued directly by your authorized Super Admin through the Staff Management console. Contact your administrator to reset your individual password.
            </p>
            <button
              type="button"
              onClick={() => setShowForgotModal(false)}
              className="w-full py-2.5 rounded-xl bg-[#1F2229] hover:bg-[#2A2E37] text-[#F5F5F5] font-semibold text-sm border border-[#2E323C] transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
