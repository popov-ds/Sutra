-- notified_users.last_notification_id — только курсор (BIGINT), без FK на notifications.

DO $drop_notified_users_notification_fk$
DECLARE
  r RECORD;
BEGIN
  IF to_regclass('public.notified_users') IS NULL THEN
    RETURN;
  END IF;

  FOR r IN
    SELECT con.conname AS name
    FROM pg_constraint con
    INNER JOIN pg_class rel ON rel.oid = con.conrelid
    INNER JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    INNER JOIN pg_class frel ON frel.oid = con.confrelid
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'notified_users'
      AND frel.relname = 'notifications'
      AND con.contype = 'f'
  LOOP
    EXECUTE format('ALTER TABLE notified_users DROP CONSTRAINT IF EXISTS %I', r.name);
  END LOOP;
END
$drop_notified_users_notification_fk$;