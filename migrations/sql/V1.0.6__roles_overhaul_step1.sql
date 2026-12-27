-- ============================================================
-- V1.0.6 — Roles overhaul step 1 (multi-role foundation)
-- ============================================================

-- 1) Extend app_users_roles with role metadata
ALTER TABLE app_users_roles
  ADD COLUMN IF NOT EXISTS role_type VARCHAR(20),
  ADD COLUMN IF NOT EXISTS role_scope VARCHAR(20),
  ADD COLUMN IF NOT EXISTS is_system BOOLEAN DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'ck_app_users_roles_role_type'
  ) THEN
    ALTER TABLE app_users_roles
      ADD CONSTRAINT ck_app_users_roles_role_type
      CHECK (role_type IN ('MAIN', 'SUB', 'LEGACY'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'ck_app_users_roles_role_scope'
  ) THEN
    ALTER TABLE app_users_roles
      ADD CONSTRAINT ck_app_users_roles_role_scope
      CHECK (role_scope IS NULL OR role_scope IN ('FOH', 'BOH'));
  END IF;
END $$;

-- 2) Seed new main roles
UPDATE app_users_roles
SET
  description = 'Admin',
  role_type = 'MAIN',
  role_scope = NULL,
  is_system = TRUE
WHERE code = 'admin';

INSERT INTO app_users_roles (
  code,
  description,
  role_type,
  role_scope,
  is_system,
  effective_date,
  expiry_date,
  who_created
)
VALUES
  ('foh', 'Front-of-House', 'MAIN', 'FOH', TRUE, CURRENT_TIMESTAMP, '2099-12-31 23:59:59', 'system'),
  ('boh', 'Back-of-House', 'MAIN', 'BOH', TRUE, CURRENT_TIMESTAMP, '2099-12-31 23:59:59', 'system'),
  ('foh_manager', 'Front-of-House Manager', 'MAIN', 'FOH', TRUE, CURRENT_TIMESTAMP, '2099-12-31 23:59:59', 'system'),
  ('boh_manager', 'Back-of-House Manager', 'MAIN', 'BOH', TRUE, CURRENT_TIMESTAMP, '2099-12-31 23:59:59', 'system')
ON CONFLICT (code) DO UPDATE
SET
  description = EXCLUDED.description,
  role_type = EXCLUDED.role_type,
  role_scope = EXCLUDED.role_scope,
  is_system = EXCLUDED.is_system;

-- 3) Mark legacy and seeded dynamic roles
UPDATE app_users_roles
SET
  role_type = 'LEGACY',
  role_scope = NULL,
  is_system = TRUE
WHERE code IN ('general_manager', 'front_of_house_manager');

UPDATE app_users_roles
SET
  role_type = 'SUB',
  role_scope = 'FOH',
  is_system = TRUE
WHERE code IN ('host', 'server', 'expo', 'bartender');

-- 3b) Promote legacy manager assignments on app_users.role to new manager codes
UPDATE app_users
SET role = 'boh_manager'
WHERE role = 'general_manager';

UPDATE app_users
SET role = 'foh_manager'
WHERE role = 'front_of_house_manager';

-- 4) Create user-role assignment table for multi-role support
CREATE TABLE IF NOT EXISTS app_user_roles (
  user_uuid UUID NOT NULL,
  role_code VARCHAR(50) NOT NULL,
  assigned_by VARCHAR(100),
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_app_user_roles PRIMARY KEY (user_uuid, role_code),
  CONSTRAINT fk_app_user_roles_user FOREIGN KEY (user_uuid) REFERENCES app_users (uuid) ON DELETE CASCADE,
  CONSTRAINT fk_app_user_roles_role FOREIGN KEY (role_code) REFERENCES app_users_roles (code)
);

COMMENT ON TABLE app_user_roles IS 'Many-to-many role assignments for users.';
COMMENT ON COLUMN app_user_roles.user_uuid IS 'App user UUID.';
COMMENT ON COLUMN app_user_roles.role_code IS 'Assigned role code from app_users_roles.';
COMMENT ON COLUMN app_user_roles.assigned_by IS 'Actor who assigned the role.';
COMMENT ON COLUMN app_user_roles.assigned_at IS 'Timestamp when role assignment was created.';

-- 5) Helper for legacy role -> multi-role mapping
CREATE OR REPLACE FUNCTION get_mapped_roles_from_legacy_role(legacy_role VARCHAR)
RETURNS VARCHAR[]
LANGUAGE plpgsql
AS $$
DECLARE
  mapped_roles VARCHAR[];
BEGIN
  IF legacy_role = 'admin' THEN
    mapped_roles := ARRAY['admin'];
  ELSIF legacy_role = 'general_manager' THEN
    mapped_roles := ARRAY['boh_manager', 'boh'];
  ELSIF legacy_role = 'front_of_house_manager' THEN
    mapped_roles := ARRAY['foh_manager', 'foh'];
  ELSIF legacy_role IN ('host', 'server', 'expo', 'bartender') THEN
    mapped_roles := ARRAY['foh', legacy_role];
  ELSIF legacy_role IS NOT NULL AND legacy_role <> '' THEN
    mapped_roles := ARRAY[legacy_role];
  ELSE
    mapped_roles := ARRAY[]::VARCHAR[];
  END IF;

  RETURN mapped_roles;
END;
$$;

-- 6) Backfill user role assignments from legacy app_users.role
INSERT INTO app_user_roles (user_uuid, role_code, assigned_by)
SELECT
  u.uuid,
  mapped.role_code,
  'system'
FROM app_users u
CROSS JOIN LATERAL UNNEST(get_mapped_roles_from_legacy_role(u.role)) AS mapped(role_code)
ON CONFLICT (user_uuid, role_code) DO NOTHING;

-- 7) Keep assignments in sync while legacy role column is still in use
CREATE OR REPLACE FUNCTION sync_app_user_roles_from_legacy_role()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  old_roles VARCHAR[];
  new_roles VARCHAR[];
BEGIN
  old_roles := CASE
    WHEN TG_OP = 'UPDATE' THEN get_mapped_roles_from_legacy_role(OLD.role)
    ELSE ARRAY[]::VARCHAR[]
  END;
  new_roles := get_mapped_roles_from_legacy_role(NEW.role);

  DELETE FROM app_user_roles aur
  WHERE aur.user_uuid = NEW.uuid
    AND aur.role_code = ANY(old_roles)
    AND NOT (aur.role_code = ANY(new_roles));

  INSERT INTO app_user_roles (user_uuid, role_code, assigned_by)
  SELECT NEW.uuid, role_code, COALESCE(NEW.who_updated, NEW.who_created, 'system')
  FROM UNNEST(new_roles) AS role_code
  ON CONFLICT (user_uuid, role_code) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_app_user_roles_from_legacy_role ON app_users;

CREATE TRIGGER trg_sync_app_user_roles_from_legacy_role
AFTER INSERT OR UPDATE OF role ON app_users
FOR EACH ROW
EXECUTE FUNCTION sync_app_user_roles_from_legacy_role();
