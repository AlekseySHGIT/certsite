-- Application database (read model + accounts). Temporal keeps its own databases.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  name          text NOT NULL,
  role          text NOT NULL CHECK (role IN ('client','manager','expert','admin')),
  profile       jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id    uuid NOT NULL,
  token_hash   text NOT NULL UNIQUE,
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  replaced_by  uuid,
  created_at   timestamptz NOT NULL DEFAULT now(),
  user_agent   text,
  ip           text
);
CREATE INDEX IF NOT EXISTS refresh_tokens_family_idx ON refresh_tokens(family_id);

CREATE SEQUENCE IF NOT EXISTS app_number_seq START 600;
CREATE SEQUENCE IF NOT EXISTS invoice_seq START 1;
CREATE SEQUENCE IF NOT EXISTS certificate_seq START 1;

CREATE TABLE IF NOT EXISTS applications (
  id                 uuid PRIMARY KEY,
  app_number         integer NOT NULL UNIQUE DEFAULT nextval('app_number_seq'),
  workflow_id        text NOT NULL,
  title              text NOT NULL,
  task_type          text NOT NULL DEFAULT '',
  type_code          text NOT NULL DEFAULT '9',
  status             text NOT NULL,
  client_id          uuid NOT NULL,
  client_name        text NOT NULL,
  manager_id         uuid,
  manager_name       text,
  expert_id          uuid,
  expert_name        text,
  amount             numeric(12,2),
  invoice_number     text,
  fsa_number         text,
  certificate_number text,
  rejection_reason   text,
  data               jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS applications_client_idx ON applications(client_id);
CREATE INDEX IF NOT EXISTS applications_expert_idx ON applications(expert_id);
CREATE INDEX IF NOT EXISTS applications_status_idx ON applications(status);

CREATE TABLE IF NOT EXISTS application_events (
  id             uuid PRIMARY KEY,
  application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  type           text NOT NULL,
  status         text NOT NULL,
  actor_id       text NOT NULL,
  actor_name     text NOT NULL,
  actor_role     text NOT NULL,
  message        text NOT NULL,
  created_at     timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS application_events_app_idx ON application_events(application_id, created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id             uuid PRIMARY KEY,
  application_id uuid REFERENCES applications(id) ON DELETE CASCADE,
  user_id        uuid,
  role           text,
  message        text NOT NULL,
  read_at        timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- Audit journal ("Запросы"): every login and every action, successful or not.
CREATE TABLE IF NOT EXISTS audit_log (
  id               bigserial PRIMARY KEY,
  at               timestamptz NOT NULL DEFAULT now(),
  actor_id         text,
  actor_name       text,
  actor_role       text,
  impersonated_by  text,
  action           text NOT NULL,
  target_type      text,
  target_id        text,
  target_label     text,
  result           text NOT NULL DEFAULT 'success' CHECK (result IN ('success','failure')),
  message          text,
  details          jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip               text,
  user_agent       text,
  source           text NOT NULL DEFAULT 'api' -- api | workflow | simulation
);
CREATE INDEX IF NOT EXISTS audit_log_at_idx ON audit_log(at DESC);
CREATE INDEX IF NOT EXISTS audit_log_actor_idx ON audit_log(actor_id);
CREATE INDEX IF NOT EXISTS audit_log_action_idx ON audit_log(action);
