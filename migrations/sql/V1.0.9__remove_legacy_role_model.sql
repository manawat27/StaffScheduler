-- ============================================================
-- V1.0.9 — Remove legacy single-role model and legacy role codes
-- ============================================================

-- Remove any legacy assignments first
DELETE FROM app_user_roles
WHERE role_code IN ('general_manager', 'front_of_house_manager');

-- Remove legacy role records
DELETE FROM app_users_roles
WHERE code IN ('general_manager', 'front_of_house_manager');

-- Remove legacy sync trigger/function and helper function
DROP TRIGGER IF EXISTS trg_sync_app_user_roles_from_legacy_role ON app_users;
DROP FUNCTION IF EXISTS sync_app_user_roles_from_legacy_role();
DROP FUNCTION IF EXISTS get_mapped_roles_from_legacy_role(VARCHAR);

-- Remove compatibility column from app_users now that app_user_roles is canonical
ALTER TABLE app_users
  DROP CONSTRAINT IF EXISTS fk_user_role;

ALTER TABLE app_users
  DROP COLUMN IF EXISTS role;

-- Tighten role_type check: no LEGACY role type after hard cleanup
ALTER TABLE app_users_roles
  DROP CONSTRAINT IF EXISTS ck_app_users_roles_role_type;

ALTER TABLE app_users_roles
  ADD CONSTRAINT ck_app_users_roles_role_type
  CHECK (role_type IN ('MAIN', 'SUB'));
