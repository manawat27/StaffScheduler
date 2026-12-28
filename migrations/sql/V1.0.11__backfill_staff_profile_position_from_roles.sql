-- ============================================================
-- V1.0.11 — Backfill staff_profile.position_id from assigned roles
-- ============================================================

-- Ensure manager positions are linked to manager role codes when present
UPDATE position
SET
  role_code = 'foh_manager',
  role_scope = 'FOH'
WHERE lower(name) = 'front of house manager'
  AND (role_code IS NULL OR role_code = '');

UPDATE position
SET
  role_code = 'boh_manager',
  role_scope = 'BOH'
WHERE lower(name) = 'general manager'
  AND (role_code IS NULL OR role_code = '');

WITH candidate_positions AS (
  SELECT
    sp.id AS staff_profile_id,
    p.id AS position_id,
    ROW_NUMBER() OVER (
      PARTITION BY sp.id
      ORDER BY
        CASE
          WHEN r.role_type = 'SUB' THEN 1
          WHEN aur.role_code IN ('foh_manager', 'boh_manager') THEN 2
          ELSE 3
        END,
        aur.role_code
    ) AS rn
  FROM staff_profile sp
  JOIN app_user_roles aur
    ON aur.user_uuid = sp.user_uuid
  JOIN app_users_roles r
    ON r.code = aur.role_code
  JOIN position p
    ON p.role_code = aur.role_code
   AND p.is_active = TRUE
)
UPDATE staff_profile sp
SET position_id = cp.position_id
FROM candidate_positions cp
WHERE sp.id = cp.staff_profile_id
  AND cp.rn = 1;
