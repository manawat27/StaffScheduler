-- ============================================================
-- V1.3.0 — Split availability into morning / night shifts
-- Replaces the single is_available boolean with two columns:
--   is_available_morning  (covers Morning & Afternoon shift types)
--   is_available_night    (covers Evening & Closing shift types)
-- Existing rows default both to TRUE.
-- ============================================================

ALTER TABLE availability
    ADD COLUMN is_available_morning BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN is_available_night   BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE availability
    DROP COLUMN is_available;
