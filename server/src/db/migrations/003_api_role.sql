-- Least privilege: the API role may only READ business data.
-- Every change to users, applications and their history is written by the Temporal
-- worker (activities), so the API physically cannot bypass the workflows.
-- The role itself is created by docker/postgres/10-init-databases.sh.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'certsite_api') THEN
    GRANT USAGE ON SCHEMA public TO certsite_api;
    REVOKE ALL ON users, applications, application_events, notifications FROM certsite_api;
    GRANT SELECT ON users, applications, application_events, notifications, schema_migrations TO certsite_api;
    -- security infrastructure owned by the API: sessions and the audit journal
    GRANT SELECT, INSERT, UPDATE ON refresh_tokens TO certsite_api;
    GRANT SELECT, INSERT ON audit_log TO certsite_api;
    GRANT USAGE ON SEQUENCE audit_log_id_seq TO certsite_api;
  END IF;
END
$$;
