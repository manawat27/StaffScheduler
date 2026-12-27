-- ============================================================
-- V1.0.7 — Remove demo users seeded into the wrong tenant schema
-- ============================================================

DO $$
DECLARE
  current_schema_name TEXT := current_schema();
BEGIN
  IF current_schema_name = 'org_5c4179f0-67fb-4db5-85ec-9c8671889a11' THEN
    UPDATE schedule_shift
    SET staff_profile_id = NULL
    WHERE staff_profile_id IN (
      SELECT id
      FROM staff_profile
      WHERE user_uuid IN (
        SELECT uuid
        FROM app_users
        WHERE uuid::TEXT LIKE 'c2%'
      )
    );

    DELETE FROM shift_pool_request
    WHERE staff_profile_id IN (
      SELECT id
      FROM staff_profile
      WHERE user_uuid IN (
        SELECT uuid
        FROM app_users
        WHERE uuid::TEXT LIKE 'c2%'
      )
    );

    DELETE FROM staff_profile
    WHERE user_uuid IN (
      SELECT uuid
      FROM app_users
      WHERE uuid::TEXT LIKE 'c2%'
    );

    DELETE FROM app_users
    WHERE uuid::TEXT LIKE 'c2%';
  ELSIF current_schema_name = 'org_5c4179f0-67fb-4db5-85ec-9c8671889a22' THEN
    UPDATE schedule_shift
    SET staff_profile_id = NULL
    WHERE staff_profile_id IN (
      SELECT id
      FROM staff_profile
      WHERE user_uuid IN (
        SELECT uuid
        FROM app_users
        WHERE uuid::TEXT LIKE 'c1%'
      )
    );

    DELETE FROM shift_pool_request
    WHERE staff_profile_id IN (
      SELECT id
      FROM staff_profile
      WHERE user_uuid IN (
        SELECT uuid
        FROM app_users
        WHERE uuid::TEXT LIKE 'c1%'
      )
    );

    DELETE FROM staff_profile
    WHERE user_uuid IN (
      SELECT uuid
      FROM app_users
      WHERE uuid::TEXT LIKE 'c1%'
    );

    DELETE FROM app_users
    WHERE uuid::TEXT LIKE 'c1%';
  END IF;
END $$;
