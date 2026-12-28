-- ============================================================
-- V1.0.10 — Unify positions with sub-role taxonomy
-- ============================================================

ALTER TABLE position
  ADD COLUMN IF NOT EXISTS role_code VARCHAR(50),
  ADD COLUMN IF NOT EXISTS role_scope VARCHAR(20);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_position_role_code'
  ) THEN
    ALTER TABLE position
      ADD CONSTRAINT fk_position_role_code
      FOREIGN KEY (role_code) REFERENCES app_users_roles (code);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'ck_position_role_scope'
  ) THEN
    ALTER TABLE position
      ADD CONSTRAINT ck_position_role_scope
      CHECK (role_scope IS NULL OR role_scope IN ('FOH', 'BOH'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_position_role_code
ON position (role_code)
WHERE role_code IS NOT NULL;

-- Link existing positions to existing sub-roles where name/code matches
UPDATE position p
SET
  role_code = r.code,
  role_scope = r.role_scope
FROM app_users_roles r
WHERE r.role_type = 'SUB'
  AND (
    lower(regexp_replace(p.name, '[^a-zA-Z0-9]+', '_', 'g')) = r.code
    OR p.name = r.description
  )
  AND (p.role_code IS NULL OR p.role_code = r.code);
