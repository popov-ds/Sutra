-- Run in Supabase SQL Editor (Dashboard → SQL → New query).
-- Enables email OTP sign-in and per-user CRM data with RLS.

CREATE TABLE IF NOT EXISTS clients (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  health_tags TEXT NOT NULL DEFAULT '[]',
  family_notes TEXT NOT NULL DEFAULT '',
  client_request_id TEXT,
  regular_since TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  deleted_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS client_requests (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  deleted_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS products (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  duration_days INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  deleted_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS purchases (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  purchased_on TEXT NOT NULL,
  received_on TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  deleted_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS tasks (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  purchase_id TEXT,
  touch_on TEXT NOT NULL,
  type TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  source TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  deleted_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_clients_updated ON clients (user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_client_requests_updated ON client_requests (user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_products_updated ON products (user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_purchases_updated ON purchases (user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_tasks_updated ON tasks (user_id, updated_at);

ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS clients_self ON clients;
DROP POLICY IF EXISTS client_requests_self ON client_requests;
DROP POLICY IF EXISTS products_self ON products;
DROP POLICY IF EXISTS purchases_self ON purchases;
DROP POLICY IF EXISTS tasks_self ON tasks;

CREATE POLICY clients_self ON clients FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY client_requests_self ON client_requests FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY products_self ON products FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY purchases_self ON purchases FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY tasks_self ON tasks FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Realtime (см. steps/05_realtime.sql)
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

-- Revision (см. steps/06_sync_revision.sql)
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
