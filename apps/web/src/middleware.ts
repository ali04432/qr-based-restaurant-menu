import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Route permission rules mapping paths to allowed UserRoles
const ROUTE_PERMISSIONS: { pattern: RegExp; allowedRoles: string[] }[] = [
  // Super Admin only
  { pattern: /^\/admin\/super-admin/, allowedRoles: ['SUPER_ADMIN'] },

  // Admin & Super Admin only (system settings, tenant configuration, multi-branch, billing)
  { pattern: /^\/admin\/(settings|integrations|branches|subscription)/, allowedRoles: ['SUPER_ADMIN', 'ADMIN'] },

  // Kitchen Display (KDS)
  { pattern: /^\/kds/, allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'CHEF'] },
  { pattern: /^\/admin\/kitchen/, allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'CHEF'] },

  // Waiter & Cashier POS
  { pattern: /^\/waiter/, allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'WAITER'] },
  { pattern: /^\/admin\/waiter/, allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'WAITER', 'CASHIER'] },
  { pattern: /^\/cashier/, allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'CASHIER'] },

  // Payments
  { pattern: /^\/admin\/payments/, allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'CASHIER', 'WAITER'] },

  // Tables & QR
  { pattern: /^\/admin\/tables/, allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'WAITER'] },

  // Menu & Inventory
  { pattern: /^\/admin\/(menu|inventory)/, allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'CHEF'] },

  // Orders & Notifications (all authorized staff roles)
  { pattern: /^\/admin\/(orders|notifications)/, allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'CHEF', 'WAITER', 'CASHIER'] },

  // General Admin / Management modules (Executive Overview, Analytics, Reports, Staff, Feedback, Customers, Promotions, AI, AR, Events, Audit, Categories)
  { pattern: /^\/admin/, allowedRoles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER'] },
];

function getDefaultRoleRoute(role: string): string {
  switch (role) {
    case 'CHEF':
      return '/kds';
    case 'WAITER':
      return '/waiter';
    case 'CASHIER':
      return '/cashier';
    case 'SUPER_ADMIN':
    case 'ADMIN':
    case 'MANAGER':
    default:
      return '/admin';
  }
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Never intercept login pages
  if (pathname === '/login' || pathname === '/admin/login' || pathname === '/waiter/login') {
    return NextResponse.next();
  }

  // Check if route is a protected staff interface
  const isProtected =
    pathname.startsWith('/admin') ||
    pathname.startsWith('/kds') ||
    pathname.startsWith('/waiter') ||
    pathname.startsWith('/cashier');

  if (!isProtected) {
    return NextResponse.next();
  }

  const token = request.cookies.get('qr_staff_token')?.value;
  const role = request.cookies.get('qr_staff_role')?.value;

  // Unauthenticated requests are redirected to login
  if (!token) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Enforce role authorization if role cookie is set
  if (role) {
    for (const rule of ROUTE_PERMISSIONS) {
      if (rule.pattern.test(pathname)) {
        if (!rule.allowedRoles.includes(role)) {
          // Redirect unauthorized access to user's primary assigned panel
          const targetUrl = new URL(getDefaultRoleRoute(role), request.url);
          return NextResponse.redirect(targetUrl);
        }
        break;
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/kds/:path*',
    '/waiter/:path*',
    '/cashier/:path*',
  ],
};
