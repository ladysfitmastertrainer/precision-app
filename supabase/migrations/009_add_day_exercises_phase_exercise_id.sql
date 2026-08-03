-- =============================================================================
-- 009_add_day_exercises_phase_exercise_id.sql
-- Fixes "Lưu cấu hình giáo án" → error:
--   day_exercises upsert failed: Could not find the 'phase_exercise_id'
--   column of 'day_exercises' in the schema cache
--
-- The commit-days endpoint upserts one row per assigned exercise into
-- `day_exercises` with the columns + conflict target below. The table was
-- created manually in Supabase but is missing `phase_exercise_id` (and may be
-- missing the related columns / unique index). This migration makes the table
-- match what /api/phases/[id]/commit-days expects, idempotently.
--
-- Run this ONCE in the Supabase SQL editor.
-- =============================================================================

-- ── Prerequisite: workout_days ────────────────────────────────────────────────
-- day_exercises.workout_day_id references workout_days(id). On the original
-- project workout_days was created BY HAND in Supabase and never captured in
-- schema.sql or a migration, so a fresh project lacks it and the FK below fails
-- with 42P01 (relation "workout_days" does not exist). Create it here first,
-- idempotently. Columns mirror what /api/phases/[id]/commit-days and the
-- deep-copy in /api/programs upsert. All access is via the service-role client
-- (createAdminClient), which bypasses RLS.
CREATE TABLE IF NOT EXISTS workout_days (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phase_id    UUID REFERENCES phases (id)          ON DELETE CASCADE,
  program_id  UUID REFERENCES training_blocks (id) ON DELETE CASCADE,
  day_key     UUID NOT NULL,
  type        TEXT,
  label       TEXT,
  day_order   INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Existing manual installs: backfill any missing columns (no-op if present).
ALTER TABLE workout_days ADD COLUMN IF NOT EXISTS phase_id   UUID;
ALTER TABLE workout_days ADD COLUMN IF NOT EXISTS program_id UUID;
ALTER TABLE workout_days ADD COLUMN IF NOT EXISTS day_key    UUID;
ALTER TABLE workout_days ADD COLUMN IF NOT EXISTS type       TEXT;
ALTER TABLE workout_days ADD COLUMN IF NOT EXISTS label      TEXT;
ALTER TABLE workout_days ADD COLUMN IF NOT EXISTS day_order  INTEGER NOT NULL DEFAULT 0;

-- UNIQUE(day_key) — conflict target for the commit-days upsert (onConflict: 'day_key').
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'workout_days_day_key_key'
  ) THEN
    ALTER TABLE workout_days ADD CONSTRAINT workout_days_day_key_key UNIQUE (day_key);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_workout_days_phase_id ON workout_days (phase_id);

-- Service-role-only table: enable RLS, no policies (admin client bypasses RLS).
ALTER TABLE workout_days ENABLE ROW LEVEL SECURITY;

-- Create the table if it does not exist yet (fresh installs).
CREATE TABLE IF NOT EXISTS day_exercises (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_day_id   UUID NOT NULL REFERENCES workout_days (id)   ON DELETE CASCADE,
  phase_exercise_id UUID NOT NULL REFERENCES phase_exercises (id) ON DELETE CASCADE,
  order_label      TEXT,
  loading_style    TEXT NOT NULL DEFAULT 'horizontal',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Existing installs: add any missing columns (no-op if already present).
-- The table was created manually and is missing several columns, so add them
-- all as nullable here, then attach FKs + the unique constraint below.
ALTER TABLE day_exercises
  ADD COLUMN IF NOT EXISTS workout_day_id UUID;

ALTER TABLE day_exercises
  ADD COLUMN IF NOT EXISTS phase_exercise_id UUID;

ALTER TABLE day_exercises
  ADD COLUMN IF NOT EXISTS order_label TEXT;

ALTER TABLE day_exercises
  ADD COLUMN IF NOT EXISTS loading_style TEXT NOT NULL DEFAULT 'horizontal';

-- Ensure the FKs exist (added separately so they also cover tables created
-- before these columns were tracked). Guarded so re-runs are safe.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'day_exercises_workout_day_id_fkey'
  ) THEN
    ALTER TABLE day_exercises
      ADD CONSTRAINT day_exercises_workout_day_id_fkey
      FOREIGN KEY (workout_day_id) REFERENCES workout_days (id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'day_exercises_phase_exercise_id_fkey'
  ) THEN
    ALTER TABLE day_exercises
      ADD CONSTRAINT day_exercises_phase_exercise_id_fkey
      FOREIGN KEY (phase_exercise_id) REFERENCES phase_exercises (id) ON DELETE CASCADE;
  END IF;
END $$;

-- Conflict target for the upsert: (workout_day_id, phase_exercise_id).
-- A UNIQUE constraint (not just an index) is required for ON CONFLICT to match.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'day_exercises_day_phase_exercise_key'
  ) THEN
    ALTER TABLE day_exercises
      ADD CONSTRAINT day_exercises_day_phase_exercise_key
      UNIQUE (workout_day_id, phase_exercise_id);
  END IF;
END $$;
