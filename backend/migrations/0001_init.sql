-- LEFA S0 — core schema (PRD S0 §7).
-- Conventions: uuid PKs, timestamptz, text + CHECK instead of enums (cheaper to evolve),
-- state transitions enforced by triggers so every write path (API, seed, ops SQL) obeys them.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------- request context
-- The API sets these per transaction (SET LOCAL ROLE lefa_app + set_config(..., true)).
CREATE OR REPLACE FUNCTION app_user_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.user_id', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION app_has_role(r text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT r = ANY (string_to_array(coalesce(nullif(current_setting('app.roles', true), ''), ''), ','))
$$;

CREATE OR REPLACE FUNCTION app_is_staff() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT app_has_role('moderator') OR app_has_role('admin')
$$;

-- True when the statement runs as the restricted request role (API path).
-- Owner/superuser sessions (migrations, seed, ops) skip actor checks but still get validity checks.
CREATE OR REPLACE FUNCTION app_is_request() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT current_user = 'lefa_app'
$$;

CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------- identity
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL,
  display_name  text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 60),
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));

-- Auth provider is an open decision (PRD §12); local password credentials live apart from users
-- so swapping to an external IdP only replaces this table + sessions.
CREATE TABLE user_credentials (
  user_id        uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  password_hash  text NOT NULL,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  user_agent  text,
  ip          inet
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE user_roles (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        text NOT NULL CHECK (role IN ('user', 'creator', 'moderator', 'admin')),
  granted_at  timestamptz NOT NULL DEFAULT now(),
  granted_by  uuid REFERENCES users(id),
  PRIMARY KEY (user_id, role)
);

-- ---------------------------------------------------------------- assets
CREATE TABLE assets (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          uuid NOT NULL REFERENCES users(id),
  type              text NOT NULL CHECK (type IN ('image', 'document')),
  purpose           text NOT NULL CHECK (purpose IN ('avatar', 'cover', 'gallery', 'rights_evidence', 'attachment')),
  original_filename text NOT NULL,
  content_hash      text,                       -- sha256 hex of stored (sanitized) bytes
  mime              text NOT NULL,
  byte_size         bigint NOT NULL CHECK (byte_size > 0),   -- declared at presign, replaced by real size
  storage_key       text NOT NULL UNIQUE,
  visibility        text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  status            text NOT NULL DEFAULT 'pending_upload'
                    CHECK (status IN ('pending_upload', 'ready', 'rejected')),
  reject_reason     text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  uploaded_at       timestamptz,
  CHECK (purpose <> 'rights_evidence' OR visibility = 'private')
);
CREATE INDEX assets_owner_idx ON assets (owner_id, created_at DESC);
CREATE INDEX assets_hash_idx ON assets (content_hash);

-- ---------------------------------------------------------------- profiles
CREATE TABLE profiles (
  user_id          uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  handle           text NOT NULL UNIQUE CHECK (handle ~ '^[a-z0-9_]{3,30}$'),
  bio              text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 500),
  avatar_asset_id  uuid REFERENCES assets(id) ON DELETE SET NULL
);

-- ---------------------------------------------------------------- creations
CREATE TABLE creations (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          uuid NOT NULL REFERENCES users(id),
  slug              text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
  title             text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  summary           text NOT NULL DEFAULT '' CHECK (char_length(summary) <= 2000),
  category          text NOT NULL DEFAULT 'other'
                    CHECK (category IN ('vehicle', 'building', 'character', 'mech', 'scene', 'technic', 'other')),
  visibility        text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'unlisted', 'public')),
  -- draft: creator-only; active: published per visibility; restricted: temporary moderation hold;
  -- removed: taken down after review.
  lifecycle_status  text NOT NULL DEFAULT 'draft' CHECK (lifecycle_status IN ('draft', 'active', 'restricted', 'removed')),
  -- Paid distribution flag. S5 builds listings on top; S0 only guarantees it cannot be 'paid'
  -- without an approved, unexpired rights record that grants paid_sale.
  sale_mode         text NOT NULL DEFAULT 'none' CHECK (sale_mode IN ('none', 'paid')),
  cover_asset_id    uuid REFERENCES assets(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  published_at      timestamptz
);
CREATE INDEX creations_owner_idx ON creations (owner_id, updated_at DESC);
CREATE INDEX creations_public_feed_idx ON creations (published_at DESC)
  WHERE visibility = 'public' AND lifecycle_status = 'active';
CREATE TRIGGER creations_touch BEFORE UPDATE ON creations FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------- releases
-- Immutable snapshot of model/instructions/BOM (PRD §4). S0 stores the manifest only;
-- S2 fills manifest with asset references.
CREATE TABLE creation_releases (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creation_id   uuid NOT NULL REFERENCES creations(id) ON DELETE CASCADE,
  version       text NOT NULL CHECK (version ~ '^[0-9]+\.[0-9]+(\.[0-9]+)?$'),
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_review', 'published', 'paused', 'removed')),
  changelog     text NOT NULL DEFAULT '' CHECK (char_length(changelog) <= 5000),
  manifest      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  published_at  timestamptz,
  UNIQUE (creation_id, version)
);
CREATE INDEX creation_releases_status_idx ON creation_releases (status, creation_id);
CREATE TRIGGER creation_releases_touch BEFORE UPDATE ON creation_releases FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------- rights
CREATE TABLE rights_records (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creation_id        uuid NOT NULL REFERENCES creations(id) ON DELETE CASCADE,
  created_by         uuid NOT NULL REFERENCES users(id),
  rights_type        text NOT NULL CHECK (rights_type IN ('original', 'co_creation', 'third_party_ip', 'licensed')),
  -- Separate permission scopes (공통 권리 원칙): photo_display, model_publish,
  -- instructions_distribution, paid_sale, physical_kit — each boolean.
  scope_json         jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_holder          text NOT NULL DEFAULT '',   -- original rights holder / licensor if not the creator
  territory          text NOT NULL DEFAULT 'GLOBAL' CHECK (territory ~ '^(GLOBAL|[A-Z]{2})(,[A-Z]{2})*$'),
  valid_until        date,
  evidence_asset_id  uuid REFERENCES assets(id) ON DELETE SET NULL,
  declaration        text NOT NULL DEFAULT '' CHECK (char_length(declaration) <= 4000),
  review_state       text NOT NULL DEFAULT 'draft'
                     CHECK (review_state IN ('draft', 'submitted', 'needs_info', 'approved', 'rejected', 'revoked')),
  review_note        text,
  reviewer_id        uuid REFERENCES users(id),
  reviewed_at        timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(scope_json) = 'object')
);
CREATE INDEX rights_records_creation_idx ON rights_records (creation_id);
CREATE INDEX rights_records_queue_idx ON rights_records (review_state, updated_at);
CREATE TRIGGER rights_records_touch BEFORE UPDATE ON rights_records FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------- moderation
CREATE SEQUENCE moderation_case_number_seq;

CREATE TABLE moderation_cases (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_number              text NOT NULL UNIQUE DEFAULT ('R-' || lpad(nextval('moderation_case_number_seq')::text, 6, '0')),
  object_type              text NOT NULL CHECK (object_type IN ('creation', 'release', 'asset', 'profile', 'other')),
  object_id                uuid,
  object_url               text CHECK (char_length(object_url) <= 500),
  reason                   text NOT NULL CHECK (reason IN ('copyright', 'trademark', 'privacy', 'inappropriate', 'spam', 'safety', 'other')),
  details                  text NOT NULL CHECK (char_length(details) BETWEEN 10 AND 5000),
  priority                 text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high')),
  -- Infringement flow (PRD §9): 접수 → 검토 → 임시 조치 → 당사자 소명 → 판단 기록 → 복원/삭제.
  status                   text NOT NULL DEFAULT 'open'
                           CHECK (status IN ('open', 'in_review', 'temporary_action', 'awaiting_response',
                                             'resolved_restored', 'resolved_removed', 'dismissed')),
  escalated_to             text CHECK (escalated_to IN ('ops_lead', 'legal', 'product')),
  reporter_id              uuid REFERENCES users(id),
  reporter_email           text,
  reporter_name            text,
  tracking_code_hash       text NOT NULL UNIQUE,
  reviewer_id              uuid REFERENCES users(id),
  decision_note            text,
  respondent_statement     text CHECK (char_length(respondent_statement) <= 5000),
  respondent_submitted_at  timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),
  resolved_at              timestamptz,
  CHECK (object_id IS NOT NULL OR object_url IS NOT NULL),
  CHECK (reporter_id IS NOT NULL OR reporter_email IS NOT NULL)
);
CREATE INDEX moderation_cases_queue_idx ON moderation_cases (status, priority, created_at);
CREATE INDEX moderation_cases_object_idx ON moderation_cases (object_type, object_id);
CREATE INDEX moderation_cases_reporter_idx ON moderation_cases (reporter_id);
CREATE TRIGGER moderation_cases_touch BEFORE UPDATE ON moderation_cases FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------- audit (append-only)
CREATE TABLE audit_events (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id     uuid REFERENCES users(id),
  action       text NOT NULL,
  object_type  text NOT NULL,
  object_id    uuid,
  metadata     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_object_idx ON audit_events (object_type, object_id, created_at DESC);
CREATE INDEX audit_events_actor_idx ON audit_events (actor_id, created_at DESC);
CREATE INDEX audit_events_action_idx ON audit_events (action, created_at DESC);

CREATE OR REPLACE FUNCTION audit_events_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER audit_events_no_update BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION audit_events_append_only();
