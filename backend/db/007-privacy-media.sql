-- Numbered 007 because staging already uses 005 and 006; every version is checked and applied on its own.
-- Gallery thumbnails are made on first request, so existing photos need no backfill.
ALTER TABLE media ADD COLUMN IF NOT EXISTS thumb bytea;
-- Name shown to the guest and on the wishes wall; empty falls back to the CMS name.
ALTER TABLE guests ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '' CHECK (length(display_name) <= 120);
-- A hidden wish stays stored and visible to its guest and the admin, but not on the public wall.
ALTER TABLE responses ADD COLUMN IF NOT EXISTS hidden boolean NOT NULL DEFAULT false;
