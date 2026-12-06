import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';

import './globals.css';

import { TableProvider } from '../context/TableContext';
import { CartProvider } from '../context/CartContext';
import { FavoritesProvider } from '../context/FavoritesContext';
import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';

// Opt out of static prerendering globally — this SaaS app is fully dynamic
// (real-time orders, auth tokens, QR session params, useSearchParams everywhere)
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: {
    default: 'TableTap',
    template: '%s | TableTap',
  },
  description:
    'Scan, order, and track — a seamless QR-based restaurant dining experience.',
  keywords: [
    'restaurant',
    'QR menu',
    'digital menu',
    'online ordering',
    'food ordering',
    'TableTap',
  ],
  authors: [{ name: 'TableTap' }],
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: 'TableTap',
    description:
      'Scan, order, and track — a seamless QR-based restaurant dining experience.',
    siteName: 'TableTap',
    type: 'website',
    images: [{ url: '/images/tabletap-logo.png', width: 933, height: 988, alt: 'TableTap logo' }],
  },
  twitter: {
    card: 'summary',
    title: 'TableTap',
    description:
      'Scan, order, and track — a seamless QR-based restaurant dining experience.',
    images: ['/images/tabletap-logo.png'],
  },
  icons: {
    icon: '/images/tabletap-logo.png',
    apple: '/images/tabletap-logo.png',
  },
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#08090B',
};

interface RootLayoutProps {
  children: React.ReactNode;
}

export default function RootLayout({
  children,
}: RootLayoutProps) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="bg-bg-page text-text-primary antialiased">
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-bg-page text-text-primary">
              Loading app...
            </div>
          }
        >
          <ThemeProvider>
            <AuthProvider>
              <TableProvider>
                <CartProvider>
                  <FavoritesProvider>
                    {children}
                  </FavoritesProvider>
                </CartProvider>
              </TableProvider>
            </AuthProvider>
          </ThemeProvider>
        </Suspense>
      </body>
    </html>
  );
}
