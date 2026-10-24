-- LEFA S7 — Ecosystem Expansion (PRD S7 §3–§7): explicit Litor connections, publish jobs that only ever
-- create private drafts, model snapshots + validated step graphs frozen with the release, revision deltas
-- kept private until the creator chooses, and anonymous build aggregates for creators.

-- ---------------------------------------------------------------- data files (step graph, BOM, deltas)
ALTER TABLE assets DROP CONSTRAINT assets_type_check;
ALTER TABLE assets ADD CONSTRAINT assets_type_check CHECK (type IN ('image', 'document', 'model', 'data'));
ALTER TABLE assets DROP CONSTRAINT assets_purpose_check;
ALTER TABLE assets ADD CONSTRAINT assets_purpose_check
  CHECK (purpose IN ('avatar', 'cover', 'gallery', 'build_log', 'editorial', 'rights_evidence', 'attachment',
                     'instructions', 'model', 'build_evidence', 'build_review', 'build_issue', 'kit_qc', 'kit_support',
                     'step_graph', 'litor_bom', 'revision_delta'));

-- ---------------------------------------------------------------- connections (ECO-01)
-- A Litor connection is a revocable, scoped bearer token. Only its hash is stored.
CREATE TABLE integration_connections (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      text NOT NULL CHECK (provider = 'litor'),
  grants        text[] NOT NULL CHECK (grants <@ ARRAY['publish_drafts']::text[] AND cardinality(grants) > 0),
  device_label  text NOT NULL DEFAULT '' CHECK (char_length(device_label) <= 60),
  token_hash    text NOT NULL UNIQUE,
  token_hint    text NOT NULL,                       -- last four characters, to tell tokens apart
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  last_used_at  timestamptz,
  revoked_at    timestamptz
);
CREATE INDEX integration_connections_user_idx ON integration_connections (user_id, created_at DESC);

-- ---------------------------------------------------------------- publish jobs (ECO-02, ECO-03)
CREATE TABLE litor_publish_jobs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  connection_id    uuid NOT NULL REFERENCES integration_connections(id),
  project_ref      text NOT NULL CHECK (char_length(project_ref) BETWEEN 1 AND 200),   -- opaque, user-scoped
  schema_version   text NOT NULL,
  manifest         jsonb NOT NULL,
  status           text NOT NULL CHECK (status IN ('draft_created', 'failed', 'discarded')),
  error_code       text,
  error_detail     jsonb,
  creation_id      uuid REFERENCES creations(id) ON DELETE SET NULL,
  release_id       uuid REFERENCES creation_releases(id) ON DELETE SET NULL,
  warnings         jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'failed' OR error_code IS NOT NULL)
);
CREATE INDEX litor_publish_jobs_user_idx ON litor_publish_jobs (user_id, created_at DESC);
CREATE TRIGGER litor_publish_jobs_touch BEFORE UPDATE ON litor_publish_jobs FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------- release content: model snapshot + step graph
-- Both belong to one release and are frozen with it, so a step graph can never be shown against
-- a different model than the one it was validated with.
CREATE TABLE model_snapshots (
  release_id                 uuid PRIMARY KEY REFERENCES creation_releases(id) ON DELETE CASCADE,
  model_hash                 text NOT NULL CHECK (model_hash ~ '^[0-9a-f]{64}$'),
  normalized_format_version  int NOT NULL DEFAULT 1,
  step_refs                  int[] NOT NULL,            -- top-level references per LDraw STEP (main model)
  step_parts                 jsonb NOT NULL,            -- [[{partId, colorId, quantity}], …] per step, submodels expanded
  created_at                 timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER model_snapshots_locked BEFORE INSERT OR UPDATE OR DELETE ON model_snapshots
  FOR EACH ROW EXECUTE FUNCTION release_content_locked();

CREATE TABLE step_graph_assets (
  release_id        uuid PRIMARY KEY REFERENCES creation_releases(id) ON DELETE CASCADE,
  asset_id          uuid NOT NULL REFERENCES assets(id),
  schema_version    text NOT NULL,
  model_hash        text NOT NULL,
  validation_state  text NOT NULL CHECK (validation_state IN ('valid', 'invalid')),
  errors            jsonb NOT NULL DEFAULT '[]'::jsonb,
  warnings          jsonb NOT NULL DEFAULT '[]'::jsonb,   -- structural heuristics, each with its stated limit (ECO-06)
  normalized        jsonb,                                -- {steps:[{index, name, note, refs, parts:[…]}]} when valid
  step_count        int NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (validation_state <> 'valid' OR normalized IS NOT NULL)
);
CREATE TRIGGER step_graph_assets_locked BEFORE INSERT OR UPDATE OR DELETE ON step_graph_assets
  FOR EACH ROW EXECUTE FUNCTION release_content_locked();

-- ---------------------------------------------------------------- revision deltas (private build history)
CREATE TABLE revision_deltas (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creation_id            uuid NOT NULL REFERENCES creations(id) ON DELETE CASCADE,
  job_id                 uuid REFERENCES litor_publish_jobs(id) ON DELETE SET NULL,
  asset_id               uuid NOT NULL REFERENCES assets(id),
  revisions              int NOT NULL CHECK (revisions >= 0),
  base_hash              text,
  delta_hash             text NOT NULL,
  summary                jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {added, removed, moved, painted, restepped, notes:[…]}
  published_build_log_id uuid REFERENCES build_log_entries(id) ON DELETE SET NULL,   -- set only when the creator chooses
  created_at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX revision_deltas_creation_idx ON revision_deltas (creation_id, created_at DESC);

-- ---------------------------------------------------------------- RLS
GRANT SELECT, INSERT ON integration_connections TO lefa_app;
GRANT UPDATE (revoked_at, last_used_at) ON integration_connections TO lefa_app;
GRANT SELECT, INSERT, UPDATE ON litor_publish_jobs, revision_deltas TO lefa_app;
GRANT SELECT, INSERT, DELETE ON model_snapshots, step_graph_assets TO lefa_app;

ALTER TABLE integration_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE litor_publish_jobs      ENABLE ROW LEVEL SECURITY;
ALTER TABLE model_snapshots         ENABLE ROW LEVEL SECURITY;
ALTER TABLE step_graph_assets       ENABLE ROW LEVEL SECURITY;
ALTER TABLE revision_deltas         ENABLE ROW LEVEL SECURITY;

CREATE POLICY integration_connections_owner ON integration_connections FOR ALL TO lefa_app
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
CREATE POLICY litor_publish_jobs_owner ON litor_publish_jobs FOR ALL TO lefa_app
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());

CREATE POLICY model_snapshots_select ON model_snapshots FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = release_id));
CREATE POLICY model_snapshots_write ON model_snapshots FOR ALL TO lefa_app
  USING (release_writable(release_id)) WITH CHECK (release_writable(release_id));
CREATE POLICY step_graph_assets_select ON step_graph_assets FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = release_id));
CREATE POLICY step_graph_assets_write ON step_graph_assets FOR ALL TO lefa_app
  USING (release_writable(release_id))
  WITH CHECK (release_writable(release_id) AND EXISTS (
    SELECT 1 FROM assets a JOIN creation_releases r ON r.id = release_id JOIN creations c ON c.id = r.creation_id
     WHERE a.id = asset_id AND a.owner_id = c.owner_id AND a.purpose = 'step_graph' AND a.status = 'ready'));

-- Private build history: owner only (staff included — nothing here needs review until it is published).
CREATE POLICY revision_deltas_owner ON revision_deltas FOR ALL TO lefa_app
  USING (EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()));
