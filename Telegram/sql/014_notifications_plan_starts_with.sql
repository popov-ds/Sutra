ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS plan_starts_with VARCHAR(30);