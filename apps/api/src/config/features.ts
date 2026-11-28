// ============================================================
// Feature Flags
//
// FOOD_CUSTOMIZATION_ENABLED must be EXPLICITLY set to 'true'.
// Any other value (missing, 'false', '0', etc.) disables it.
// This ensures the feature is OFF by default until the
// migration_customizations.sql has been applied to the database.
// ============================================================

/**
 * Returns true ONLY when FOOD_CUSTOMIZATION_ENABLED env var is
 * the exact string 'true'. Safe to call on every request.
 */
export function isFoodCustomizationEnabled(): boolean {
  return process.env.FOOD_CUSTOMIZATION_ENABLED === 'true';
}
