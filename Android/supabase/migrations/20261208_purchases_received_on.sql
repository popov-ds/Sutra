-- Run in Supabase SQL Editor if the project already exists.
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS received_on TEXT;