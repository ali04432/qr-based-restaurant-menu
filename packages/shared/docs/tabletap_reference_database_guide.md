# TableTap Reference Database — Guide

## What this is

This is a reference database design for a restaurant ordering and operations system. The companion SQL script creates an **isolated PostgreSQL schema named `tabletap_demo`**. It does not alter the existing `public` tables and does not insert real staff credentials, orders, payments, or customer records.

**Use a separate Neon development branch or a local PostgreSQL database. Do not run it in the production branch.** The existing production system already has its own 34-table schema; this is a clean example/reference design, not a replacement migration for that project.

## Main table groups

| Area | Tables | Purpose |
|---|---|---|
| Restaurant tenancy | `restaurants`, `branches` | Separate restaurants and their locations |
| Identity and access | `users`, `roles`, `permissions`, `role_permissions`, `user_role_assignments`, `platform_super_admin` | Individual employee accounts, role assignment, granular permissions, one platform owner slot |
| Dynamic modules | `module_catalog`, `restaurant_module_settings`, `feature_catalog`, `restaurant_feature_settings` | Register modules/features and enable already-deployed functionality per restaurant |
| Customer and menu | `customers`, `menu_categories`, `menu_items`, `modifier_groups`, `modifier_options`, `menu_item_modifier_groups` | Customer profiles, dishes, categories and per-item modifiers |
| Service | `dining_tables`, `orders`, `order_items`, `order_item_modifiers`, `order_status_history` | Dine-in/takeaway/delivery order and immutable item snapshots |
| Kitchen | `kitchen_tickets`, `kitchen_ticket_items` | Send order lines to kitchen stations and track preparation |
| Payments | `payments`, `payment_refunds` | Multiple payment methods, partial payments and refunds |
| Inventory | `inventory_items`, `inventory_movements` | Branch stock balances and auditable stock movements |
| Platform operations | `notifications`, `audit_logs` | User notifications and administrative audit trail |

## End-to-end order flow

1. **Menu setup:** Admin maintains categories, menu items, prices, availability and modifier groups/options.
2. **Customer order:** Customer chooses a branch, order type (dine-in, takeaway or delivery), items, quantities and modifiers. The application creates an `orders` row with `PENDING`, creates `order_items` and modifier snapshots, and writes `order_status_history` in one database transaction.
3. **Confirmation:** An authorized Admin/Manager/Waiter confirms the order. The application updates the order status and writes a history row.
4. **Kitchen dispatch:** The application creates a `kitchen_tickets` row and corresponding `kitchen_ticket_items` rows for the relevant preparation station.
5. **Chef preparation:** A Chef updates ticket item states from `QUEUED` to `PREPARING` to `READY`. The application aggregates ticket/item states and updates the order to `READY` when all required items are ready.
6. **Waiter service:** A Waiter assigned to the correct branch/table marks the order `SERVED`. The serving user is recorded in the order/action audit trail.
7. **Cashier payment:** A Cashier records one or more `payments`. Only successful payments count toward the paid amount. The application calculates remaining balance and updates `payment_status`.
8. **Completion:** When service is complete and the required amount is successfully paid, the application moves the order to `COMPLETED`, records `completed_at`, and writes a status-history row.
9. **Inventory:** When an order is fulfilled (or at the restaurant's configured consumption point), the application creates `inventory_movements` rows and updates stock balances inside a transaction. Do not subtract stock twice if an order is retried.
10. **Audit:** Privileged changes, role assignments, refunds, stock adjustments and sensitive operations write to `audit_logs`.

For takeaway/delivery, the restaurant may collect payment before handoff. The transition rules belong in the application service layer and should be explicit, validated and transactional.

## Dynamic roles and permissions

- An employee has one account in `users`, with a unique case-insensitive email and a securely hashed password.
- A user can have scoped role assignments in `user_role_assignments` (platform, restaurant or branch scope).
- A role contains no hard-coded permission list in the frontend. Its permissions are linked through `role_permissions` to `permissions`.
- The seed roles are `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `CHEF`, `WAITER` and `CASHIER`.
- `platform_super_admin` is a singleton slot: its primary key is constrained to `1`, so at most one account can be assigned there. It is intentionally empty in the sample. The application must verify the owner and ensure that the user also has the platform Super Admin role assignment before inserting the singleton row.
- Do not let a normal Admin create or assign `SUPER_ADMIN`, platform-level permissions, or permissions higher than their own authority. Enforce that on the backend, not merely in the UI.

### What Admin can add dynamically

An authorized Admin can create a new **role** (e.g., `SHIFT_SUPERVISOR`) and grant it only from an approved set of existing permissions. Admin can also enable or disable a module/feature that is already deployed and marked `code_available = true` / `implementation_status = 'AVAILABLE'`.

A database row cannot create a new working page, API endpoint, business rule or background job by itself. A genuinely new functional module must first be implemented, tested and deployed by developers; afterward it can be registered in the catalog and enabled by an authorized Admin. Keep these two actions distinct.

## Security notes

1. Passwords: store only a password hash generated by the backend (Argon2id preferred, or properly configured bcrypt). Never insert plaintext passwords.
2. Authorization: every API request must verify the authenticated user, active status, role, permission, restaurant and branch scope. Never trust a role value sent by the browser.
3. Tenant isolation: every restaurant/branch query must be scoped by the authenticated assignment. Add PostgreSQL RLS only after the application reliably sets tenant context per transaction/connection and policies are tested; turning RLS on without policies can break the app, while no RLS means application authorization must be correct.
4. Public API: do not expose the database owner credential to the browser. Use server-side APIs. Check Neon Data API grants/settings separately before claiming the database is private.
5. Email: unique index on `lower(email)` prevents case-variant duplicate accounts.
6. Audit: role changes, refunds, payment actions, inventory adjustments and feature toggles should be logged.
7. Transactions: order creation, payment reconciliation, inventory updates and role promotion should be atomic and idempotent where retries are possible.

## Safe usage

- Best: create a separate Neon development branch/database or local PostgreSQL instance for this reference schema.
- The SQL script uses `CREATE SCHEMA IF NOT EXISTS tabletap_demo` and creates tables under that schema. It does not run `ALTER`, `DROP`, `TRUNCATE`, or `DELETE` against your existing `public` schema.
- Do not merge this script directly into the existing Prisma-managed production database. For the real application, compare the reference design with `apps/api/prisma/schema.prisma` and plan additive Prisma migrations only after review and explicit approval.
- The script creates a sample restaurant, branch, category, menu items and tables, but no real users or credentials.

## Existing project relationship

The user's current TableTap project already has a production `public` schema with 34 tables and a `users` table. This reference schema is intentionally separated as `tabletap_demo`; it is for architecture learning and comparison. It is not a statement that the current application's 34-table schema should be replaced.
