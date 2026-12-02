-- last_notification_id: users → notified_users (1:1, как settings).

CREATE TABLE IF NOT EXISTS notified_users (
  user_id BIGINT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  last_notification_id BIGINT REFERENCES notifications (id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $fill_notified_users$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'last_notification_id'
  ) THEN
    INSERT INTO notified_users (user_id, last_notification_id, created_at, updated_at)
    SELECT u.id, u.last_notification_id, u.created_at, u.updated_at
    FROM users u
    ON CONFLICT (user_id) DO UPDATE
    SET
      last_notification_id = COALESCE(EXCLUDED.last_notification_id, notified_users.last_notification_id),
      updated_at = now();
  ELSE
    INSERT INTO notified_users (user_id, created_at, updated_at)
    SELECT u.id, u.created_at, u.updated_at
    FROM users u
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
END
$fill_notified_users$;

ALTER TABLE users DROP COLUMN IF EXISTS last_notification_id;