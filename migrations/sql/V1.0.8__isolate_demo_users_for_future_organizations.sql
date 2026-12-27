-- ============================================================
-- V1.0.8 — Keep demo seed users out of future tenant schemas
-- ============================================================

DO $$
DECLARE
  current_schema_name TEXT := current_schema();
  remove_uuid_pattern_one TEXT;
  remove_uuid_pattern_two TEXT;
  staff_profile_ids UUID[];
BEGIN
  IF current_schema_name = 'org_5c4179f0-67fb-4db5-85ec-9c8671889a11' THEN
    remove_uuid_pattern_one := 'c2%';
  ELSIF current_schema_name = 'org_5c4179f0-67fb-4db5-85ec-9c8671889a22' THEN
    remove_uuid_pattern_one := 'c1%';
  ELSE
    remove_uuid_pattern_one := 'c1%';
    remove_uuid_pattern_two := 'c2%';
  END IF;

  SELECT ARRAY_AGG(id)
  INTO staff_profile_ids
  FROM staff_profile
  WHERE user_uuid::TEXT LIKE remove_uuid_pattern_one
     OR (
       remove_uuid_pattern_two IS NOT NULL
       AND user_uuid::TEXT LIKE remove_uuid_pattern_two
     );

  IF staff_profile_ids IS NOT NULL THEN
    UPDATE schedule_shift
    SET staff_profile_id = NULL
    WHERE staff_profile_id = ANY(staff_profile_ids);

    DELETE FROM shift_pool_request
    WHERE staff_profile_id = ANY(staff_profile_ids);

    DELETE FROM staff_profile
    WHERE id = ANY(staff_profile_ids);
  END IF;

  DELETE FROM app_users
  WHERE uuid::TEXT LIKE remove_uuid_pattern_one
     OR (
       remove_uuid_pattern_two IS NOT NULL
       AND uuid::TEXT LIKE remove_uuid_pattern_two
     );
END $$;
