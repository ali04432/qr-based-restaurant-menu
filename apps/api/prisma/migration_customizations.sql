-- ==============================================================================
-- FOOD CUSTOMIZATION & INGREDIENT MODIFIER SYSTEM — AUDITED ADDITIVE MIGRATION SQL
-- Database: PostgreSQL (Neon Serverless)
-- Project: Silver Sapoon Restaurant OS
-- Authoritative Schema: apps/api/prisma/schema.prisma
-- Safety Guarantee: 100% Additive. No DROP TABLE, no ALTER of existing columns,
--                   no TRUNCATE, no modifications to existing order or menu tables.
-- DO NOT EXECUTE DIRECTLY: Staged migration file for pre-migration safety review.
-- ==============================================================================

-- ==============================================================================
-- 1. ENUMS (Schema-Scoped Existence Check & Complete Label Validation)
-- ==============================================================================

-- Enum 1: ModifierSelectionType ('SINGLE', 'MULTI')
DO $$
DECLARE
    v_schema text := current_schema();
    v_exists boolean;
    v_missing text;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE t.typname = 'ModifierSelectionType'
          AND n.nspname = v_schema
    ) INTO v_exists;

    IF NOT v_exists THEN
        EXECUTE format('CREATE TYPE %I."ModifierSelectionType" AS ENUM (''SINGLE'', ''MULTI'')', v_schema);
    ELSE
        WITH expected(lbl) AS (
            VALUES ('SINGLE'), ('MULTI')
        ),
        actual(lbl) AS (
            SELECT e.enumlabel
            FROM pg_enum e
            JOIN pg_type t ON t.oid = e.enumtypid
            JOIN pg_namespace n ON n.oid = t.typnamespace
            WHERE t.typname = 'ModifierSelectionType'
              AND n.nspname = v_schema
        )
        SELECT string_agg(expected.lbl, ', ') INTO v_missing
        FROM expected
        LEFT JOIN actual ON expected.lbl = actual.lbl
        WHERE actual.lbl IS NULL;

        IF v_missing IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Enum Check Failed: Enum "ModifierSelectionType" exists in schema "%" but is missing required label(s): %', v_schema, v_missing;
        END IF;
    END IF;
END $$;

-- Enum 2: ModifierGroupType ('INGREDIENT', 'FREE_EXTRA', 'PAID_EXTRA', 'CHOICE', 'VARIANT')
DO $$
DECLARE
    v_schema text := current_schema();
    v_exists boolean;
    v_missing text;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE t.typname = 'ModifierGroupType'
          AND n.nspname = v_schema
    ) INTO v_exists;

    IF NOT v_exists THEN
        EXECUTE format('CREATE TYPE %I."ModifierGroupType" AS ENUM (''INGREDIENT'', ''FREE_EXTRA'', ''PAID_EXTRA'', ''CHOICE'', ''VARIANT'')', v_schema);
    ELSE
        WITH expected(lbl) AS (
            VALUES ('INGREDIENT'), ('FREE_EXTRA'), ('PAID_EXTRA'), ('CHOICE'), ('VARIANT')
        ),
        actual(lbl) AS (
            SELECT e.enumlabel
            FROM pg_enum e
            JOIN pg_type t ON t.oid = e.enumtypid
            JOIN pg_namespace n ON n.oid = t.typnamespace
            WHERE t.typname = 'ModifierGroupType'
              AND n.nspname = v_schema
        )
        SELECT string_agg(expected.lbl, ', ') INTO v_missing
        FROM expected
        LEFT JOIN actual ON expected.lbl = actual.lbl
        WHERE actual.lbl IS NULL;

        IF v_missing IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Enum Check Failed: Enum "ModifierGroupType" exists in schema "%" but is missing required label(s): %', v_schema, v_missing;
        END IF;
    END IF;
END $$;

-- Enum 3: ModifierActionType ('ADD', 'REMOVE', 'SELECT')
DO $$
DECLARE
    v_schema text := current_schema();
    v_exists boolean;
    v_missing text;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE t.typname = 'ModifierActionType'
          AND n.nspname = v_schema
    ) INTO v_exists;

    IF NOT v_exists THEN
        EXECUTE format('CREATE TYPE %I."ModifierActionType" AS ENUM (''ADD'', ''REMOVE'', ''SELECT'')', v_schema);
    ELSE
        WITH expected(lbl) AS (
            VALUES ('ADD'), ('REMOVE'), ('SELECT')
        ),
        actual(lbl) AS (
            SELECT e.enumlabel
            FROM pg_enum e
            JOIN pg_type t ON t.oid = e.enumtypid
            JOIN pg_namespace n ON n.oid = t.typnamespace
            WHERE t.typname = 'ModifierActionType'
              AND n.nspname = v_schema
        )
        SELECT string_agg(expected.lbl, ', ') INTO v_missing
        FROM expected
        LEFT JOIN actual ON expected.lbl = actual.lbl
        WHERE actual.lbl IS NULL;

        IF v_missing IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Enum Check Failed: Enum "ModifierActionType" exists in schema "%" but is missing required label(s): %', v_schema, v_missing;
        END IF;
    END IF;
END $$;

-- ==============================================================================
-- 2. TABLE: modifier_groups
-- ==============================================================================

-- Strict Catalog Preflight: If table exists, thoroughly inspect all 10 structural dimensions
DO $$
DECLARE
    v_schema text := current_schema();
    v_tbl_exists boolean;
    v_missing_cols text;
    v_unexpected_cols text;
    v_col_errors text;
    v_has_pk boolean;
    v_has_cascade_fk boolean;
    v_has_idx boolean;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = v_schema AND table_name = 'modifier_groups'
    ) INTO v_tbl_exists;

    IF v_tbl_exists THEN
        -- 1 & 3. Exact expected column set (bidirectional check: no missing, no unexpected extra columns)
        WITH expected_cols(col) AS (
            VALUES ('id'), ('restaurant_id'), ('name'), ('internal_name'), ('description'),
                   ('group_type'), ('selection_type'), ('min_select'), ('max_select'),
                   ('is_required'), ('sort_order'), ('is_active'), ('created_at'), ('updated_at')
        ),
        actual_cols(col) AS (
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = v_schema AND table_name = 'modifier_groups'
        )
        SELECT
            (SELECT string_agg(expected_cols.col, ', ')
             FROM expected_cols LEFT JOIN actual_cols ON expected_cols.col = actual_cols.col
             WHERE actual_cols.col IS NULL),
            (SELECT string_agg(actual_cols.col, ', ')
             FROM actual_cols LEFT JOIN expected_cols ON actual_cols.col = expected_cols.col
             WHERE expected_cols.col IS NULL)
        INTO v_missing_cols, v_unexpected_cols;

        IF v_missing_cols IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Check 1 Failed: Table "%"."modifier_groups" missing expected column(s): %', v_schema, v_missing_cols;
        END IF;
        IF v_unexpected_cols IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Check 3 Failed: Table "%"."modifier_groups" contains unexpected extra column(s): %', v_schema, v_unexpected_cols;
        END IF;

        -- 2, 3, 4, 5. Native types, VARCHAR length, timestamp(3) precision, NULLability, and exact defaults (Checks 2-5)
        SELECT string_agg(err, '; ') INTO v_col_errors
        FROM (
            SELECT 'Column ' || column_name || ' validation failed: ' || reason AS err
            FROM (
                SELECT column_name, data_type, udt_name, character_maximum_length,
                       datetime_precision, is_nullable, column_default, attrdef_expr,
                       CASE
                           -- Types & lengths (Check 2)
                           WHEN column_name IN ('id', 'restaurant_id') AND data_type != 'text'
                               THEN 'expected text, got ' || data_type
                           WHEN column_name IN ('name', 'internal_name') AND (data_type != 'character varying' OR character_maximum_length != 100)
                               THEN 'expected character varying(100), got ' || data_type || '(' || coalesce(character_maximum_length::text, 'none') || ')'
                           WHEN column_name = 'description' AND (data_type != 'character varying' OR character_maximum_length != 255)
                               THEN 'expected character varying(255), got ' || data_type || '(' || coalesce(character_maximum_length::text, 'none') || ')'
                           WHEN column_name IN ('min_select', 'max_select', 'sort_order') AND data_type != 'integer'
                               THEN 'expected integer, got ' || data_type
                           WHEN column_name IN ('is_required', 'is_active') AND data_type != 'boolean'
                               THEN 'expected boolean, got ' || data_type
                           WHEN column_name = 'group_type' AND (data_type != 'USER-DEFINED' OR udt_name != 'ModifierGroupType')
                               THEN 'expected USER-DEFINED ModifierGroupType, got ' || data_type || ' ' || udt_name
                           WHEN column_name = 'selection_type' AND (data_type != 'USER-DEFINED' OR udt_name != 'ModifierSelectionType')
                               THEN 'expected USER-DEFINED ModifierSelectionType, got ' || data_type || ' ' || udt_name

                           -- Timestamp precision (Check 3)
                           WHEN column_name IN ('created_at', 'updated_at') AND (data_type NOT LIKE 'timestamp%' OR datetime_precision != 3)
                               THEN 'expected timestamp(3), got ' || data_type || '(' || coalesce(datetime_precision::text, 'none') || ')'

                           -- Nullability (Check 4)
                           WHEN column_name IN ('id', 'restaurant_id', 'name', 'group_type', 'selection_type', 'min_select', 'is_required', 'sort_order', 'is_active', 'created_at', 'updated_at') AND is_nullable != 'NO'
                               THEN 'expected NOT NULL, got nullable'
                           WHEN column_name IN ('internal_name', 'description', 'max_select') AND is_nullable != 'YES'
                               THEN 'expected NULLable, got NOT NULL'

                           -- Exact Defaults (Check 5: normalized exact comparisons, not substring LIKE '%0%')
                           WHEN column_name = 'updated_at' AND (column_default IS NOT NULL OR attrdef_expr IS NOT NULL)
                               THEN 'updated_at must NOT have a database default (managed by Prisma @updatedAt), found: ' || coalesce(attrdef_expr, column_default)
                           WHEN column_name = 'created_at' AND (
                               attrdef_expr IS NULL
                               OR attrdef_expr ~* '[+\-*/]|interval'
                               OR upper(trim(regexp_replace(regexp_replace(attrdef_expr, '::[a-zA-Z0-9_." ()]+$', ''), '^\((.*)\)$', '\1'))) NOT IN ('CURRENT_TIMESTAMP', 'NOW()')
                           )
                               THEN 'created_at must default exactly to CURRENT_TIMESTAMP or now() without arithmetic or intervals, found catalog expr: ' || coalesce(attrdef_expr, 'NULL')
                           WHEN column_name = 'group_type' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != 'INGREDIENT'
                               THEN 'group_type must default exactly to ''INGREDIENT'', found: ' || coalesce(column_default, 'NULL')
                           WHEN column_name = 'selection_type' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != 'MULTI'
                               THEN 'selection_type must default exactly to ''MULTI'', found: ' || coalesce(column_default, 'NULL')
                           WHEN column_name = 'min_select' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != '0'
                               THEN 'min_select must default exactly to 0 (not 10 or other), found: ' || coalesce(column_default, 'NULL')
                           WHEN column_name = 'sort_order' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != '0'
                               THEN 'sort_order must default exactly to 0, found: ' || coalesce(column_default, 'NULL')
                           WHEN column_name = 'is_required' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != 'false'
                               THEN 'is_required must default exactly to false, found: ' || coalesce(column_default, 'NULL')
                           WHEN column_name = 'is_active' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != 'true'
                               THEN 'is_active must default exactly to true, found: ' || coalesce(column_default, 'NULL')
                           ELSE NULL
                       END AS reason
                FROM (
                    SELECT c.column_name, c.data_type, c.udt_name, c.character_maximum_length,
                           c.datetime_precision, c.is_nullable, c.column_default,
                           (
                               SELECT pg_get_expr(ad.adbin, ad.adrelid)
                               FROM pg_attrdef ad
                               JOIN pg_attribute a ON a.attrelid = ad.adrelid AND a.attnum = ad.adnum
                               JOIN pg_class t ON t.oid = ad.adrelid
                               JOIN pg_namespace n ON n.oid = t.relnamespace
                               WHERE n.nspname = v_schema
                                 AND t.relname = 'modifier_groups'
                                 AND a.attname = c.column_name
                                 AND NOT a.attisdropped
                           ) AS attrdef_expr
                    FROM information_schema.columns c
                    WHERE c.table_schema = v_schema AND c.table_name = 'modifier_groups'
                ) raw_cols
            ) checked
            WHERE reason IS NOT NULL
        ) errs;

        IF v_col_errors IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Checks 2-5 Failed: Table "%"."modifier_groups" has column definition mismatches: %', v_schema, v_col_errors;
        END IF;

        -- 6. Exact Primary key columns (Check 6)
        SELECT EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace n ON n.oid = c.connamespace
            CROSS JOIN LATERAL (
                SELECT array_agg(a.attname ORDER BY u.ord) AS pk_cols
                FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
            ) p
            WHERE n.nspname = v_schema
              AND t.relname = 'modifier_groups'
              AND c.contype = 'p'
              AND p.pk_cols = ARRAY['id']
        ) INTO v_has_pk;

        IF NOT v_has_pk THEN
            RAISE EXCEPTION 'Preflight Check 6 Failed: Table "%"."modifier_groups" primary key must cover exactly ["id"]', v_schema;
        END IF;

        -- 8, 9. Foreign key: source & referenced namespaces, source & referenced columns, ON DELETE & ON UPDATE (Checks 8 & 9)
        SELECT EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace src_n ON src_n.oid = t.relnamespace
            JOIN pg_class f ON f.oid = c.confrelid
            JOIN pg_namespace ref_n ON ref_n.oid = f.relnamespace
            CROSS JOIN LATERAL (
                SELECT array_agg(sa.attname ORDER BY su.ord) AS src_cols
                FROM unnest(c.conkey) WITH ORDINALITY AS su(attnum, ord)
                JOIN pg_attribute sa ON sa.attrelid = t.oid AND sa.attnum = su.attnum
            ) s
            CROSS JOIN LATERAL (
                SELECT array_agg(fa.attname ORDER BY fu.ord) AS ref_cols
                FROM unnest(c.confkey) WITH ORDINALITY AS fu(attnum, ord)
                JOIN pg_attribute fa ON fa.attrelid = f.oid AND fa.attnum = fu.attnum
            ) r
            WHERE src_n.nspname = v_schema
              AND ref_n.nspname = v_schema
              AND t.relname = 'modifier_groups'
              AND f.relname = 'restaurants'
              AND c.contype = 'f'
              AND s.src_cols = ARRAY['restaurant_id']
              AND r.ref_cols = ARRAY['id']
              AND c.confdeltype = 'c' -- ON DELETE CASCADE
              AND c.confupdtype = 'c' -- ON UPDATE CASCADE
        ) INTO v_has_cascade_fk;

        IF NOT v_has_cascade_fk THEN
            RAISE EXCEPTION 'Preflight Checks 8-9 Failed: Table "%"."modifier_groups" missing foreign key ("restaurant_id") REFERENCES "%"."restaurants"("id") ON UPDATE CASCADE ON DELETE CASCADE', v_schema, v_schema;
        END IF;

        -- 10. Exact index validation (btree, valid, ready, live, no predicate, no exprs, exact cols) (Check 10)
        SELECT EXISTS (
            SELECT 1
            FROM pg_index ix
            JOIN pg_class i ON i.oid = ix.indexrelid
            JOIN pg_class t ON t.oid = ix.indrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            JOIN pg_am am ON am.oid = i.relam
            CROSS JOIN LATERAL (
                SELECT array_agg(a.attname ORDER BY u.ord) AS cols
                FROM unnest(string_to_array(ix.indkey::text, ' ')::int[]) WITH ORDINALITY AS u(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
            ) ic
            WHERE n.nspname = v_schema
              AND t.relname = 'modifier_groups'
              AND NOT ix.indisprimary
              AND am.amname = 'btree'
              AND ix.indisvalid = true
              AND ix.indisready = true
              AND ix.indislive = true
              AND ix.indpred IS NULL
              AND ix.indexprs IS NULL
              AND ix.indnkeyatts = 1
              AND ix.indnatts = 1
              AND ix.indisunique = false
              AND ix.indisexclusion = false
              AND ic.cols = ARRAY['restaurant_id']
        ) INTO v_has_idx;

        IF NOT v_has_idx THEN
            RAISE EXCEPTION 'Preflight Check 10 Failed: Table "%"."modifier_groups" missing valid btree index on ("restaurant_id")', v_schema;
        END IF;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "modifier_groups" (
    "id" TEXT NOT NULL,
    "restaurant_id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "internal_name" VARCHAR(100),
    "description" VARCHAR(255),
    "group_type" "ModifierGroupType" NOT NULL DEFAULT 'INGREDIENT',
    "selection_type" "ModifierSelectionType" NOT NULL DEFAULT 'MULTI',
    "min_select" INTEGER NOT NULL DEFAULT 0,
    "max_select" INTEGER,
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "modifier_groups_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "modifier_groups_restaurant_id_fkey" FOREIGN KEY ("restaurant_id")
        REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "modifier_groups_restaurant_id_idx" 
    ON "modifier_groups"("restaurant_id");

-- ==============================================================================
-- 3. TABLE: modifier_options
-- ==============================================================================

-- Strict Catalog Preflight: If table exists, thoroughly inspect all 10 structural dimensions
-- Note: "isIncluded", "isRemovable", "isAvailable" have NO @map attributes in Prisma schema
-- and must be exact PascalCase/camelCase quoted identifiers (not snake_case).
DO $$
DECLARE
    v_schema text := current_schema();
    v_tbl_exists boolean;
    v_missing_cols text;
    v_unexpected_cols text;
    v_col_errors text;
    v_has_pk boolean;
    v_has_cascade_fk boolean;
    v_has_idx boolean;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = v_schema AND table_name = 'modifier_options'
    ) INTO v_tbl_exists;

    IF v_tbl_exists THEN
        -- 1 & 3. Exact expected column set (bidirectional check: no missing, no unexpected extra columns)
        WITH expected_cols(col) AS (
            VALUES ('id'), ('modifier_group_id'), ('name'), ('price_adjustment'),
                   ('isIncluded'), ('isRemovable'), ('max_quantity'), ('sort_order'),
                   ('isAvailable'), ('created_at'), ('updated_at')
        ),
        actual_cols(col) AS (
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = v_schema AND table_name = 'modifier_options'
        )
        SELECT
            (SELECT string_agg(expected_cols.col, ', ')
             FROM expected_cols LEFT JOIN actual_cols ON expected_cols.col = actual_cols.col
             WHERE actual_cols.col IS NULL),
            (SELECT string_agg(actual_cols.col, ', ')
             FROM actual_cols LEFT JOIN expected_cols ON actual_cols.col = expected_cols.col
             WHERE expected_cols.col IS NULL)
        INTO v_missing_cols, v_unexpected_cols;

        IF v_missing_cols IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Check 1 Failed: Table "%"."modifier_options" missing expected column(s): % (ensure "isIncluded", "isRemovable", "isAvailable" are not snake_case)', v_schema, v_missing_cols;
        END IF;
        IF v_unexpected_cols IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Check 3 Failed: Table "%"."modifier_options" contains unexpected extra column(s): %', v_schema, v_unexpected_cols;
        END IF;

        -- 2, 3, 4, 5. Native types, VARCHAR length, timestamp(3) precision, NULLability, and exact defaults (Checks 2-5)
        SELECT string_agg(err, '; ') INTO v_col_errors
        FROM (
            SELECT 'Column ' || column_name || ' validation failed: ' || reason AS err
            FROM (
                SELECT column_name, data_type, udt_name, character_maximum_length,
                       datetime_precision, is_nullable, column_default, attrdef_expr,
                       CASE
                           -- Types & lengths (Check 2)
                           WHEN column_name IN ('id', 'modifier_group_id') AND data_type != 'text'
                               THEN 'expected text, got ' || data_type
                           WHEN column_name = 'name' AND (data_type != 'character varying' OR character_maximum_length != 100)
                               THEN 'expected character varying(100), got ' || data_type || '(' || coalesce(character_maximum_length::text, 'none') || ')'
                           WHEN column_name = 'price_adjustment' AND data_type != 'double precision'
                               THEN 'expected double precision, got ' || data_type
                           WHEN column_name IN ('isIncluded', 'isRemovable', 'isAvailable') AND data_type != 'boolean'
                               THEN 'expected boolean, got ' || data_type
                           WHEN column_name IN ('max_quantity', 'sort_order') AND data_type != 'integer'
                               THEN 'expected integer, got ' || data_type

                           -- Timestamp precision (Check 3)
                           WHEN column_name IN ('created_at', 'updated_at') AND (data_type NOT LIKE 'timestamp%' OR datetime_precision != 3)
                               THEN 'expected timestamp(3), got ' || data_type || '(' || coalesce(datetime_precision::text, 'none') || ')'

                           -- Nullability (Check 4 - all columns in modifier_options are NOT NULL)
                           WHEN is_nullable != 'NO'
                               THEN 'expected NOT NULL, got nullable'

                           -- Exact Defaults (Check 5: normalized exact comparisons, not substring LIKE '%0%')
                           WHEN column_name = 'updated_at' AND (column_default IS NOT NULL OR attrdef_expr IS NOT NULL)
                               THEN 'updated_at must NOT have a database default (managed by Prisma @updatedAt), found: ' || coalesce(attrdef_expr, column_default)
                           WHEN column_name = 'created_at' AND (
                               attrdef_expr IS NULL
                               OR attrdef_expr ~* '[+\-*/]|interval'
                               OR upper(trim(regexp_replace(regexp_replace(attrdef_expr, '::[a-zA-Z0-9_." ()]+$', ''), '^\((.*)\)$', '\1'))) NOT IN ('CURRENT_TIMESTAMP', 'NOW()')
                           )
                               THEN 'created_at must default exactly to CURRENT_TIMESTAMP or now() without arithmetic or intervals, found catalog expr: ' || coalesce(attrdef_expr, 'NULL')
                           WHEN column_name = 'price_adjustment' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) NOT IN ('0', '0.0')
                               THEN 'price_adjustment must default exactly to 0.0 (not 10 or other), found: ' || coalesce(column_default, 'NULL')
                           WHEN column_name = 'isIncluded' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != 'false'
                               THEN 'isIncluded must default exactly to false, found: ' || coalesce(column_default, 'NULL')
                           WHEN column_name = 'isRemovable' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != 'true'
                               THEN 'isRemovable must default exactly to true, found: ' || coalesce(column_default, 'NULL')
                           WHEN column_name = 'isAvailable' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != 'true'
                               THEN 'isAvailable must default exactly to true, found: ' || coalesce(column_default, 'NULL')
                           WHEN column_name = 'max_quantity' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != '1'
                               THEN 'max_quantity must default exactly to 1 (not 10 or other), found: ' || coalesce(column_default, 'NULL')
                           WHEN column_name = 'sort_order' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != '0'
                               THEN 'sort_order must default exactly to 0 (not 10 or other), found: ' || coalesce(column_default, 'NULL')
                           ELSE NULL
                       END AS reason
                FROM (
                    SELECT c.column_name, c.data_type, c.udt_name, c.character_maximum_length,
                           c.datetime_precision, c.is_nullable, c.column_default,
                           (
                               SELECT pg_get_expr(ad.adbin, ad.adrelid)
                               FROM pg_attrdef ad
                               JOIN pg_attribute a ON a.attrelid = ad.adrelid AND a.attnum = ad.adnum
                               JOIN pg_class t ON t.oid = ad.adrelid
                               JOIN pg_namespace n ON n.oid = t.relnamespace
                               WHERE n.nspname = v_schema
                                 AND t.relname = 'modifier_options'
                                 AND a.attname = c.column_name
                                 AND NOT a.attisdropped
                           ) AS attrdef_expr
                    FROM information_schema.columns c
                    WHERE c.table_schema = v_schema AND c.table_name = 'modifier_options'
                ) raw_cols
            ) checked
            WHERE reason IS NOT NULL
        ) errs;

        IF v_col_errors IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Checks 2-5 Failed: Table "%"."modifier_options" has column definition mismatches: %', v_schema, v_col_errors;
        END IF;

        -- 6. Exact Primary key columns (Check 6)
        SELECT EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace n ON n.oid = c.connamespace
            CROSS JOIN LATERAL (
                SELECT array_agg(a.attname ORDER BY u.ord) AS pk_cols
                FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
            ) p
            WHERE n.nspname = v_schema
              AND t.relname = 'modifier_options'
              AND c.contype = 'p'
              AND p.pk_cols = ARRAY['id']
        ) INTO v_has_pk;

        IF NOT v_has_pk THEN
            RAISE EXCEPTION 'Preflight Check 6 Failed: Table "%"."modifier_options" primary key must cover exactly ["id"]', v_schema;
        END IF;

        -- 8, 9. Foreign key: source & referenced namespaces, source & referenced columns, ON DELETE & ON UPDATE (Checks 8 & 9)
        SELECT EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace src_n ON src_n.oid = t.relnamespace
            JOIN pg_class f ON f.oid = c.confrelid
            JOIN pg_namespace ref_n ON ref_n.oid = f.relnamespace
            CROSS JOIN LATERAL (
                SELECT array_agg(sa.attname ORDER BY su.ord) AS src_cols
                FROM unnest(c.conkey) WITH ORDINALITY AS su(attnum, ord)
                JOIN pg_attribute sa ON sa.attrelid = t.oid AND sa.attnum = su.attnum
            ) s
            CROSS JOIN LATERAL (
                SELECT array_agg(fa.attname ORDER BY fu.ord) AS ref_cols
                FROM unnest(c.confkey) WITH ORDINALITY AS fu(attnum, ord)
                JOIN pg_attribute fa ON fa.attrelid = f.oid AND fa.attnum = fu.attnum
            ) r
            WHERE src_n.nspname = v_schema
              AND ref_n.nspname = v_schema
              AND t.relname = 'modifier_options'
              AND f.relname = 'modifier_groups'
              AND c.contype = 'f'
              AND s.src_cols = ARRAY['modifier_group_id']
              AND r.ref_cols = ARRAY['id']
              AND c.confdeltype = 'c' -- ON DELETE CASCADE
              AND c.confupdtype = 'c' -- ON UPDATE CASCADE
        ) INTO v_has_cascade_fk;

        IF NOT v_has_cascade_fk THEN
            RAISE EXCEPTION 'Preflight Checks 8-9 Failed: Table "%"."modifier_options" missing foreign key ("modifier_group_id") REFERENCES "%"."modifier_groups"("id") ON UPDATE CASCADE ON DELETE CASCADE', v_schema, v_schema;
        END IF;

        -- 10. Exact index validation (btree, valid, ready, live, no predicate, no exprs, exact cols) (Check 10)
        SELECT EXISTS (
            SELECT 1
            FROM pg_index ix
            JOIN pg_class i ON i.oid = ix.indexrelid
            JOIN pg_class t ON t.oid = ix.indrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            JOIN pg_am am ON am.oid = i.relam
            CROSS JOIN LATERAL (
                SELECT array_agg(a.attname ORDER BY u.ord) AS cols
                FROM unnest(string_to_array(ix.indkey::text, ' ')::int[]) WITH ORDINALITY AS u(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
            ) ic
            WHERE n.nspname = v_schema
              AND t.relname = 'modifier_options'
              AND NOT ix.indisprimary
              AND am.amname = 'btree'
              AND ix.indisvalid = true
              AND ix.indisready = true
              AND ix.indislive = true
              AND ix.indpred IS NULL
              AND ix.indexprs IS NULL
              AND ix.indnkeyatts = 1
              AND ix.indnatts = 1
              AND ix.indisunique = false
              AND ix.indisexclusion = false
              AND ic.cols = ARRAY['modifier_group_id']
        ) INTO v_has_idx;

        IF NOT v_has_idx THEN
            RAISE EXCEPTION 'Preflight Check 10 Failed: Table "%"."modifier_options" missing valid btree index on ("modifier_group_id")', v_schema;
        END IF;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "modifier_options" (
    "id" TEXT NOT NULL,
    "modifier_group_id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "price_adjustment" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "isIncluded" BOOLEAN NOT NULL DEFAULT false,
    "isRemovable" BOOLEAN NOT NULL DEFAULT true,
    "max_quantity" INTEGER NOT NULL DEFAULT 1,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "modifier_options_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "modifier_options_modifier_group_id_fkey" FOREIGN KEY ("modifier_group_id")
        REFERENCES "modifier_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "modifier_options_modifier_group_id_idx" 
    ON "modifier_options"("modifier_group_id");

-- ==============================================================================
-- 4. TABLE: menu_item_modifier_groups (Junction with Dish Overrides)
-- ==============================================================================

-- Strict Catalog Preflight: If table exists, thoroughly inspect all 10 structural dimensions
DO $$
DECLARE
    v_schema text := current_schema();
    v_tbl_exists boolean;
    v_missing_cols text;
    v_unexpected_cols text;
    v_col_errors text;
    v_has_pk boolean;
    v_has_uniq boolean;
    v_has_fk_menuitem boolean;
    v_has_fk_group boolean;
    v_has_idx1 boolean;
    v_has_idx2 boolean;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = v_schema AND table_name = 'menu_item_modifier_groups'
    ) INTO v_tbl_exists;

    IF v_tbl_exists THEN
        -- 1 & 3. Exact expected column set (bidirectional check: no missing, no unexpected extra columns)
        WITH expected_cols(col) AS (
            VALUES ('id'), ('menu_item_id'), ('modifier_group_id'), ('sort_order'),
                   ('min_select_override'), ('max_select_override'), ('is_required_override'),
                   ('created_at'), ('updated_at')
        ),
        actual_cols(col) AS (
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = v_schema AND table_name = 'menu_item_modifier_groups'
        )
        SELECT
            (SELECT string_agg(expected_cols.col, ', ')
             FROM expected_cols LEFT JOIN actual_cols ON expected_cols.col = actual_cols.col
             WHERE actual_cols.col IS NULL),
            (SELECT string_agg(actual_cols.col, ', ')
             FROM actual_cols LEFT JOIN expected_cols ON actual_cols.col = expected_cols.col
             WHERE expected_cols.col IS NULL)
        INTO v_missing_cols, v_unexpected_cols;

        IF v_missing_cols IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Check 1 Failed: Table "%"."menu_item_modifier_groups" missing expected column(s): %', v_schema, v_missing_cols;
        END IF;
        IF v_unexpected_cols IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Check 3 Failed: Table "%"."menu_item_modifier_groups" contains unexpected extra column(s): %', v_schema, v_unexpected_cols;
        END IF;

        -- 2, 3, 4, 5. Native types, timestamp(3) precision, NULLability, and exact defaults (Checks 2-5)
        SELECT string_agg(err, '; ') INTO v_col_errors
        FROM (
            SELECT 'Column ' || column_name || ' validation failed: ' || reason AS err
            FROM (
                SELECT column_name, data_type, udt_name, character_maximum_length,
                       datetime_precision, is_nullable, column_default, attrdef_expr,
                       CASE
                           -- Types (Check 2)
                           WHEN column_name IN ('id', 'menu_item_id', 'modifier_group_id') AND data_type != 'text'
                               THEN 'expected text, got ' || data_type
                           WHEN column_name IN ('sort_order', 'min_select_override', 'max_select_override') AND data_type != 'integer'
                               THEN 'expected integer, got ' || data_type
                           WHEN column_name = 'is_required_override' AND data_type != 'boolean'
                               THEN 'expected boolean, got ' || data_type

                           -- Timestamp precision (Check 3)
                           WHEN column_name IN ('created_at', 'updated_at') AND (data_type NOT LIKE 'timestamp%' OR datetime_precision != 3)
                               THEN 'expected timestamp(3), got ' || data_type || '(' || coalesce(datetime_precision::text, 'none') || ')'

                           -- Nullability (Check 4)
                           WHEN column_name IN ('id', 'menu_item_id', 'modifier_group_id', 'sort_order', 'created_at', 'updated_at') AND is_nullable != 'NO'
                               THEN 'expected NOT NULL, got nullable'
                           WHEN column_name IN ('min_select_override', 'max_select_override', 'is_required_override') AND is_nullable != 'YES'
                               THEN 'expected NULLable, got NOT NULL'

                           -- Exact Defaults (Check 5: normalized exact comparisons, not substring LIKE '%0%')
                           WHEN column_name = 'updated_at' AND (column_default IS NOT NULL OR attrdef_expr IS NOT NULL)
                               THEN 'updated_at must NOT have a database default (managed by Prisma @updatedAt), found: ' || coalesce(attrdef_expr, column_default)
                           WHEN column_name = 'created_at' AND (
                               attrdef_expr IS NULL
                               OR attrdef_expr ~* '[+\-*/]|interval'
                               OR upper(trim(regexp_replace(regexp_replace(attrdef_expr, '::[a-zA-Z0-9_." ()]+$', ''), '^\((.*)\)$', '\1'))) NOT IN ('CURRENT_TIMESTAMP', 'NOW()')
                           )
                               THEN 'created_at must default exactly to CURRENT_TIMESTAMP or now() without arithmetic or intervals, found catalog expr: ' || coalesce(attrdef_expr, 'NULL')
                           WHEN column_name = 'sort_order' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != '0'
                               THEN 'sort_order must default exactly to 0, found: ' || coalesce(column_default, 'NULL')
                           ELSE NULL
                       END AS reason
                FROM (
                    SELECT c.column_name, c.data_type, c.udt_name, c.character_maximum_length,
                           c.datetime_precision, c.is_nullable, c.column_default,
                           (
                               SELECT pg_get_expr(ad.adbin, ad.adrelid)
                               FROM pg_attrdef ad
                               JOIN pg_attribute a ON a.attrelid = ad.adrelid AND a.attnum = ad.adnum
                               JOIN pg_class t ON t.oid = ad.adrelid
                               JOIN pg_namespace n ON n.oid = t.relnamespace
                               WHERE n.nspname = v_schema
                                 AND t.relname = 'menu_item_modifier_groups'
                                 AND a.attname = c.column_name
                                 AND NOT a.attisdropped
                           ) AS attrdef_expr
                    FROM information_schema.columns c
                    WHERE c.table_schema = v_schema AND c.table_name = 'menu_item_modifier_groups'
                ) raw_cols
            ) checked
            WHERE reason IS NOT NULL
        ) errs;

        IF v_col_errors IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Checks 2-5 Failed: Table "%"."menu_item_modifier_groups" has column definition mismatches: %', v_schema, v_col_errors;
        END IF;

        -- 6. Exact Primary key columns (Check 6)
        SELECT EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace n ON n.oid = c.connamespace
            CROSS JOIN LATERAL (
                SELECT array_agg(a.attname ORDER BY u.ord) AS pk_cols
                FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
            ) p
            WHERE n.nspname = v_schema
              AND t.relname = 'menu_item_modifier_groups'
              AND c.contype = 'p'
              AND p.pk_cols = ARRAY['id']
        ) INTO v_has_pk;

        IF NOT v_has_pk THEN
            RAISE EXCEPTION 'Preflight Check 6 Failed: Table "%"."menu_item_modifier_groups" primary key must cover exactly ["id"]', v_schema;
        END IF;

        -- 7. Exact Unique constraint columns (Check 7)
        SELECT EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace n ON n.oid = c.connamespace
            CROSS JOIN LATERAL (
                SELECT array_agg(a.attname ORDER BY u.ord) AS uq_cols
                FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
            ) uq
            WHERE n.nspname = v_schema
              AND t.relname = 'menu_item_modifier_groups'
              AND c.contype = 'u'
              AND uq.uq_cols = ARRAY['menu_item_id', 'modifier_group_id']
        ) INTO v_has_uniq;

        IF NOT v_has_uniq THEN
            RAISE EXCEPTION 'Preflight Check 7 Failed: Table "%"."menu_item_modifier_groups" unique constraint must cover exactly ["menu_item_id", "modifier_group_id"]', v_schema;
        END IF;

        -- 8, 9. Foreign keys: source & referenced namespaces, source & referenced columns, ON DELETE & ON UPDATE (Checks 8 & 9)
        SELECT EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace src_n ON src_n.oid = t.relnamespace
            JOIN pg_class f ON f.oid = c.confrelid
            JOIN pg_namespace ref_n ON ref_n.oid = f.relnamespace
            CROSS JOIN LATERAL (
                SELECT array_agg(sa.attname ORDER BY su.ord) AS src_cols
                FROM unnest(c.conkey) WITH ORDINALITY AS su(attnum, ord)
                JOIN pg_attribute sa ON sa.attrelid = t.oid AND sa.attnum = su.attnum
            ) s
            CROSS JOIN LATERAL (
                SELECT array_agg(fa.attname ORDER BY fu.ord) AS ref_cols
                FROM unnest(c.confkey) WITH ORDINALITY AS fu(attnum, ord)
                JOIN pg_attribute fa ON fa.attrelid = f.oid AND fa.attnum = fu.attnum
            ) r
            WHERE src_n.nspname = v_schema
              AND ref_n.nspname = v_schema
              AND t.relname = 'menu_item_modifier_groups'
              AND f.relname = 'menu_items'
              AND c.contype = 'f'
              AND s.src_cols = ARRAY['menu_item_id']
              AND r.ref_cols = ARRAY['id']
              AND c.confdeltype = 'c' -- ON DELETE CASCADE
              AND c.confupdtype = 'c' -- ON UPDATE CASCADE
        ) INTO v_has_fk_menuitem;

        SELECT EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace src_n ON src_n.oid = t.relnamespace
            JOIN pg_class f ON f.oid = c.confrelid
            JOIN pg_namespace ref_n ON ref_n.oid = f.relnamespace
            CROSS JOIN LATERAL (
                SELECT array_agg(sa.attname ORDER BY su.ord) AS src_cols
                FROM unnest(c.conkey) WITH ORDINALITY AS su(attnum, ord)
                JOIN pg_attribute sa ON sa.attrelid = t.oid AND sa.attnum = su.attnum
            ) s
            CROSS JOIN LATERAL (
                SELECT array_agg(fa.attname ORDER BY fu.ord) AS ref_cols
                FROM unnest(c.confkey) WITH ORDINALITY AS fu(attnum, ord)
                JOIN pg_attribute fa ON fa.attrelid = f.oid AND fa.attnum = fu.attnum
            ) r
            WHERE src_n.nspname = v_schema
              AND ref_n.nspname = v_schema
              AND t.relname = 'menu_item_modifier_groups'
              AND f.relname = 'modifier_groups'
              AND c.contype = 'f'
              AND s.src_cols = ARRAY['modifier_group_id']
              AND r.ref_cols = ARRAY['id']
              AND c.confdeltype = 'c' -- ON DELETE CASCADE
              AND c.confupdtype = 'c' -- ON UPDATE CASCADE
        ) INTO v_has_fk_group;

        IF NOT v_has_fk_menuitem OR NOT v_has_fk_group THEN
            RAISE EXCEPTION 'Preflight Checks 8-9 Failed: Table "%"."menu_item_modifier_groups" missing required foreign key(s) to "%"."menu_items" or "%"."modifier_groups"', v_schema, v_schema, v_schema;
        END IF;

        -- 10. Exact index validation (btree, valid, ready, live, no predicate, no exprs, exact cols) (Check 10)
        SELECT EXISTS (
            SELECT 1
            FROM pg_index ix
            JOIN pg_class i ON i.oid = ix.indexrelid
            JOIN pg_class t ON t.oid = ix.indrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            JOIN pg_am am ON am.oid = i.relam
            CROSS JOIN LATERAL (
                SELECT array_agg(a.attname ORDER BY u.ord) AS cols
                FROM unnest(string_to_array(ix.indkey::text, ' ')::int[]) WITH ORDINALITY AS u(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
            ) ic
            WHERE n.nspname = v_schema
              AND t.relname = 'menu_item_modifier_groups'
              AND NOT ix.indisprimary
              AND am.amname = 'btree'
              AND ix.indisvalid = true
              AND ix.indisready = true
              AND ix.indislive = true
              AND ix.indpred IS NULL
              AND ix.indexprs IS NULL
              AND ix.indnkeyatts = 1
              AND ix.indnatts = 1
              AND ix.indisunique = false
              AND ix.indisexclusion = false
              AND ic.cols = ARRAY['menu_item_id']
        ) INTO v_has_idx1;

        SELECT EXISTS (
            SELECT 1
            FROM pg_index ix
            JOIN pg_class i ON i.oid = ix.indexrelid
            JOIN pg_class t ON t.oid = ix.indrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            JOIN pg_am am ON am.oid = i.relam
            CROSS JOIN LATERAL (
                SELECT array_agg(a.attname ORDER BY u.ord) AS cols
                FROM unnest(string_to_array(ix.indkey::text, ' ')::int[]) WITH ORDINALITY AS u(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
            ) ic
            WHERE n.nspname = v_schema
              AND t.relname = 'menu_item_modifier_groups'
              AND NOT ix.indisprimary
              AND am.amname = 'btree'
              AND ix.indisvalid = true
              AND ix.indisready = true
              AND ix.indislive = true
              AND ix.indpred IS NULL
              AND ix.indexprs IS NULL
              AND ix.indnkeyatts = 1
              AND ix.indnatts = 1
              AND ix.indisunique = false
              AND ix.indisexclusion = false
              AND ic.cols = ARRAY['modifier_group_id']
        ) INTO v_has_idx2;

        IF NOT v_has_idx1 OR NOT v_has_idx2 THEN
            RAISE EXCEPTION 'Preflight Check 10 Failed: Table "%"."menu_item_modifier_groups" missing required valid btree indexes on ("menu_item_id") or ("modifier_group_id")', v_schema;
        END IF;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "menu_item_modifier_groups" (
    "id" TEXT NOT NULL,
    "menu_item_id" TEXT NOT NULL,
    "modifier_group_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "min_select_override" INTEGER,
    "max_select_override" INTEGER,
    "is_required_override" BOOLEAN,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "menu_item_modifier_groups_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "menu_item_modifier_groups_menu_item_id_modifier_group_id_key" UNIQUE ("menu_item_id", "modifier_group_id"),
    CONSTRAINT "menu_item_modifier_groups_menu_item_id_fkey" FOREIGN KEY ("menu_item_id")
        REFERENCES "menu_items"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "menu_item_modifier_groups_modifier_group_id_fkey" FOREIGN KEY ("modifier_group_id")
        REFERENCES "modifier_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "menu_item_modifier_groups_menu_item_id_idx" 
    ON "menu_item_modifier_groups"("menu_item_id");
CREATE INDEX IF NOT EXISTS "menu_item_modifier_groups_modifier_group_id_idx" 
    ON "menu_item_modifier_groups"("modifier_group_id");

-- ==============================================================================
-- 5. TABLE: order_item_modifiers (Historical Customization Snapshots)
-- ==============================================================================

-- Strict Catalog Preflight: If table exists, thoroughly inspect all 10 structural dimensions
-- Note: Must enforce ON DELETE RESTRICT on order_item_id to permanently prevent deletion
-- of historical customer orders and dispute records.
DO $$
DECLARE
    v_schema text := current_schema();
    v_tbl_exists boolean;
    v_missing_cols text;
    v_unexpected_cols text;
    v_col_errors text;
    v_has_pk boolean;
    v_has_fk_orderitem boolean;
    v_has_fk_group boolean;
    v_has_fk_option boolean;
    v_has_idx1 boolean;
    v_has_idx2 boolean;
    v_has_idx3 boolean;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = v_schema AND table_name = 'order_item_modifiers'
    ) INTO v_tbl_exists;

    IF v_tbl_exists THEN
        -- 1 & 3. Exact expected column set (bidirectional check: no missing, no unexpected extra columns)
        WITH expected_cols(col) AS (
            VALUES ('id'), ('order_item_id'), ('modifier_group_id'), ('modifier_option_id'),
                   ('group_name'), ('option_name'), ('price_adjustment'), ('quantity'),
                   ('action_type'), ('created_at')
        ),
        actual_cols(col) AS (
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = v_schema AND table_name = 'order_item_modifiers'
        )
        SELECT
            (SELECT string_agg(expected_cols.col, ', ')
             FROM expected_cols LEFT JOIN actual_cols ON expected_cols.col = actual_cols.col
             WHERE actual_cols.col IS NULL),
            (SELECT string_agg(actual_cols.col, ', ')
             FROM actual_cols LEFT JOIN expected_cols ON actual_cols.col = expected_cols.col
             WHERE expected_cols.col IS NULL)
        INTO v_missing_cols, v_unexpected_cols;

        IF v_missing_cols IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Check 1 Failed: Table "%"."order_item_modifiers" missing expected column(s): %', v_schema, v_missing_cols;
        END IF;
        IF v_unexpected_cols IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Check 3 Failed: Table "%"."order_item_modifiers" contains unexpected extra column(s): %', v_schema, v_unexpected_cols;
        END IF;

        -- 2, 3, 4, 5. Native types, VARCHAR length, timestamp(3) precision, NULLability, and exact defaults (Checks 2-5)
        SELECT string_agg(err, '; ') INTO v_col_errors
        FROM (
            SELECT 'Column ' || column_name || ' validation failed: ' || reason AS err
            FROM (
                SELECT column_name, data_type, udt_name, character_maximum_length,
                       datetime_precision, is_nullable, column_default, attrdef_expr,
                       CASE
                           -- Types & lengths (Check 2)
                           WHEN column_name IN ('id', 'order_item_id', 'modifier_group_id', 'modifier_option_id') AND data_type != 'text'
                               THEN 'expected text, got ' || data_type
                           WHEN column_name IN ('group_name', 'option_name') AND (data_type != 'character varying' OR character_maximum_length != 100)
                               THEN 'expected character varying(100), got ' || data_type || '(' || coalesce(character_maximum_length::text, 'none') || ')'
                           WHEN column_name = 'price_adjustment' AND data_type != 'double precision'
                               THEN 'expected double precision, got ' || data_type
                           WHEN column_name = 'quantity' AND data_type != 'integer'
                               THEN 'expected integer, got ' || data_type
                           WHEN column_name = 'action_type' AND (data_type != 'USER-DEFINED' OR udt_name != 'ModifierActionType')
                               THEN 'expected USER-DEFINED ModifierActionType, got ' || data_type || ' ' || udt_name

                           -- Timestamp precision (Check 3)
                           WHEN column_name = 'created_at' AND (data_type NOT LIKE 'timestamp%' OR datetime_precision != 3)
                               THEN 'expected timestamp(3), got ' || data_type || '(' || coalesce(datetime_precision::text, 'none') || ')'

                           -- Nullability (Check 4)
                           WHEN column_name IN ('id', 'order_item_id', 'group_name', 'option_name', 'price_adjustment', 'quantity', 'action_type', 'created_at') AND is_nullable != 'NO'
                               THEN 'expected NOT NULL, got nullable'
                           WHEN column_name IN ('modifier_group_id', 'modifier_option_id') AND is_nullable != 'YES'
                               THEN 'expected NULLable, got NOT NULL'

                           -- Exact Defaults (Check 5: normalized exact comparisons, not substring LIKE '%0%')
                           WHEN column_name = 'created_at' AND (
                               attrdef_expr IS NULL
                               OR attrdef_expr ~* '[+\-*/]|interval'
                               OR upper(trim(regexp_replace(regexp_replace(attrdef_expr, '::[a-zA-Z0-9_." ()]+$', ''), '^\((.*)\)$', '\1'))) NOT IN ('CURRENT_TIMESTAMP', 'NOW()')
                           )
                               THEN 'created_at must default exactly to CURRENT_TIMESTAMP or now() without arithmetic or intervals, found catalog expr: ' || coalesce(attrdef_expr, 'NULL')
                           WHEN column_name = 'price_adjustment' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) NOT IN ('0', '0.0')
                               THEN 'price_adjustment must default exactly to 0.0 (not 10 or other), found: ' || coalesce(column_default, 'NULL')
                           WHEN column_name = 'quantity' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != '1'
                               THEN 'quantity must default exactly to 1 (not 10 or other), found: ' || coalesce(column_default, 'NULL')
                           WHEN column_name = 'action_type' AND trim(regexp_replace(regexp_replace(coalesce(column_default, ''), '::[a-zA-Z0-9_." ]+$', ''), '''', '', 'g')) != 'ADD'
                               THEN 'action_type must default exactly to ''ADD'', found: ' || coalesce(column_default, 'NULL')
                           ELSE NULL
                       END AS reason
                FROM (
                    SELECT c.column_name, c.data_type, c.udt_name, c.character_maximum_length,
                           c.datetime_precision, c.is_nullable, c.column_default,
                           (
                               SELECT pg_get_expr(ad.adbin, ad.adrelid)
                               FROM pg_attrdef ad
                               JOIN pg_attribute a ON a.attrelid = ad.adrelid AND a.attnum = ad.adnum
                               JOIN pg_class t ON t.oid = ad.adrelid
                               JOIN pg_namespace n ON n.oid = t.relnamespace
                               WHERE n.nspname = v_schema
                                 AND t.relname = 'order_item_modifiers'
                                 AND a.attname = c.column_name
                                 AND NOT a.attisdropped
                           ) AS attrdef_expr
                    FROM information_schema.columns c
                    WHERE c.table_schema = v_schema AND c.table_name = 'order_item_modifiers'
                ) raw_cols
            ) checked
            WHERE reason IS NOT NULL
        ) errs;

        IF v_col_errors IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight Checks 2-5 Failed: Table "%"."order_item_modifiers" has column definition mismatches: %', v_schema, v_col_errors;
        END IF;

        -- 6. Exact Primary key columns (Check 6)
        SELECT EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace n ON n.oid = c.connamespace
            CROSS JOIN LATERAL (
                SELECT array_agg(a.attname ORDER BY u.ord) AS pk_cols
                FROM unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
            ) p
            WHERE n.nspname = v_schema
              AND t.relname = 'order_item_modifiers'
              AND c.contype = 'p'
              AND p.pk_cols = ARRAY['id']
        ) INTO v_has_pk;

        IF NOT v_has_pk THEN
            RAISE EXCEPTION 'Preflight Check 6 Failed: Table "%"."order_item_modifiers" primary key must cover exactly ["id"]', v_schema;
        END IF;

        -- 8, 9. Foreign keys: source & referenced namespaces, source & referenced columns, ON DELETE & ON UPDATE (Checks 8 & 9)
        -- order_item_id -> order_items(id) ON DELETE RESTRICT
        SELECT EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace src_n ON src_n.oid = t.relnamespace
            JOIN pg_class f ON f.oid = c.confrelid
            JOIN pg_namespace ref_n ON ref_n.oid = f.relnamespace
            CROSS JOIN LATERAL (
                SELECT array_agg(sa.attname ORDER BY su.ord) AS src_cols
                FROM unnest(c.conkey) WITH ORDINALITY AS su(attnum, ord)
                JOIN pg_attribute sa ON sa.attrelid = t.oid AND sa.attnum = su.attnum
            ) s
            CROSS JOIN LATERAL (
                SELECT array_agg(fa.attname ORDER BY fu.ord) AS ref_cols
                FROM unnest(c.confkey) WITH ORDINALITY AS fu(attnum, ord)
                JOIN pg_attribute fa ON fa.attrelid = f.oid AND fa.attnum = fu.attnum
            ) r
            WHERE src_n.nspname = v_schema
              AND ref_n.nspname = v_schema
              AND t.relname = 'order_item_modifiers'
              AND f.relname = 'order_items'
              AND c.contype = 'f'
              AND s.src_cols = ARRAY['order_item_id']
              AND r.ref_cols = ARRAY['id']
              AND c.confdeltype = 'r' -- ON DELETE RESTRICT
              AND c.confupdtype = 'c' -- ON UPDATE CASCADE
        ) INTO v_has_fk_orderitem;

        -- modifier_group_id -> modifier_groups(id) ON DELETE SET NULL
        SELECT EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace src_n ON src_n.oid = t.relnamespace
            JOIN pg_class f ON f.oid = c.confrelid
            JOIN pg_namespace ref_n ON ref_n.oid = f.relnamespace
            CROSS JOIN LATERAL (
                SELECT array_agg(sa.attname ORDER BY su.ord) AS src_cols
                FROM unnest(c.conkey) WITH ORDINALITY AS su(attnum, ord)
                JOIN pg_attribute sa ON sa.attrelid = t.oid AND sa.attnum = su.attnum
            ) s
            CROSS JOIN LATERAL (
                SELECT array_agg(fa.attname ORDER BY fu.ord) AS ref_cols
                FROM unnest(c.confkey) WITH ORDINALITY AS fu(attnum, ord)
                JOIN pg_attribute fa ON fa.attrelid = f.oid AND fa.attnum = fu.attnum
            ) r
            WHERE src_n.nspname = v_schema
              AND ref_n.nspname = v_schema
              AND t.relname = 'order_item_modifiers'
              AND f.relname = 'modifier_groups'
              AND c.contype = 'f'
              AND s.src_cols = ARRAY['modifier_group_id']
              AND r.ref_cols = ARRAY['id']
              AND c.confdeltype = 'n' -- ON DELETE SET NULL
              AND c.confupdtype = 'c' -- ON UPDATE CASCADE
        ) INTO v_has_fk_group;

        -- modifier_option_id -> modifier_options(id) ON DELETE SET NULL
        SELECT EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace src_n ON src_n.oid = t.relnamespace
            JOIN pg_class f ON f.oid = c.confrelid
            JOIN pg_namespace ref_n ON ref_n.oid = f.relnamespace
            CROSS JOIN LATERAL (
                SELECT array_agg(sa.attname ORDER BY su.ord) AS src_cols
                FROM unnest(c.conkey) WITH ORDINALITY AS su(attnum, ord)
                JOIN pg_attribute sa ON sa.attrelid = t.oid AND sa.attnum = su.attnum
            ) s
            CROSS JOIN LATERAL (
                SELECT array_agg(fa.attname ORDER BY fu.ord) AS ref_cols
                FROM unnest(c.confkey) WITH ORDINALITY AS fu(attnum, ord)
                JOIN pg_attribute fa ON fa.attrelid = f.oid AND fa.attnum = fu.attnum
            ) r
            WHERE src_n.nspname = v_schema
              AND ref_n.nspname = v_schema
              AND t.relname = 'order_item_modifiers'
              AND f.relname = 'modifier_options'
              AND c.contype = 'f'
              AND s.src_cols = ARRAY['modifier_option_id']
              AND r.ref_cols = ARRAY['id']
              AND c.confdeltype = 'n' -- ON DELETE SET NULL
              AND c.confupdtype = 'c' -- ON UPDATE CASCADE
        ) INTO v_has_fk_option;

        IF NOT v_has_fk_orderitem THEN
            RAISE EXCEPTION 'Preflight Checks 8-9 Failed: Table "%"."order_item_modifiers" missing foreign key ("order_item_id") REFERENCES "%"."order_items"("id") ON UPDATE CASCADE ON DELETE RESTRICT', v_schema, v_schema;
        END IF;

        IF NOT v_has_fk_group OR NOT v_has_fk_option THEN
            RAISE EXCEPTION 'Preflight Checks 8-9 Failed: Table "%"."order_item_modifiers" missing foreign key(s) to "%"."modifier_groups" or "%"."modifier_options" with ON UPDATE CASCADE ON DELETE SET NULL', v_schema, v_schema, v_schema;
        END IF;

        -- 10. Exact index validation (btree, valid, ready, live, no predicate, no exprs, exact cols) (Check 10)
        SELECT EXISTS (
            SELECT 1
            FROM pg_index ix
            JOIN pg_class i ON i.oid = ix.indexrelid
            JOIN pg_class t ON t.oid = ix.indrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            JOIN pg_am am ON am.oid = i.relam
            CROSS JOIN LATERAL (
                SELECT array_agg(a.attname ORDER BY u.ord) AS cols
                FROM unnest(string_to_array(ix.indkey::text, ' ')::int[]) WITH ORDINALITY AS u(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
            ) ic
            WHERE n.nspname = v_schema
              AND t.relname = 'order_item_modifiers'
              AND NOT ix.indisprimary
              AND am.amname = 'btree'
              AND ix.indisvalid = true
              AND ix.indisready = true
              AND ix.indislive = true
              AND ix.indpred IS NULL
              AND ix.indexprs IS NULL
              AND ix.indnkeyatts = 1
              AND ix.indnatts = 1
              AND ix.indisunique = false
              AND ix.indisexclusion = false
              AND ic.cols = ARRAY['order_item_id']
        ) INTO v_has_idx1;

        SELECT EXISTS (
            SELECT 1
            FROM pg_index ix
            JOIN pg_class i ON i.oid = ix.indexrelid
            JOIN pg_class t ON t.oid = ix.indrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            JOIN pg_am am ON am.oid = i.relam
            CROSS JOIN LATERAL (
                SELECT array_agg(a.attname ORDER BY u.ord) AS cols
                FROM unnest(string_to_array(ix.indkey::text, ' ')::int[]) WITH ORDINALITY AS u(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
            ) ic
            WHERE n.nspname = v_schema
              AND t.relname = 'order_item_modifiers'
              AND NOT ix.indisprimary
              AND am.amname = 'btree'
              AND ix.indisvalid = true
              AND ix.indisready = true
              AND ix.indislive = true
              AND ix.indpred IS NULL
              AND ix.indexprs IS NULL
              AND ix.indnkeyatts = 1
              AND ix.indnatts = 1
              AND ix.indisunique = false
              AND ix.indisexclusion = false
              AND ic.cols = ARRAY['modifier_group_id']
        ) INTO v_has_idx2;

        SELECT EXISTS (
            SELECT 1
            FROM pg_index ix
            JOIN pg_class i ON i.oid = ix.indexrelid
            JOIN pg_class t ON t.oid = ix.indrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            JOIN pg_am am ON am.oid = i.relam
            CROSS JOIN LATERAL (
                SELECT array_agg(a.attname ORDER BY u.ord) AS cols
                FROM unnest(string_to_array(ix.indkey::text, ' ')::int[]) WITH ORDINALITY AS u(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
            ) ic
            WHERE n.nspname = v_schema
              AND t.relname = 'order_item_modifiers'
              AND NOT ix.indisprimary
              AND am.amname = 'btree'
              AND ix.indisvalid = true
              AND ix.indisready = true
              AND ix.indislive = true
              AND ix.indpred IS NULL
              AND ix.indexprs IS NULL
              AND ix.indnkeyatts = 1
              AND ix.indnatts = 1
              AND ix.indisunique = false
              AND ix.indisexclusion = false
              AND ic.cols = ARRAY['modifier_option_id']
        ) INTO v_has_idx3;

        IF NOT v_has_idx1 OR NOT v_has_idx2 OR NOT v_has_idx3 THEN
            RAISE EXCEPTION 'Preflight Check 10 Failed: Table "%"."order_item_modifiers" missing valid btree index(es) on ("order_item_id"), ("modifier_group_id"), or ("modifier_option_id")', v_schema;
        END IF;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "order_item_modifiers" (
    "id" TEXT NOT NULL,
    "order_item_id" TEXT NOT NULL,
    "modifier_group_id" TEXT,
    "modifier_option_id" TEXT,
    "group_name" VARCHAR(100) NOT NULL,
    "option_name" VARCHAR(100) NOT NULL,
    "price_adjustment" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "action_type" "ModifierActionType" NOT NULL DEFAULT 'ADD',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_item_modifiers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_item_modifiers_order_item_id_fkey" FOREIGN KEY ("order_item_id")
        REFERENCES "order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "order_item_modifiers_modifier_group_id_fkey" FOREIGN KEY ("modifier_group_id")
        REFERENCES "modifier_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "order_item_modifiers_modifier_option_id_fkey" FOREIGN KEY ("modifier_option_id")
        REFERENCES "modifier_options"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "order_item_modifiers_order_item_id_idx" 
    ON "order_item_modifiers"("order_item_id");
CREATE INDEX IF NOT EXISTS "order_item_modifiers_modifier_group_id_idx" 
    ON "order_item_modifiers"("modifier_group_id");
CREATE INDEX IF NOT EXISTS "order_item_modifiers_modifier_option_id_idx" 
    ON "order_item_modifiers"("modifier_option_id");

-- ==============================================================================
-- PHASE-AWARE ROLLBACK STRATEGY (FOR AUDIT & DISASTER RECOVERY REFERENCE ONLY)
-- ==============================================================================
-- Phase A Rollback (Pre-Production / Before customer order snapshots exist):
--   DROP TABLE IF EXISTS "order_item_modifiers";
--   DROP TABLE IF EXISTS "menu_item_modifier_groups";
--   DROP TABLE IF EXISTS "modifier_options";
--   DROP TABLE IF EXISTS "modifier_groups";
--   DROP TYPE IF EXISTS "ModifierActionType";
--   DROP TYPE IF EXISTS "ModifierGroupType";
--   DROP TYPE IF EXISTS "ModifierSelectionType";
--
-- Phase B Rollback (Production / After customer customization records exist):
--   CRITICAL: NEVER drop "order_item_modifiers" table or truncate snapshot records.
--   Doing so destroys historical tax receipts, customer order dispute history, and
--   financial revenue integrity.
--
--   To safely disable the customization feature without data loss:
--   Set environment variable:
--     FOOD_CUSTOMIZATION_ENABLED=false
--   The API will automatically reject modifier payloads while continuing to accept
--   standard non-customized orders. All historical snapshots remain permanently preserved.
-- ==============================================================================
