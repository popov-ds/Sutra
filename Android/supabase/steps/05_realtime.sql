-- Step 5/5: Supabase Realtime — уведомления о push других устройств (postgres_changes → pull).
-- После шага 4. В Dashboard можно также: Database → Replication → включить таблицы.

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['clients', 'client_requests', 'products', 'purchases', 'tasks']
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;