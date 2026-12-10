-- Step 6/6: счётчик revision на пользователя (дешёвая проверка «нужен pull»).

CREATE TABLE IF NOT EXISTS user_sync_state (
  user_id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  revision BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE user_sync_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_sync_state_select ON user_sync_state;
CREATE POLICY user_sync_state_select ON user_sync_state
  FOR SELECT USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.bump_user_sync_revision()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    uid := OLD.user_id;
  ELSE
    uid := NEW.user_id;
  END IF;
  INSERT INTO user_sync_state (user_id, revision, updated_at)
  VALUES (uid, 1, now())
  ON CONFLICT (user_id) DO UPDATE
  SET revision = user_sync_state.revision + 1,
      updated_at = now();
  RETURN COALESCE(NEW, OLD);
END;
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['clients', 'client_requests', 'products', 'purchases', 'tasks']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_sync_revision ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_sync_revision
       AFTER INSERT OR UPDATE OR DELETE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.bump_user_sync_revision()',
      t, t
    );
  END LOOP;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'user_sync_state'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_sync_state;
  END IF;
END $$;