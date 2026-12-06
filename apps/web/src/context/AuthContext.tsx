'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { UserRole, SafeUser, LoginInput } from '@qr-menu/shared';
import { apiClient } from '../lib/api-client';

interface AuthContextState {
  user: SafeUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: LoginInput & { rememberMe?: boolean }) => Promise<SafeUser>;
  logout: () => void;
  quickChefLogin: (restaurantId: string) => void;
  quickWaiterLogin: (restaurantId: string) => void;
  quickCashierLogin: (restaurantId: string) => void;
}

const AuthContext = createContext<AuthContextState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const storedToken =
      localStorage.getItem('qr_staff_token') ||
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('qr_staff_token') : null);

    if (!storedToken) {
      setIsLoading(false);
      return;
    }

    // Dev bypass: restore mock sessions without hitting the API
    if (storedToken === 'mock-chef-token') {
      const storedRestaurantId = localStorage.getItem('qr_mock_restaurant_id') || '1';
      const mockChef: SafeUser = {
        id: 'chef-dev-001',
        restaurantId: storedRestaurantId,
        name: 'Head Chef',
        email: 'chef@restaurant.com',
        role: UserRole.CHEF,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      setToken(storedToken);
      setUser(mockChef);
      setIsLoading(false);
      return;
    }

    if (storedToken === 'mock-waiter-token') {
      const storedRestaurantId = localStorage.getItem('qr_mock_restaurant_id') || '1';
      const mockWaiter: SafeUser = {
        id: 'waiter-dev-001',
        restaurantId: storedRestaurantId,
        name: 'Hamza Khan (Captain)',
        email: 'waiter@tabletap.com',
        role: UserRole.WAITER,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      setToken(storedToken);
      setUser(mockWaiter);
      setIsLoading(false);
      return;
    }

    if (storedToken === 'mock-cashier-token') {
      const storedRestaurantId = localStorage.getItem('qr_mock_restaurant_id') || '1';
      const mockCashier: SafeUser = {
        id: 'cashier-dev-001',
        restaurantId: storedRestaurantId,
        name: 'Bilal Ahmed (Lead Cashier)',
        email: 'cashier@tabletap.com',
        role: UserRole.CASHIER,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      setToken(storedToken);
      setUser(mockCashier);
      setIsLoading(false);
      return;
    }

    // Real token — verify with the API
    setToken(storedToken);
    apiClient.get<SafeUser>('/api/auth/me', { token: storedToken })
      .then((userData) => {
        setUser(userData);
        if (typeof document !== 'undefined') {
          document.cookie = `qr_staff_token=${storedToken}; path=/; max-age=86400; SameSite=Lax`;
          document.cookie = `qr_staff_role=${userData.role}; path=/; max-age=86400; SameSite=Lax`;
        }
      })
      .catch(() => {
        localStorage.removeItem('qr_staff_token');
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem('qr_staff_token');
        }
        setToken(null);
        setUser(null);
        if (typeof document !== 'undefined') {
          document.cookie = 'qr_staff_token=; path=/; max-age=0';
          document.cookie = 'qr_staff_role=; path=/; max-age=0';
        }
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, []);

  const login = async (credentials: LoginInput & { rememberMe?: boolean }): Promise<SafeUser> => {
    const { rememberMe = true, ...authCredentials } = credentials;
    const data = await apiClient.post<{ user: SafeUser; accessToken: string }>(
      '/api/auth/login',
      authCredentials
    );
    setToken(data.accessToken);
    setUser(data.user);

    if (rememberMe) {
      localStorage.setItem('qr_staff_token', data.accessToken);
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('qr_staff_token');
      }
    } else {
      localStorage.removeItem('qr_staff_token');
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('qr_staff_token', data.accessToken);
      }
    }

    if (typeof document !== 'undefined') {
      const isHttps = window.location.protocol === 'https:';
      const secureFlag = isHttps ? '; Secure' : '';
      const maxAgeAttr = rememberMe ? '; max-age=86400' : '';
      document.cookie = `qr_staff_token=${data.accessToken}; path=/${maxAgeAttr}; SameSite=Lax${secureFlag}`;
      document.cookie = `qr_staff_role=${data.user.role}; path=/${maxAgeAttr}; SameSite=Lax${secureFlag}`;
    }

    return data.user;
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('qr_staff_token');
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('qr_staff_token');
    }
    if (typeof document !== 'undefined') {
      document.cookie = 'qr_staff_token=; path=/; max-age=0';
      document.cookie = 'qr_staff_role=; path=/; max-age=0';
    }
  };

  // Quick session simulator for KDS dev/testing without a real login
  const quickChefLogin = (restaurantId: string) => {
    const mockChef: SafeUser = {
      id: 'chef-dev-001',
      restaurantId,
      name: 'Head Chef',
      email: 'chef@restaurant.com',
      role: UserRole.CHEF,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    setUser(mockChef);
    setToken('mock-chef-token');
    localStorage.setItem('qr_staff_token', 'mock-chef-token');
    // Persist the restaurantId so the mock session can be restored on refresh
    localStorage.setItem('qr_mock_restaurant_id', restaurantId);
  };

  // Quick session simulator for Waiter dev/testing without a real login
  const quickWaiterLogin = (restaurantId: string) => {
    const mockWaiter: SafeUser = {
      id: 'waiter-dev-001',
      restaurantId,
      name: 'Hamza Khan (Captain)',
      email: 'waiter@tabletap.com',
      role: UserRole.WAITER,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    setUser(mockWaiter);
    setToken('mock-waiter-token');
    localStorage.setItem('qr_staff_token', 'mock-waiter-token');
    localStorage.setItem('qr_mock_restaurant_id', restaurantId);
  };

  // Quick session simulator for Cashier dev/testing without a real login
  const quickCashierLogin = (restaurantId: string) => {
    const mockCashier: SafeUser = {
      id: 'cashier-dev-001',
      restaurantId,
      name: 'Bilal Ahmed (Lead Cashier)',
      email: 'cashier@tabletap.com',
      role: UserRole.CASHIER,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    setUser(mockCashier);
    setToken('mock-cashier-token');
    localStorage.setItem('qr_staff_token', 'mock-cashier-token');
    localStorage.setItem('qr_mock_restaurant_id', restaurantId);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!user && !!token,
        isLoading,
        login,
        logout,
        quickChefLogin,
        quickWaiterLogin,
        quickCashierLogin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuthContext() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuthContext must be used within an AuthProvider');
  }
  return context;
}
