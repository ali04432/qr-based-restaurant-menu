import { prisma } from '../../config/database';
import { hashPassword, comparePassword } from './password.service';
import { signToken } from './jwt.service';
import { AppError, errors } from '../../middleware/error.middleware';
import { CreateUserInput, LoginInput, AuthResponse, SafeUser, UserRole } from '@qr-menu/shared';

// ============================================================
// Authentication Service
// Orchestrates user registration, login, and token refresh.
// This is a stub with the core structure — full implementation
// in later phases when login UI is built.
// ============================================================

/**
 * Register a new staff user.
 * Password is hashed before storage.
 */
export async function registerUser(input: CreateUserInput): Promise<SafeUser> {
  const normalizedEmail = input.email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (existing) {
    throw new AppError('A user with this email already exists', 409, 'CONFLICT');
  }

  // Enforce single Super Admin uniqueness
  if (input.role === UserRole.SUPER_ADMIN) {
    const existingSuperAdmin = await prisma.user.findFirst({
      where: { role: 'SUPER_ADMIN' },
      select: { id: true },
    });
    if (existingSuperAdmin) {
      throw new AppError(
        'Only one authorized Super Admin account is permitted on the platform.',
        409,
        'SUPER_ADMIN_EXISTS'
      );
    }
  }

  const passwordHash = await hashPassword(input.password);

  const user = await prisma.user.create({
    data: {
      restaurantId: input.restaurantId ?? null,
      name: input.name,
      email: normalizedEmail,
      passwordHash,
      role: input.role as import('@prisma/client').UserRole,
    },
    select: {
      id: true,
      restaurantId: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return {
    ...user,
    role: user.role as unknown as UserRole,
  };
}

/**
 * Authenticate a user with email and password.
 * Returns an AuthResponse containing the safe user and a signed JWT.
 */
export async function loginUser(input: LoginInput): Promise<AuthResponse> {
  const normalizedEmail = input.email.trim().toLowerCase();

  let user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (!user) {
    user = await prisma.user.findFirst({
      where: {
        email: {
          equals: input.email.trim(),
          mode: 'insensitive',
        },
      },
    });
  }

  if (!user) {
    // Use a generic message to avoid user enumeration attacks
    throw errors.unauthorized('Invalid email or password');
  }

  if (user.status && (user.status as string) !== 'ACTIVE') {
    throw new AppError('Account is inactive or suspended. Please contact management.', 403, 'ACCOUNT_DISABLED');
  }

  const isPasswordValid = await comparePassword(input.password, user.passwordHash);
  if (!isPasswordValid) {
    throw errors.unauthorized('Invalid email or password');
  }

  // Security: Enforce that selected role matches the verified role in the database.
  // Staff roles (CHEF, WAITER, CASHIER, MANAGER) cannot gain access under Super Admin.
  // Legacy ADMIN accounts are accepted on the SUPER_ADMIN selector for backward compatibility.
  if (input.selectedRole) {
    const isSuperAdminSelection = input.selectedRole === 'SUPER_ADMIN';
    const isAuthorizedAdminAccount =
      (user.role as string) === 'SUPER_ADMIN' || (user.role as string) === 'ADMIN';
    const roleMatches = isSuperAdminSelection
      ? isAuthorizedAdminAccount
      : input.selectedRole === user.role;

    if (!roleMatches) {
      throw new AppError(
        'Selected role does not match your account. Please select your assigned role and try again.',
        403,
        'ROLE_MISMATCH'
      );
    }
  }

  const safeUser: SafeUser = {
    id: user.id,
    restaurantId: user.restaurantId,
    name: user.name,
    email: user.email,
    role: user.role as unknown as UserRole,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };

  const accessToken = signToken({
    sub: user.id,
    email: user.email,
    role: user.role as unknown as UserRole,
    restaurantId: user.restaurantId,
  });

  return { user: safeUser, accessToken };
}
