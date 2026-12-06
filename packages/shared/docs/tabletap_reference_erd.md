# TableTap Reference Data Model — Relationship Map

This map summarizes the key relations in `tabletap_demo`.

```mermaid
erDiagram
    RESTAURANTS ||--o{ BRANCHES : has
    RESTAURANTS ||--o{ MENU_CATEGORIES : has
    MENU_CATEGORIES ||--o{ MENU_ITEMS : contains
    RESTAURANTS ||--o{ CUSTOMERS : knows
    BRANCHES ||--o{ DINING_TABLES : contains
    RESTAURANTS ||--o{ USER_ROLE_ASSIGNMENTS : scopes
    USERS ||--o{ USER_ROLE_ASSIGNMENTS : receives
    ROLES ||--o{ USER_ROLE_ASSIGNMENTS : assigned
    ROLES ||--o{ ROLE_PERMISSIONS : grants
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : included
    USERS ||--o| PLATFORM_SUPER_ADMIN : may_be_owner
    RESTAURANTS ||--o{ ORDERS : receives
    BRANCHES ||--o{ ORDERS : fulfills
    CUSTOMERS ||--o{ ORDERS : places
    DINING_TABLES ||--o{ ORDERS : seats
    USERS ||--o{ ORDERS : creates
    ORDERS ||--|{ ORDER_ITEMS : contains
    MENU_ITEMS ||--o{ ORDER_ITEMS : snapshots
    ORDER_ITEMS ||--o{ ORDER_ITEM_MODIFIERS : has
    MODIFIER_GROUPS ||--o{ MODIFIER_OPTIONS : offers
    MENU_ITEMS ||--o{ MENU_ITEM_MODIFIER_GROUPS : configures
    MODIFIER_GROUPS ||--o{ MENU_ITEM_MODIFIER_GROUPS : attached
    ORDERS ||--o{ ORDER_STATUS_HISTORY : records
    ORDERS ||--o{ KITCHEN_TICKETS : sends
    KITCHEN_TICKETS ||--|{ KITCHEN_TICKET_ITEMS : contains
    ORDER_ITEMS ||--o{ KITCHEN_TICKET_ITEMS : prepares
    ORDERS ||--o{ PAYMENTS : paid_by
    PAYMENTS ||--o{ PAYMENT_REFUNDS : may_refund
    BRANCHES ||--o{ INVENTORY_ITEMS : stocks
    INVENTORY_ITEMS ||--o{ INVENTORY_MOVEMENTS : tracks
    MODULE_CATALOG ||--o{ FEATURE_CATALOG : contains
    RESTAURANTS ||--o{ RESTAURANT_MODULE_SETTINGS : configures
    MODULE_CATALOG ||--o{ RESTAURANT_MODULE_SETTINGS : enabled_for
    RESTAURANTS ||--o{ RESTAURANT_FEATURE_SETTINGS : configures
    FEATURE_CATALOG ||--o{ RESTAURANT_FEATURE_SETTINGS : enabled_for
```

Note: Mermaid's ER syntax is a conceptual overview; the SQL DDL is authoritative for nullable columns, indexes, checks and foreign keys.
