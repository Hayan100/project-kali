-- Server schema. Tests, answers, highlights, notes and analytics live on the student's device (IndexedDB).
-- The server keeps the admin copy of the content, licences, progress backups and anonymous stats.
-- The qbank schema is NOT exposed through the Supabase REST API: only server code (DATABASE_URL) reads it.
BEGIN;
CREATE SCHEMA qbank;
REVOKE ALL ON SCHEMA qbank FROM PUBLIC, anon, authenticated;

CREATE TABLE qbank.admins(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE);

CREATE TABLE qbank.banks(
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{1,40}$'),
  name text NOT NULL,
  exam text NOT NULL CHECK (exam IN ('step1','step2ck','step3','other')),
  description text NOT NULL DEFAULT '',
  published boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  current_release integer);                   -- release students download

-- Admin copy of the content. data = {stem_html, choices{A..}, correct, explanation_html, choice_explanations{}, objective, images[]}
CREATE TABLE qbank.questions(
  bank_id text NOT NULL REFERENCES qbank.banks(id),
  id text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  status text NOT NULL CHECK (status IN ('ready','pending','archived')),
  subject text NOT NULL,
  system text NOT NULL,
  topic text NOT NULL DEFAULT '',
  data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bank_id, id));

-- Every version ever published, so old attempts can show exactly what the student saw.
CREATE TABLE qbank.question_versions(
  bank_id text NOT NULL,
  question_id text NOT NULL,
  version integer NOT NULL,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bank_id, question_id, version),
  FOREIGN KEY (bank_id, question_id) REFERENCES qbank.questions(bank_id, id) ON DELETE CASCADE);

-- A published, encrypted snapshot of a bank on the CDN. manifest = chunk list, hashes, question index (no content).
CREATE TABLE qbank.bank_releases(
  bank_id text NOT NULL REFERENCES qbank.banks(id),
  release integer NOT NULL,
  manifest_url text NOT NULL,
  question_count integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bank_id, release));
ALTER TABLE qbank.banks ADD FOREIGN KEY (id, current_release) REFERENCES qbank.bank_releases(bank_id, release);

-- Licences: registered devices, the single active session, abuse controls.
CREATE TABLE qbank.devices(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  revoked boolean NOT NULL DEFAULT false);
CREATE INDEX ON qbank.devices(user_id) WHERE NOT revoked;

CREATE TABLE qbank.user_standing(
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'ok' CHECK (status IN ('ok','limited','review','banned')),
  suspicion integer NOT NULL DEFAULT 0,
  active_device uuid REFERENCES qbank.devices(id),   -- one active session at a time
  daily_key_limit integer NOT NULL DEFAULT 120,      -- new accounts start low, raised with normal use
  note text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now());

-- Progress backups and answer counts are not here: they live in the API Worker (R2 and Durable Objects, see apps/api).

CREATE TABLE qbank.question_reports(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bank_id text NOT NULL,
  question_id text NOT NULL,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','fixed','rejected')),
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE qbank.audit_log(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor uuid NOT NULL,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}',
  at timestamptz NOT NULL DEFAULT now());

-- Defense in depth: RLS on, no policies. Only the server's database role (which bypasses RLS) can read or write.
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'qbank' LOOP
    EXECUTE format('ALTER TABLE qbank.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
COMMIT;
