-- ============================================================================
-- TABLETAP REFERENCE DATABASE (ISOLATED DEMO SCHEMA)
-- PostgreSQL 15+ / Neon PostgreSQL
--
-- IMPORTANT:
--   * This script creates an isolated schema named tabletap_demo.
--   * It does NOT alter the existing public schema or the application's tables.
--   * It does NOT create employee accounts or store any real credentials.
--   * Run only in a separate development database/branch for learning/testing.
--   * Do NOT run this script against production unless you have reviewed it and
--     explicitly intend to create the isolated demo schema there.
--
-- Passwords must be securely hashed in the application (Argon2id preferred;
-- bcrypt is acceptable when configured appropriately). Never store plaintext.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS tabletap_demo;
SET search_path TO tabletap_demo, public;

-- ---------------------------------------------------------------------------
-- 1. TENANCY: restaurants and branches
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tabletap_demo.restaurants (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name            varchar(160) NOT NULL,
    slug            varchar(100) NOT NULL UNIQUE,
    currency        char(3) NOT NULL DEFAULT 'PKR',
    timezone        varchar(80) NOT NULL DEFAULT 'Asia/Karachi',
    is_active       boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tabletap_demo.branches (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id   uuid NOT NULL REFERENCES tabletap_demo.restaurants(id) ON DELETE RESTRICT,
    branch_code     varchar(40) NOT NULL,
    name            varchar(160) NOT NULL,
    address         text,
    timezone        varchar(80),
    is_active       boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (restaurant_id, branch_code),
    UNIQUE (id, restaurant_id)
);

-- ---------------------------------------------------------------------------
-- 2. IDENTITY, DYNAMIC ROLES, PERMISSIONS, MODULES AND FEATURE FLAGS
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tabletap_demo.users (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name       varchar(160) NOT NULL,
    email           varchar(255) NOT NULL,
    password_hash   varchar(255) NOT NULL,
    phone           varchar(40),
    status          varchar(20) NOT NULL DEFAULT 'ACTIVE'
                    CHECK (status IN ('ACTIVE', 'INVITED', 'INACTIVE', 'SUSPENDED')),
    last_login_at   timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Case-insensitive unique email: Ali@Example.com and ali@example.com are one identity.
CREATE UNIQUE INDEX IF NOT EXISTS tabletap_demo_users_email_lower_uq
    ON tabletap_demo.users (lower(email));

CREATE TABLE IF NOT EXISTS tabletap_demo.roles (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    role_key        varchar(80) NOT NULL UNIQUE,
    display_name    varchar(120) NOT NULL,
    scope           varchar(20) NOT NULL
                    CHECK (scope IN ('PLATFORM', 'RESTAURANT', 'BRANCH')),
    description     text,
    is_system       boolean NOT NULL DEFAULT false,
    is_active       boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tabletap_demo.permissions (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    permission_key  varchar(140) NOT NULL UNIQUE,
    module_key      varchar(80) NOT NULL,
    action          varchar(80) NOT NULL,
    description     text,
    is_active       boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tabletap_demo.role_permissions (
    role_id         uuid NOT NULL REFERENCES tabletap_demo.roles(id) ON DELETE CASCADE,
    permission_id   uuid NOT NULL REFERENCES tabletap_demo.permissions(id) ON DELETE CASCADE,
    created_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (role_id, permission_id)
);

-- A user may hold different roles at different restaurant/branch scopes.
CREATE TABLE IF NOT EXISTS tabletap_demo.user_role_assignments (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL REFERENCES tabletap_demo.users(id) ON DELETE RESTRICT,
    role_id         uuid NOT NULL REFERENCES tabletap_demo.roles(id) ON DELETE RESTRICT,
    assignment_scope varchar(20) NOT NULL
                    CHECK (assignment_scope IN ('PLATFORM', 'RESTAURANT', 'BRANCH')),
    restaurant_id   uuid REFERENCES tabletap_demo.restaurants(id) ON DELETE RESTRICT,
    branch_id       uuid,
    assigned_by     uuid REFERENCES tabletap_demo.users(id) ON DELETE SET NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    CHECK (
        (assignment_scope = 'PLATFORM' AND restaurant_id IS NULL AND branch_id IS NULL)
        OR
        (assignment_scope = 'RESTAURANT' AND restaurant_id IS NOT NULL AND branch_id IS NULL)
        OR
        (assignment_scope = 'BRANCH' AND restaurant_id IS NOT NULL AND branch_id IS NOT NULL)
    ),
    FOREIGN KEY (branch_id, restaurant_id)
        REFERENCES tabletap_demo.branches(id, restaurant_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS tabletap_demo_user_role_scope_uq
    ON tabletap_demo.user_role_assignments (
        user_id,
        role_id,
        COALESCE(restaurant_id, '00000000-0000-0000-0000-000000000000'::uuid),
        COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid)
    );

CREATE INDEX IF NOT EXISTS tabletap_demo_user_role_user_idx
    ON tabletap_demo.user_role_assignments(user_id);

-- Enforces at most ONE platform Super Admin account in this reference design.
-- The row is intentionally NOT seeded: assign the verified owner through a
-- controlled application bootstrap / reviewed transaction, not a public form.
CREATE TABLE IF NOT EXISTS tabletap_demo.platform_super_admin (
    singleton_id    smallint PRIMARY KEY DEFAULT 1 CHECK (singleton_id = 1),
    user_id         uuid NOT NULL UNIQUE REFERENCES tabletap_demo.users(id) ON DELETE RESTRICT,
    assigned_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tabletap_demo.module_catalog (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    module_key      varchar(80) NOT NULL UNIQUE,
    display_name    varchar(120) NOT NULL,
    route_path      varchar(255),
    description     text,
    code_available  boolean NOT NULL DEFAULT false,
    is_active       boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tabletap_demo.restaurant_module_settings (
    restaurant_id   uuid NOT NULL REFERENCES tabletap_demo.restaurants(id) ON DELETE CASCADE,
    module_id       uuid NOT NULL REFERENCES tabletap_demo.module_catalog(id) ON DELETE RESTRICT,
    is_enabled      boolean NOT NULL DEFAULT false,
    enabled_by      uuid REFERENCES tabletap_demo.users(id) ON DELETE SET NULL,
    updated_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (restaurant_id, module_id)
);

CREATE TABLE IF NOT EXISTS tabletap_demo.feature_catalog (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    feature_key     varchar(100) NOT NULL UNIQUE,
    module_id       uuid REFERENCES tabletap_demo.module_catalog(id) ON DELETE RESTRICT,
    display_name    varchar(140) NOT NULL,
    description     text,
    implementation_status varchar(24) NOT NULL DEFAULT 'NOT_DEPLOYED'
                    CHECK (implementation_status IN ('NOT_DEPLOYED', 'AVAILABLE', 'DEPRECATED')),
    created_by      uuid REFERENCES tabletap_demo.users(id) ON DELETE SET NULL,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tabletap_demo.restaurant_feature_settings (
    restaurant_id   uuid NOT NULL REFERENCES tabletap_demo.restaurants(id) ON DELETE CASCADE,
    feature_id      uuid NOT NULL REFERENCES tabletap_demo.feature_catalog(id) ON DELETE RESTRICT,
    is_enabled      boolean NOT NULL DEFAULT false,
    enabled_by      uuid REFERENCES tabletap_demo.users(id) ON DELETE SET NULL,
    updated_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (restaurant_id, feature_id)
);

-- ---------------------------------------------------------------------------
-- 3. CUSTOMER, MENU AND MODIFIERS
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tabletap_demo.customers (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id   uuid NOT NULL REFERENCES tabletap_demo.restaurants(id) ON DELETE RESTRICT,
    full_name       varchar(160) NOT NULL,
    email           varchar(255),
    phone           varchar(40),
    notes           text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tabletap_demo_customers_restaurant_idx
    ON tabletap_demo.customers(restaurant_id);
CREATE INDEX IF NOT EXISTS tabletap_demo_customers_phone_idx
    ON tabletap_demo.customers(restaurant_id, phone);

CREATE TABLE IF NOT EXISTS tabletap_demo.menu_categories (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id   uuid NOT NULL REFERENCES tabletap_demo.restaurants(id) ON DELETE RESTRICT,
    name            varchar(120) NOT NULL,
    slug            varchar(140) NOT NULL,
    display_order   integer NOT NULL DEFAULT 0,
    is_active       boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (restaurant_id, slug),
    UNIQUE (id, restaurant_id)
);

CREATE TABLE IF NOT EXISTS tabletap_demo.menu_items (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id   uuid NOT NULL REFERENCES tabletap_demo.restaurants(id) ON DELETE RESTRICT,
    category_id     uuid NOT NULL,
    sku             varchar(80) NOT NULL,
    name            varchar(160) NOT NULL,
    description     text,
    base_price      numeric(12,2) NOT NULL CHECK (base_price >= 0),
    preparation_station varchar(80) NOT NULL DEFAULT 'HOT_KITCHEN',
    preparation_minutes integer CHECK (preparation_minutes IS NULL OR preparation_minutes >= 0),
    image_url       text,
    is_available    boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (restaurant_id, sku),
    UNIQUE (id, restaurant_id),
    FOREIGN KEY (category_id, restaurant_id)
        REFERENCES tabletap_demo.menu_categories(id, restaurant_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS tabletap_demo_menu_items_category_idx
    ON tabletap_demo.menu_items(category_id);

CREATE TABLE IF NOT EXISTS tabletap_demo.modifier_groups (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id   uuid NOT NULL REFERENCES tabletap_demo.restaurants(id) ON DELETE RESTRICT,
    name            varchar(120) NOT NULL,
    min_select      integer NOT NULL DEFAULT 0 CHECK (min_select >= 0),
    max_select      integer NOT NULL DEFAULT 1 CHECK (max_select >= 1),
    is_required     boolean NOT NULL DEFAULT false,
    is_active       boolean NOT NULL DEFAULT true,
    CHECK (max_select >= min_select)
);

CREATE TABLE IF NOT EXISTS tabletap_demo.modifier_options (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        uuid NOT NULL REFERENCES tabletap_demo.modifier_groups(id) ON DELETE RESTRICT,
    name            varchar(120) NOT NULL,
    price_delta     numeric(12,2) NOT NULL DEFAULT 0,
    is_available    boolean NOT NULL DEFAULT true,
    UNIQUE (group_id, name)
);

CREATE TABLE IF NOT EXISTS tabletap_demo.menu_item_modifier_groups (
    menu_item_id    uuid NOT NULL REFERENCES tabletap_demo.menu_items(id) ON DELETE CASCADE,
    modifier_group_id uuid NOT NULL REFERENCES tabletap_demo.modifier_groups(id) ON DELETE RESTRICT,
    display_order   integer NOT NULL DEFAULT 0,
    PRIMARY KEY (menu_item_id, modifier_group_id)
);

-- ---------------------------------------------------------------------------
-- 4. DINING TABLES AND ORDER LIFECYCLE
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tabletap_demo.dining_tables (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id       uuid NOT NULL REFERENCES tabletap_demo.branches(id) ON DELETE RESTRICT,
    table_number    varchar(30) NOT NULL,
    capacity        integer NOT NULL DEFAULT 2 CHECK (capacity > 0),
    status          varchar(24) NOT NULL DEFAULT 'AVAILABLE'
                    CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'RESERVED', 'OUT_OF_SERVICE')),
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (branch_id, table_number),
    UNIQUE (id, branch_id)
);

CREATE TABLE IF NOT EXISTS tabletap_demo.orders (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id   uuid NOT NULL REFERENCES tabletap_demo.restaurants(id) ON DELETE RESTRICT,
    branch_id       uuid NOT NULL,
    order_number    varchar(50) NOT NULL,
    customer_id     uuid REFERENCES tabletap_demo.customers(id) ON DELETE SET NULL,
    dining_table_id uuid,
    order_type      varchar(20) NOT NULL CHECK (order_type IN ('DINE_IN', 'TAKEAWAY', 'DELIVERY')),
    status          varchar(24) NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING', 'CONFIRMED', 'IN_PREPARATION', 'READY', 'SERVED', 'COMPLETED', 'CANCELLED')),
    payment_status  varchar(24) NOT NULL DEFAULT 'UNPAID'
                    CHECK (payment_status IN ('UNPAID', 'PARTIALLY_PAID', 'PAID', 'REFUNDED', 'PARTIALLY_REFUNDED')),
    created_by      uuid REFERENCES tabletap_demo.users(id) ON DELETE SET NULL,
    assigned_waiter_id uuid REFERENCES tabletap_demo.users(id) ON DELETE SET NULL,
    notes           text,
    subtotal        numeric(12,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
    discount_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    tax_amount      numeric(12,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
    service_charge  numeric(12,2) NOT NULL DEFAULT 0 CHECK (service_charge >= 0),
    total_amount    numeric(12,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    currency        char(3) NOT NULL DEFAULT 'PKR',
    placed_at       timestamptz NOT NULL DEFAULT now(),
    confirmed_at    timestamptz,
    ready_at        timestamptz,
    served_at       timestamptz,
    completed_at    timestamptz,
    cancelled_at    timestamptz,
    updated_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (branch_id, order_number),
    FOREIGN KEY (branch_id, restaurant_id)
        REFERENCES tabletap_demo.branches(id, restaurant_id) ON DELETE RESTRICT,
    FOREIGN KEY (dining_table_id, branch_id)
        REFERENCES tabletap_demo.dining_tables(id, branch_id) ON DELETE RESTRICT,
    CHECK (
        (order_type = 'DINE_IN' AND dining_table_id IS NOT NULL)
        OR
        (order_type IN ('TAKEAWAY', 'DELIVERY') AND dining_table_id IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS tabletap_demo_orders_branch_status_idx
    ON tabletap_demo.orders(branch_id, status, placed_at DESC);
CREATE INDEX IF NOT EXISTS tabletap_demo_orders_customer_idx
    ON tabletap_demo.orders(customer_id, placed_at DESC);

CREATE TABLE IF NOT EXISTS tabletap_demo.order_items (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        uuid NOT NULL REFERENCES tabletap_demo.orders(id) ON DELETE RESTRICT,
    menu_item_id    uuid REFERENCES tabletap_demo.menu_items(id) ON DELETE SET NULL,
    item_name_snapshot varchar(160) NOT NULL,
    sku_snapshot    varchar(80),
    quantity        integer NOT NULL CHECK (quantity > 0),
    unit_price      numeric(12,2) NOT NULL CHECK (unit_price >= 0),
    line_subtotal   numeric(12,2) NOT NULL CHECK (line_subtotal >= 0),
    special_instructions text,
    item_status     varchar(24) NOT NULL DEFAULT 'QUEUED'
                    CHECK (item_status IN ('QUEUED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED')),
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tabletap_demo_order_items_order_idx
    ON tabletap_demo.order_items(order_id);

CREATE TABLE IF NOT EXISTS tabletap_demo.order_item_modifiers (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_item_id   uuid NOT NULL REFERENCES tabletap_demo.order_items(id) ON DELETE RESTRICT,
    modifier_option_id uuid REFERENCES tabletap_demo.modifier_options(id) ON DELETE SET NULL,
    group_name_snapshot varchar(120) NOT NULL,
    option_name_snapshot varchar(120) NOT NULL,
    price_delta_snapshot numeric(12,2) NOT NULL DEFAULT 0,
    quantity        integer NOT NULL DEFAULT 1 CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS tabletap_demo.order_status_history (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        uuid NOT NULL REFERENCES tabletap_demo.orders(id) ON DELETE RESTRICT,
    from_status     varchar(24),
    to_status       varchar(24) NOT NULL,
    changed_by      uuid REFERENCES tabletap_demo.users(id) ON DELETE SET NULL,
    note            text,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tabletap_demo.kitchen_tickets (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        uuid NOT NULL REFERENCES tabletap_demo.orders(id) ON DELETE RESTRICT,
    branch_id       uuid NOT NULL REFERENCES tabletap_demo.branches(id) ON DELETE RESTRICT,
    ticket_number   varchar(50) NOT NULL,
    station_key     varchar(80) NOT NULL DEFAULT 'HOT_KITCHEN',
    status          varchar(24) NOT NULL DEFAULT 'OPEN'
                    CHECK (status IN ('OPEN', 'IN_PROGRESS', 'READY', 'CANCELLED')),
    created_at      timestamptz NOT NULL DEFAULT now(),
    started_at      timestamptz,
    ready_at        timestamptz,
    UNIQUE (branch_id, ticket_number),
    UNIQUE (order_id, station_key)
);

CREATE TABLE IF NOT EXISTS tabletap_demo.kitchen_ticket_items (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kitchen_ticket_id uuid NOT NULL REFERENCES tabletap_demo.kitchen_tickets(id) ON DELETE RESTRICT,
    order_item_id   uuid NOT NULL REFERENCES tabletap_demo.order_items(id) ON DELETE RESTRICT,
    quantity        integer NOT NULL CHECK (quantity > 0),
    status          varchar(24) NOT NULL DEFAULT 'QUEUED'
                    CHECK (status IN ('QUEUED', 'PREPARING', 'READY', 'CANCELLED')),
    started_at      timestamptz,
    ready_at        timestamptz,
    UNIQUE (kitchen_ticket_id, order_item_id)
);

-- ---------------------------------------------------------------------------
-- 5. PAYMENTS AND REFUNDS
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tabletap_demo.payments (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        uuid NOT NULL REFERENCES tabletap_demo.orders(id) ON DELETE RESTRICT,
    amount          numeric(12,2) NOT NULL CHECK (amount > 0),
    method          varchar(24) NOT NULL
                    CHECK (method IN ('CASH', 'CARD', 'BANK_TRANSFER', 'WALLET', 'ONLINE')),
    status          varchar(24) NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED', 'PARTIALLY_REFUNDED', 'REFUNDED')),
    provider_reference varchar(180),
    received_by     uuid REFERENCES tabletap_demo.users(id) ON DELETE SET NULL,
    paid_at         timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tabletap_demo_payments_order_idx
    ON tabletap_demo.payments(order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tabletap_demo.payment_refunds (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id      uuid NOT NULL REFERENCES tabletap_demo.payments(id) ON DELETE RESTRICT,
    amount          numeric(12,2) NOT NULL CHECK (amount > 0),
    reason          text NOT NULL,
    status          varchar(20) NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED')),
    processed_by    uuid REFERENCES tabletap_demo.users(id) ON DELETE SET NULL,
    processed_at    timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 6. INVENTORY AND STOCK MOVEMENTS
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tabletap_demo.inventory_items (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id   uuid NOT NULL REFERENCES tabletap_demo.restaurants(id) ON DELETE RESTRICT,
    branch_id       uuid NOT NULL,
    sku             varchar(80) NOT NULL,
    name            varchar(160) NOT NULL,
    unit            varchar(30) NOT NULL,
    quantity_on_hand numeric(14,3) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
    reorder_level   numeric(14,3) NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
    is_active       boolean NOT NULL DEFAULT true,
    updated_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (branch_id, sku),
    FOREIGN KEY (branch_id, restaurant_id)
        REFERENCES tabletap_demo.branches(id, restaurant_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS tabletap_demo.inventory_movements (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    inventory_item_id uuid NOT NULL REFERENCES tabletap_demo.inventory_items(id) ON DELETE RESTRICT,
    movement_type   varchar(24) NOT NULL
                    CHECK (movement_type IN ('PURCHASE', 'ORDER_CONSUMPTION', 'WASTE', 'ADJUSTMENT', 'RETURN')),
    quantity_change numeric(14,3) NOT NULL CHECK (quantity_change <> 0),
    reference_type  varchar(40),
    reference_id    uuid,
    note            text,
    performed_by    uuid REFERENCES tabletap_demo.users(id) ON DELETE SET NULL,
    created_at      timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 7. NOTIFICATIONS AND AUDIT TRAIL
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tabletap_demo.notifications (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid REFERENCES tabletap_demo.users(id) ON DELETE CASCADE,
    restaurant_id   uuid REFERENCES tabletap_demo.restaurants(id) ON DELETE CASCADE,
    title           varchar(180) NOT NULL,
    message         text NOT NULL,
    notification_type varchar(40) NOT NULL DEFAULT 'GENERAL',
    read_at         timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    CHECK (user_id IS NOT NULL OR restaurant_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS tabletap_demo_notifications_user_idx
    ON tabletap_demo.notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tabletap_demo.audit_logs (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id   uuid REFERENCES tabletap_demo.restaurants(id) ON DELETE SET NULL,
    branch_id       uuid REFERENCES tabletap_demo.branches(id) ON DELETE SET NULL,
    actor_user_id   uuid REFERENCES tabletap_demo.users(id) ON DELETE SET NULL,
    action          varchar(100) NOT NULL,
    entity_type     varchar(100) NOT NULL,
    entity_id       uuid,
    before_data     jsonb,
    after_data      jsonb,
    ip_address      inet,
    user_agent      text,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tabletap_demo_audit_logs_restaurant_idx
    ON tabletap_demo.audit_logs(restaurant_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 8. REFERENCE SEED DATA: roles, permissions, modules and feature catalog
-- No real users, emails, password hashes, orders or payments are inserted.
-- ---------------------------------------------------------------------------
INSERT INTO tabletap_demo.roles (role_key, display_name, scope, description, is_system)
VALUES
    ('SUPER_ADMIN', 'Super Admin', 'PLATFORM', 'Platform-wide owner and access administrator.', true),
    ('ADMIN', 'Admin', 'RESTAURANT', 'Restaurant-level administrator.', true),
    ('MANAGER', 'Manager', 'BRANCH', 'Branch operations manager.', true),
    ('CHEF', 'Chef', 'BRANCH', 'Kitchen preparation and ticket handling.', true),
    ('WAITER', 'Waiter', 'BRANCH', 'Floor service and order service workflow.', true),
    ('CASHIER', 'Cashier', 'BRANCH', 'Checkout, payment collection and permitted refunds.', true)
ON CONFLICT (role_key) DO NOTHING;

INSERT INTO tabletap_demo.permissions (permission_key, module_key, action, description)
VALUES
    ('platform.manage_restaurants', 'platform', 'manage_restaurants', 'Create and manage restaurant tenants.'),
    ('platform.manage_super_admin', 'platform', 'manage_super_admin', 'Manage the single platform owner assignment.'),
    ('roles.manage', 'access', 'manage_roles', 'Create restaurant roles and assign allowed permissions.'),
    ('staff.view', 'staff', 'view', 'View staff accounts.'),
    ('staff.create', 'staff', 'create', 'Invite or create staff accounts.'),
    ('staff.update', 'staff', 'update', 'Update staff profile and status.'),
    ('staff.assign_roles', 'staff', 'assign_roles', 'Assign permitted restaurant/branch roles.'),
    ('menu.view', 'menu', 'view', 'View menu.'),
    ('menu.manage', 'menu', 'manage', 'Manage categories, dishes and modifiers.'),
    ('orders.view', 'orders', 'view', 'View permitted orders.'),
    ('orders.create', 'orders', 'create', 'Create orders.'),
    ('orders.update_status', 'orders', 'update_status', 'Move an order through permitted statuses.'),
    ('kitchen.view', 'kitchen', 'view', 'View kitchen tickets.'),
    ('kitchen.update_ticket', 'kitchen', 'update_ticket', 'Update preparation status of assigned tickets.'),
    ('tables.view', 'tables', 'view', 'View dining tables.'),
    ('tables.manage', 'tables', 'manage', 'Manage table layout and availability.'),
    ('payments.view', 'payments', 'view', 'View permitted payments.'),
    ('payments.collect', 'payments', 'collect', 'Collect and record payments.'),
    ('payments.refund', 'payments', 'refund', 'Process authorized refunds.'),
    ('inventory.view', 'inventory', 'view', 'View inventory.'),
    ('inventory.manage', 'inventory', 'manage', 'Record stock movements and adjustments.'),
    ('reports.view', 'reports', 'view', 'View reports.'),
    ('reports.export', 'reports', 'export', 'Export permitted reports.'),
    ('settings.manage', 'settings', 'manage', 'Manage restaurant settings.'),
    ('features.manage', 'features', 'manage', 'Enable/disable deployed modules and features.')
ON CONFLICT (permission_key) DO NOTHING;

INSERT INTO tabletap_demo.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM tabletap_demo.roles r
CROSS JOIN tabletap_demo.permissions p
WHERE r.role_key = 'SUPER_ADMIN'
ON CONFLICT DO NOTHING;

INSERT INTO tabletap_demo.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM tabletap_demo.roles r
CROSS JOIN tabletap_demo.permissions p
WHERE r.role_key = 'ADMIN'
  AND p.permission_key NOT IN ('platform.manage_restaurants', 'platform.manage_super_admin')
ON CONFLICT DO NOTHING;

INSERT INTO tabletap_demo.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM tabletap_demo.roles r
JOIN (VALUES
    ('staff.view'), ('menu.view'), ('menu.manage'),
    ('orders.view'), ('orders.create'), ('orders.update_status'),
    ('kitchen.view'), ('tables.view'), ('tables.manage'),
    ('payments.view'), ('inventory.view'), ('inventory.manage'),
    ('reports.view'), ('settings.manage')
) AS allowed(permission_key) ON true
JOIN tabletap_demo.permissions p ON p.permission_key = allowed.permission_key
WHERE r.role_key = 'MANAGER'
ON CONFLICT DO NOTHING;

INSERT INTO tabletap_demo.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM tabletap_demo.roles r
JOIN (VALUES ('kitchen.view'), ('kitchen.update_ticket')) AS allowed(permission_key) ON true
JOIN tabletap_demo.permissions p ON p.permission_key = allowed.permission_key
WHERE r.role_key = 'CHEF'
ON CONFLICT DO NOTHING;

INSERT INTO tabletap_demo.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM tabletap_demo.roles r
JOIN (VALUES ('menu.view'), ('orders.view'), ('orders.create'), ('orders.update_status'), ('tables.view')) AS allowed(permission_key) ON true
JOIN tabletap_demo.permissions p ON p.permission_key = allowed.permission_key
WHERE r.role_key = 'WAITER'
ON CONFLICT DO NOTHING;

INSERT INTO tabletap_demo.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM tabletap_demo.roles r
JOIN (VALUES ('orders.view'), ('payments.view'), ('payments.collect'), ('payments.refund')) AS allowed(permission_key) ON true
JOIN tabletap_demo.permissions p ON p.permission_key = allowed.permission_key
WHERE r.role_key = 'CASHIER'
ON CONFLICT DO NOTHING;

INSERT INTO tabletap_demo.module_catalog (module_key, display_name, route_path, description, code_available)
VALUES
    ('dashboard', 'Dashboard', '/admin', 'Restaurant overview.', true),
    ('menu', 'Menu Management', '/admin/menu', 'Categories, menu items and modifiers.', true),
    ('orders', 'Orders', '/admin/orders', 'Order lifecycle and history.', true),
    ('kitchen', 'Kitchen Display', '/staff/kitchen', 'Kitchen tickets and preparation.', true),
    ('tables', 'Tables', '/admin/tables', 'Dining floor and table state.', true),
    ('payments', 'Payments', '/admin/payments', 'Collections and refunds.', true),
    ('staff', 'Staff', '/admin/staff', 'Employee accounts and role assignments.', true),
    ('inventory', 'Inventory', '/admin/inventory', 'Stock and stock movements.', true),
    ('reports', 'Reports', '/admin/reports', 'Operational and financial reporting.', true),
    ('settings', 'Settings', '/admin/settings', 'Restaurant configuration.', true),
    ('features', 'Feature Management', '/admin/features', 'Enable available features.', true),
    ('ai_assistant', 'AI Assistant', '/admin/ai', 'Optional AI capability.', false),
    ('ar_3d', '3D / AR', '/admin/ar', 'Food 3D preview and supported AR.', true)
ON CONFLICT (module_key) DO NOTHING;

INSERT INTO tabletap_demo.feature_catalog (feature_key, module_id, display_name, description, implementation_status)
SELECT v.feature_key, m.id, v.display_name, v.description, v.implementation_status
FROM (VALUES
    ('food_3d_viewer', 'ar_3d', 'Food 3D Viewer', 'Interactive food model viewer.', 'AVAILABLE'),
    ('android_ar', 'ar_3d', 'Android AR', 'AR entry point for supported Android devices.', 'AVAILABLE'),
    ('inventory_alerts', 'inventory', 'Low Stock Alerts', 'Low-stock notifications.', 'AVAILABLE'),
    ('ai_recommendations', 'ai_assistant', 'AI Recommendations', 'AI-assisted menu recommendations.', 'NOT_DEPLOYED')
) AS v(feature_key, module_key, display_name, description, implementation_status)
JOIN tabletap_demo.module_catalog m ON m.module_key = v.module_key
ON CONFLICT (feature_key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 9. SAFE DEMO TENANT AND MENU DATA (no employee credentials or transactions)
-- ---------------------------------------------------------------------------
INSERT INTO tabletap_demo.restaurants (id, name, slug, currency, timezone)
VALUES ('11111111-1111-4111-8111-111111111111', 'Example TableTap Restaurant', 'example-tabletap', 'PKR', 'Asia/Karachi')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO tabletap_demo.branches (id, restaurant_id, branch_code, name, address)
VALUES ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'MAIN', 'Main Branch', 'Demo address - not a real location')
ON CONFLICT (restaurant_id, branch_code) DO NOTHING;

INSERT INTO tabletap_demo.menu_categories (id, restaurant_id, name, slug, display_order)
VALUES
    ('33333333-3333-4333-8333-333333333331', '11111111-1111-4111-8111-111111111111', 'Main Course', 'main-course', 1),
    ('33333333-3333-4333-8333-333333333332', '11111111-1111-4111-8111-111111111111', 'Drinks', 'drinks', 2)
ON CONFLICT (restaurant_id, slug) DO NOTHING;

INSERT INTO tabletap_demo.menu_items (id, restaurant_id, category_id, sku, name, description, base_price, preparation_station)
VALUES
    ('44444444-4444-4444-8444-444444444441', '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333331', 'DEMO-BIRYANI', 'Chicken Biryani', 'Sample menu item for schema testing.', 450.00, 'HOT_KITCHEN'),
    ('44444444-4444-4444-8444-444444444442', '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333332', 'DEMO-WATER', 'Mineral Water', 'Sample menu item for schema testing.', 100.00, 'BAR')
ON CONFLICT (restaurant_id, sku) DO NOTHING;

INSERT INTO tabletap_demo.dining_tables (id, branch_id, table_number, capacity)
VALUES
    ('55555555-5555-4555-8555-555555555551', '22222222-2222-4222-8222-222222222222', 'T-01', 4),
    ('55555555-5555-4555-8555-555555555552', '22222222-2222-4222-8222-222222222222', 'T-02', 2)
ON CONFLICT (branch_id, table_number) DO NOTHING;

-- Seed module settings: modules with deployed code are enabled for this demo tenant.
INSERT INTO tabletap_demo.restaurant_module_settings (restaurant_id, module_id, is_enabled)
SELECT r.id, m.id, m.code_available
FROM tabletap_demo.restaurants r
CROSS JOIN tabletap_demo.module_catalog m
WHERE r.slug = 'example-tabletap'
ON CONFLICT (restaurant_id, module_id) DO NOTHING;

-- Seed feature settings only for features that are available in this reference app.
INSERT INTO tabletap_demo.restaurant_feature_settings (restaurant_id, feature_id, is_enabled)
SELECT r.id, f.id, (f.implementation_status = 'AVAILABLE')
FROM tabletap_demo.restaurants r
CROSS JOIN tabletap_demo.feature_catalog f
WHERE r.slug = 'example-tabletap'
ON CONFLICT (restaurant_id, feature_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 10. QUICK VERIFICATION QUERIES
-- ---------------------------------------------------------------------------
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema = 'tabletap_demo' AND table_type = 'BASE TABLE'
-- ORDER BY table_name;
--
-- SELECT role_key, display_name, scope, is_system
-- FROM tabletap_demo.roles ORDER BY role_key;
--
-- SELECT r.role_key, p.permission_key
-- FROM tabletap_demo.role_permissions rp
-- JOIN tabletap_demo.roles r ON r.id = rp.role_id
-- JOIN tabletap_demo.permissions p ON p.id = rp.permission_id
-- ORDER BY r.role_key, p.permission_key;
--
-- SELECT module_key, display_name, code_available, is_active
-- FROM tabletap_demo.module_catalog ORDER BY module_key;
--
-- SELECT * FROM tabletap_demo.platform_super_admin;
-- Expected initially: zero rows; no demo Super Admin account is created.

-- End of reference schema.
