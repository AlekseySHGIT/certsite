-- Links every application event to the Temporal run / Update that produced it.
ALTER TABLE application_events ADD COLUMN IF NOT EXISTS run_id text;
ALTER TABLE application_events ADD COLUMN IF NOT EXISTS update_id text;
