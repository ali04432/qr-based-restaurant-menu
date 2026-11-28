'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Crown,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  CreditCard,
  Calendar,
  Grid,
  Users,
  Store,
  Sparkles,
  Zap,
  ShieldCheck,
  Check,
  X,
  RefreshCw,
  ArrowUpRight,
} from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { adminService } from '../../../services/admin.service';
import { useAuthContext } from '../../../context/AuthContext';
import { Subscription, SubscriptionPlan, UserRole } from '@qr-menu/shared';

interface CurrentSubscriptionData {
  subscription: Subscription;
  usage: {
    tables: { current: number; limit: number; percent: number };
    staff: { current: number; limit: number; percent: number };
    branches: { current: number; limit: number; percent: number };
    ordersThisMonth: { current: number; limit: number; percent: number };
    features: {
      hasAiFeatures: boolean;
      hasAdvancedAnalytics: boolean;
      hasIntegrations: boolean;
      hasCustomBranding: boolean;
    };
  };
}

export default function AdminSubscriptionPage() {
  const { user, token } = useAuthContext();
  const restaurantId = user?.restaurantId || '1';

  const [currentData, setCurrentData] = useState<CurrentSubscriptionData | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'YEARLY'>('MONTHLY');
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!token) return;
    try {
      setIsLoading(true);
      setError(null);

      const [subRes, plansRes] = await Promise.all([
        adminService.getCurrentSubscription(restaurantId, token),
        adminService.getSubscriptionPlans(token),
      ]);

      setCurrentData(subRes as any);
      setPlans(plansRes || []);
      if (subRes?.subscription?.billingCycle) {
        setBillingCycle(subRes.subscription.billingCycle as any);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load subscription details');
    } finally {
      setIsLoading(false);
    }
  }, [restaurantId, token]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleUpgrade = async (planTier: string) => {
    if (!token) return;
    try {
      setIsUpgrading(true);
      setError(null);

      await adminService.upgradeSubscription(planTier, billingCycle, token, restaurantId);
      setSuccessMessage(`Subscription upgraded to ${planTier} plan!`);
      await fetchData();
    } catch (err: any) {
      setError(err?.message || 'Plan upgrade failed');
    } finally {
      setIsUpgrading(false);
    }
  };

  const handleCancel = async () => {
    if (!token) return;
    if (!window.confirm('Are you sure you want to cancel your subscription? Features will remain active until your renewal date.')) {
      return;
    }

    try {
      setIsLoading(true);
      await adminService.cancelSubscription(restaurantId, token);
      setSuccessMessage('Subscription cancelled.');
      await fetchData();
    } catch (err: any) {
      setError(err?.message || 'Failed to cancel subscription');
    } finally {
      setIsLoading(false);
    }
  };

  const currentPlan = currentData?.subscription?.plan;
  const isStarter = currentPlan?.tier === 'STARTER';
  const isPro = currentPlan?.tier === 'PRO';
  const isBusiness = currentPlan?.tier === 'BUSINESS';
  const isEnterprise = currentPlan?.tier === 'ENTERPRISE';

  return (
    <AdminLayout
      title="Plan & SaaS Subscription"
      subtitle="Manage your platform tier, monitor quota limits, and unlock enterprise capabilities"
      requiredRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}
      onRefresh={fetchData}
      isRefreshing={isLoading}
    >
      <div className="space-y-6">
        {/* Error / Success Banners */}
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

        {/* Current Subscription Card */}
        {currentData && (
          <div className="bg-[#151719] rounded-2xl border border-[#292B2F] p-6 shadow-xl">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 pb-6 border-b border-[#292B2F]">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-[#E6A52E]/15 border border-[#E6A52E]/30 flex items-center justify-center text-[#E6A52E] shrink-0">
                  <Crown className="w-7 h-7" />
                </div>
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-xl font-bold text-[#F5F5F5]">{currentPlan?.name || 'Standard Plan'}</h2>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-[#E6A52E]/15 text-[#E6A52E] border border-[#E6A52E]/30">
                      {currentPlan?.tier || 'ACTIVE'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                        currentData.subscription.status === 'ACTIVE'
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                      }`}
                    >
                      {currentData.subscription.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#A1A1AA] mt-1 flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-[#E6A52E]" />
                    <span>
                      Renews on{' '}
                      <strong className="text-[#F5F5F5]">{new Date(currentData.subscription.renewalDate).toLocaleDateString()}</strong> (
                      {currentData.subscription.billingCycle})
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 w-full lg:w-auto">
                {currentData.subscription.status === 'ACTIVE' && currentPlan?.tier !== 'STARTER' && (
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="px-3.5 py-2 text-xs font-bold text-rose-400 hover:bg-rose-500/10 rounded-xl border border-rose-500/30 transition"
                  >
                    Cancel Subscription
                  </button>
                )}
                <div className="px-4 py-2 bg-[#E6A52E] text-[#08090B] rounded-xl text-xs font-bold">
                  ${currentData.subscription.billingCycle === 'YEARLY' ? currentPlan?.priceYearly : currentPlan?.priceMonthly} /{' '}
                  {currentData.subscription.billingCycle.toLowerCase()}
                </div>
              </div>
            </div>

            {/* Quota & Entitlement Usage Meters */}
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-[#1B1D20] border border-[#292B2F]">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold text-[#A1A1AA] flex items-center gap-1.5">
                    <Grid className="w-3.5 h-3.5 text-[#E6A52E]" />
                    Tables Quota
                  </span>
                  <span className="font-bold text-[#F5F5F5]">
                    {currentData.usage.tables.current} / {currentData.usage.tables.limit}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#0D0F12] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      currentData.usage.tables.percent > 85 ? 'bg-rose-500' : 'bg-[#E6A52E]'
                    }`}
                    style={{ width: `${currentData.usage.tables.percent}%` }}
                  />
                </div>
                <p className="text-[10px] text-[#A1A1AA] mt-1">{currentData.usage.tables.percent}% used</p>
              </div>

              <div className="p-4 rounded-xl bg-[#1B1D20] border border-[#292B2F]">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold text-[#A1A1AA] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#E6A52E]" />
                    Staff Accounts
                  </span>
                  <span className="font-bold text-[#F5F5F5]">
                    {currentData.usage.staff.current} / {currentData.usage.staff.limit}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#0D0F12] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      currentData.usage.staff.percent > 85 ? 'bg-rose-500' : 'bg-[#E6A52E]'
                    }`}
                    style={{ width: `${currentData.usage.staff.percent}%` }}
                  />
                </div>
                <p className="text-[10px] text-[#A1A1AA] mt-1">{currentData.usage.staff.percent}% used</p>
              </div>

              <div className="p-4 rounded-xl bg-[#1B1D20] border border-[#292B2F]">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold text-[#A1A1AA] flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5 text-[#E6A52E]" />
                    Branch Outlets
                  </span>
                  <span className="font-bold text-[#F5F5F5]">
                    {currentData.usage.branches.current} / {currentData.usage.branches.limit}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#0D0F12] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      currentData.usage.branches.percent > 85 ? 'bg-rose-500' : 'bg-[#F3BA49]'
                    }`}
                    style={{ width: `${currentData.usage.branches.percent}%` }}
                  />
                </div>
                <p className="text-[10px] text-[#A1A1AA] mt-1">{currentData.usage.branches.percent}% used</p>
              </div>

              <div className="p-4 rounded-xl bg-[#1B1D20] border border-[#292B2F]">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold text-[#A1A1AA] flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                    Monthly Orders
                  </span>
                  <span className="font-bold text-[#F5F5F5]">
                    {currentData.usage.ordersThisMonth.current} / {currentData.usage.ordersThisMonth.limit}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#0D0F12] overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all"
                    style={{ width: `${currentData.usage.ordersThisMonth.percent}%` }}
                  />
                </div>
                <p className="text-[10px] text-[#A1A1AA] mt-1">{currentData.usage.ordersThisMonth.percent}% used</p>
              </div>
            </div>
          </div>
        )}

        {/* Pricing Plan Selection Matrix */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold text-[#F5F5F5]">Available Subscription Plans</h3>
              <p className="text-xs text-[#A1A1AA]">Choose the plan that fits your restaurant scale and operational needs</p>
            </div>

            {/* Billing Cycle Switcher */}
            <div className="flex items-center p-1 bg-[#151719] rounded-xl border border-[#292B2F]">
              <button
                type="button"
                onClick={() => setBillingCycle('MONTHLY')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition ${
                  billingCycle === 'MONTHLY' ? 'bg-[#E6A52E] text-[#08090B] shadow-xs' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
              >
                Monthly Billing
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('YEARLY')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition flex items-center gap-1.5 ${
                  billingCycle === 'YEARLY' ? 'bg-[#E6A52E] text-[#08090B] shadow-xs' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
              >
                Annual Billing
                <span className="px-1.5 py-0.5 text-[9px] font-extrabold bg-emerald-500/20 text-emerald-400 rounded-full">
                  Save 20%
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {plans.map((p) => {
              const isCurrent = currentPlan?.tier === p.tier;
              const price = billingCycle === 'YEARLY' ? p.priceYearly : p.priceMonthly;

              return (
                <div
                  key={p.id}
                  className={`bg-[#151719] rounded-2xl border p-6 flex flex-col justify-between transition shadow-xl hover:border-[#E6A52E]/40 relative ${
                    isCurrent
                      ? 'border-[#E6A52E] ring-2 ring-[#E6A52E]/20'
                      : p.tier === 'PRO'
                      ? 'border-[#E6A52E]/50'
                      : 'border-[#292B2F]'
                  }`}
                >
                  {isCurrent && (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-[#E6A52E] text-[#08090B] text-[10px] font-bold uppercase tracking-wider shadow-xs">
                      Current Plan
                    </span>
                  )}

                  <div>
                    <div className="flex items-center justify-between">
                      <h4 className="text-base font-bold text-[#F5F5F5]">{p.name}</h4>
                      {p.tier === 'PRO' && (
                        <span className="px-2 py-0.5 rounded-md bg-[#E6A52E]/15 text-[#E6A52E] border border-[#E6A52E]/30 text-[10px] font-bold">
                          Most Popular
                        </span>
                      )}
                    </div>

                    <div className="mt-4">
                      <span className="text-3xl font-extrabold text-[#F5F5F5]">${price}</span>
                      <span className="text-xs text-[#A1A1AA] font-medium">
                        {' '}/ {billingCycle === 'YEARLY' ? 'year' : 'month'}
                      </span>
                    </div>

                    {/* Features list */}
                    <ul className="mt-6 space-y-2.5 text-xs text-[#A1A1AA]">
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Up to <strong className="text-[#F5F5F5]">{p.maxTables} Tables</strong></span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Up to <strong className="text-[#F5F5F5]">{p.maxStaff} Staff Accounts</strong></span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Up to <strong className="text-[#F5F5F5]">{p.maxBranches} Branch Location{p.maxBranches > 1 ? 's' : ''}</strong></span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Up to <strong className="text-[#F5F5F5]">{p.maxOrdersPerMonth.toLocaleString()} Orders/mo</strong></span>
                      </li>
                      <li className="flex items-center gap-2">
                        {p.hasAiFeatures ? (
                          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <X className="w-4 h-4 text-[#A1A1AA]/40 shrink-0" />
                        )}
                        <span className={p.hasAiFeatures ? 'font-medium text-[#F5F5F5]' : 'text-[#A1A1AA]/50 line-through'}>
                          AI Recommendations & BI
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        {p.hasIntegrations ? (
                          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <X className="w-4 h-4 text-[#A1A1AA]/40 shrink-0" />
                        )}
                        <span className={p.hasIntegrations ? 'font-medium text-[#F5F5F5]' : 'text-[#A1A1AA]/50 line-through'}>
                          Printers & Hardware APIs
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        {p.hasAdvancedAnalytics ? (
                          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <X className="w-4 h-4 text-[#A1A1AA]/40 shrink-0" />
                        )}
                        <span className={p.hasAdvancedAnalytics ? 'font-medium text-[#F5F5F5]' : 'text-[#A1A1AA]/50 line-through'}>
                          Demand Forecasting Engine
                        </span>
                      </li>
                    </ul>
                  </div>

                  <div className="mt-8">
                    <button
                      type="button"
                      onClick={() => handleUpgrade(p.tier)}
                      disabled={isCurrent || isUpgrading}
                      className={`w-full py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                        isCurrent
                          ? 'bg-[#1B1D20] text-[#A1A1AA] border border-[#292B2F] cursor-default'
                          : p.tier === 'PRO'
                          ? 'bg-[#E6A52E] hover:bg-[#F3BA49] text-[#08090B] shadow-md'
                          : 'bg-[#1B1D20] hover:bg-[#E6A52E] text-[#F5F5F5] hover:text-[#08090B] border border-[#292B2F] shadow-xs'
                      }`}
                    >
                      {isCurrent ? (
                        'Active Plan'
                      ) : (
                        <>
                          <span>Switch to {p.name}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
