-- LEFA S2 — Buildable MOC (PRD S2 §6, §7): part catalog, release-bound model / instructions / BOM,
-- independent readiness checks, release diffs, and an atomic, rule-checked publish.

-- ---------------------------------------------------------------- catalog (LDraw-based IDs)
-- Part/color identifiers follow the LDraw library (CC BY 4.0) because models arrive as .ldr/.mpd.
-- External ID mapping (BrickLink, LEGO element, Rebrickable) is an open decision → S3.
CREATE TABLE parts (
  id          text PRIMARY KEY CHECK (id = lower(id) AND char_length(id) BETWEEN 1 AND 64),  -- e.g. '3001'
  name        text NOT NULL,
  category    text NOT NULL DEFAULT '',
  source      text NOT NULL DEFAULT 'ldraw'
);
CREATE INDEX parts_name_trgm_idx ON parts USING gin (name gin_trgm_ops);

CREATE TABLE colors (
  id          int PRIMARY KEY,               -- LDraw colour code
  name        text NOT NULL,
  rgb         text NOT NULL CHECK (rgb ~ '^#[0-9A-F]{6}$'),
  edge        text NOT NULL DEFAULT '#000000',
  is_trans    boolean NOT NULL DEFAULT false,
  material    text NOT NULL DEFAULT 'solid'
);

-- ---------------------------------------------------------------- assets: S2 types/purposes
ALTER TABLE assets DROP CONSTRAINT assets_type_check;
ALTER TABLE assets ADD CONSTRAINT assets_type_check CHECK (type IN ('image', 'document', 'model'));
ALTER TABLE assets DROP CONSTRAINT assets_purpose_check;
ALTER TABLE assets ADD CONSTRAINT assets_purpose_check
  CHECK (purpose IN ('avatar', 'cover', 'gallery', 'build_log', 'editorial', 'rights_evidence', 'attachment',
                     'instructions', 'model', 'build_evidence'));
ALTER TABLE assets ADD COLUMN page_count int;

-- ---------------------------------------------------------------- release content
CREATE TABLE model_assets (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  release_id             uuid NOT NULL REFERENCES creation_releases(id) ON DELETE CASCADE,
  asset_id               uuid NOT NULL REFERENCES assets(id),
  format                 text NOT NULL CHECK (format IN ('ldr', 'mpd', 'io')),
  parse_state            text NOT NULL DEFAULT 'pending' CHECK (parse_state IN ('pending', 'parsed', 'failed', 'unsupported')),
  parse_error            text,
  normalization_version  int NOT NULL DEFAULT 1,
  stats                  jsonb NOT NULL DEFAULT '{}'::jsonb,   -- part totals, steps, size estimate
  extracted_bom          jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{partId,colorId,quantity}] from the model
  packed_key             text,                                 -- packed MPD (model + library parts) for the viewer
  created_at             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (release_id)                                          -- one source model per release
);

CREATE TABLE instruction_assets (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  release_id    uuid NOT NULL REFERENCES creation_releases(id) ON DELETE CASCADE,
  asset_id      uuid NOT NULL REFERENCES assets(id),
  format        text NOT NULL CHECK (format IN ('pdf', 'image')),
  page_count    int NOT NULL CHECK (page_count > 0),
  sort_order    int NOT NULL DEFAULT 0,
  rights_scope  text NOT NULL DEFAULT 'instructions_distribution',  -- which rights scope governs distribution
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (release_id, asset_id)
);
CREATE INDEX instruction_assets_release_idx ON instruction_assets (release_id, sort_order);

CREATE TABLE part_requirements (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  release_id   uuid NOT NULL REFERENCES creation_releases(id) ON DELETE CASCADE,
  part_id      text NOT NULL CHECK (part_id = lower(part_id) AND char_length(part_id) BETWEEN 1 AND 64),  -- unknown IDs allowed, flagged
  color_id     int NOT NULL,
  quantity     int NOT NULL CHECK (quantity > 0 AND quantity <= 100000),
  optional     boolean NOT NULL DEFAULT false,
  notes        text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 300),
  source       text NOT NULL DEFAULT 'manual' CHECK (source IN ('model', 'csv', 'manual')),
  UNIQUE (release_id, part_id, color_id, optional)
);
CREATE INDEX part_requirements_release_idx ON part_requirements (release_id);

CREATE TABLE readiness_checks (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  release_id         uuid NOT NULL REFERENCES creation_releases(id) ON DELETE CASCADE,
  kind               text NOT NULL CHECK (kind IN ('file_integrity', 'bom_accuracy', 'instructions_consistency',
                                                   'physical_build', 'rights_scope', 'purchase_availability')),
  state              text NOT NULL,
  notes              text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  details            jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence_asset_id  uuid REFERENCES assets(id),
  source             text NOT NULL DEFAULT 'system' CHECK (source IN ('system', 'creator', 'staff')),
  checked_at         timestamptz NOT NULL DEFAULT now(),
  reviewer_id        uuid REFERENCES users(id),
  UNIQUE (release_id, kind),
  -- Each check has its own vocabulary (PRD S2 §6). No single "certified" badge exists.
  CHECK (CASE kind
    WHEN 'file_integrity'           THEN state IN ('pass', 'fail', 'unknown')
    WHEN 'bom_accuracy'             THEN state IN ('pass', 'fail', 'unknown')
    WHEN 'instructions_consistency' THEN state IN ('pass', 'fail', 'unknown')
    WHEN 'physical_build'           THEN state IN ('evidenced', 'unverified')
    WHEN 'rights_scope'             THEN state IN ('approved', 'review', 'blocked')
    WHEN 'purchase_availability'    THEN state IN ('checked', 'stale', 'unknown')
  END)
);

CREATE TABLE release_diffs (
  old_release_id  uuid NOT NULL REFERENCES creation_releases(id) ON DELETE CASCADE,
  new_release_id  uuid NOT NULL REFERENCES creation_releases(id) ON DELETE CASCADE,
  diff_summary    jsonb NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (old_release_id, new_release_id)
);

-- ---------------------------------------------------------------- immutability (BLD-03)
-- Model / instructions / BOM are frozen with the release: only a draft release may change them.
CREATE OR REPLACE FUNCTION release_content_locked() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  rid uuid := coalesce(NEW.release_id, OLD.release_id);
  st text;
BEGIN
  -- During ON DELETE CASCADE the parent row is already gone (st IS NULL) → allowed.
  SELECT status INTO st FROM creation_releases WHERE id = rid;
  IF st IS NOT NULL AND st <> 'draft' THEN
    -- No exemption for staff or the owner connection: published content changes only via a new version.
    RAISE EXCEPTION 'release % is immutable once submitted; create a new version', rid
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
CREATE TRIGGER model_assets_locked BEFORE INSERT OR UPDATE OR DELETE ON model_assets
  FOR EACH ROW EXECUTE FUNCTION release_content_locked();
CREATE TRIGGER instruction_assets_locked BEFORE INSERT OR UPDATE OR DELETE ON instruction_assets
  FOR EACH ROW EXECUTE FUNCTION release_content_locked();
CREATE TRIGGER part_requirements_locked BEFORE INSERT OR UPDATE OR DELETE ON part_requirements
  FOR EACH ROW EXECUTE FUNCTION release_content_locked();

-- ---------------------------------------------------------------- rights helper
CREATE OR REPLACE FUNCTION creation_has_scope(cid uuid, scope text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM rights_records r
     WHERE r.creation_id = cid AND r.review_state = 'approved'
       AND coalesce((r.scope_json ->> scope)::boolean, false)
       AND (r.valid_until IS NULL OR r.valid_until >= current_date))
$$;

-- ---------------------------------------------------------------- atomic publish (S2 §7)
-- Requirements are checked in the same transaction that flips the status; if anything is missing
-- the UPDATE fails and the release keeps its previous state.
CREATE OR REPLACE FUNCTION creation_releases_requirements() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  missing text[] := '{}';
  cid uuid := NEW.creation_id;
BEGIN
  IF NEW.status = OLD.status OR NEW.status NOT IN ('in_review', 'published') THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM instruction_assets i JOIN assets a ON a.id = i.asset_id
                  WHERE i.release_id = NEW.id AND a.status = 'ready') THEN
    missing := array_append(missing, 'instructions');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM part_requirements WHERE release_id = NEW.id) THEN
    missing := array_append(missing, 'bom');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM readiness_checks WHERE release_id = NEW.id AND kind = 'file_integrity' AND state = 'pass') THEN
    missing := array_append(missing, 'file_integrity');
  END IF;
  IF NEW.status = 'published' AND NOT creation_has_scope(cid, 'instructions_distribution') THEN
    missing := array_append(missing, 'rights:instructions_distribution');
  END IF;
  IF NEW.status = 'published' AND NOT EXISTS (
       SELECT 1 FROM creations c WHERE c.id = cid AND c.lifecycle_status = 'active') THEN
    missing := array_append(missing, 'creation_not_active');
  END IF;
  IF array_length(missing, 1) > 0 THEN
    RAISE EXCEPTION 'release requirements missing: %', array_to_string(missing, ', ')
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER creation_releases_requirements BEFORE UPDATE OF status ON creation_releases
  FOR EACH ROW EXECUTE FUNCTION creation_releases_requirements();

-- ---------------------------------------------------------------- moderation target type
-- (release already supported; nothing new)

-- ---------------------------------------------------------------- RLS
GRANT SELECT ON parts, colors TO lefa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON model_assets, instruction_assets, part_requirements, readiness_checks TO lefa_app;
GRANT SELECT, INSERT ON release_diffs TO lefa_app;

ALTER TABLE parts              ENABLE ROW LEVEL SECURITY;
ALTER TABLE colors             ENABLE ROW LEVEL SECURITY;
ALTER TABLE model_assets       ENABLE ROW LEVEL SECURITY;
ALTER TABLE instruction_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE part_requirements  ENABLE ROW LEVEL SECURITY;
ALTER TABLE readiness_checks   ENABLE ROW LEVEL SECURITY;
ALTER TABLE release_diffs      ENABLE ROW LEVEL SECURITY;

CREATE POLICY parts_select ON parts FOR SELECT TO lefa_app USING (true);
CREATE POLICY colors_select ON colors FOR SELECT TO lefa_app USING (true);

-- Release children are visible exactly when the release is (creation_releases RLS applies inside).
CREATE OR REPLACE FUNCTION release_writable(rid uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = rid AND r.status = 'draft' AND creation_writable(r.creation_id))
$$;

CREATE POLICY model_assets_select ON model_assets FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = release_id));
CREATE POLICY model_assets_write ON model_assets FOR ALL TO lefa_app
  USING (release_writable(release_id))
  WITH CHECK (release_writable(release_id) AND EXISTS (
    SELECT 1 FROM assets a JOIN creation_releases r ON r.id = release_id JOIN creations c ON c.id = r.creation_id
     WHERE a.id = asset_id AND a.owner_id = c.owner_id AND a.purpose = 'model' AND a.status = 'ready'));

CREATE POLICY instruction_assets_select ON instruction_assets FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = release_id));
CREATE POLICY instruction_assets_write ON instruction_assets FOR ALL TO lefa_app
  USING (release_writable(release_id))
  WITH CHECK (release_writable(release_id) AND EXISTS (
    SELECT 1 FROM assets a JOIN creation_releases r ON r.id = release_id JOIN creations c ON c.id = r.creation_id
     WHERE a.id = asset_id AND a.owner_id = c.owner_id AND a.purpose = 'instructions' AND a.status = 'ready'));

CREATE POLICY part_requirements_select ON part_requirements FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = release_id));
CREATE POLICY part_requirements_write ON part_requirements FOR ALL TO lefa_app
  USING (release_writable(release_id)) WITH CHECK (release_writable(release_id));

-- Readiness is written by the system (service path) and by staff; creators only read it.
CREATE POLICY readiness_select ON readiness_checks FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = release_id));
CREATE POLICY readiness_staff_write ON readiness_checks FOR ALL TO lefa_app
  USING (app_is_staff()) WITH CHECK (app_is_staff());

CREATE POLICY release_diffs_select ON release_diffs FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = new_release_id));
CREATE POLICY release_diffs_insert ON release_diffs FOR INSERT TO lefa_app WITH CHECK (app_is_staff());
