-- LEFA S3 — Smart Parts & Easy Buy (PRD S3 §5–§7): external part IDs, private collections,
-- creator-defined alternatives, permitted seller snapshots, and release-pinned procurement plans.
-- `parts.id` (LDraw-based, S2) is the canonical part id; colors stay LDraw colour codes.

-- ---------------------------------------------------------------- identifiers (PRT-02)
-- Mappings are only as good as their source: each row says where it came from and how sure it is.
-- A part without a mapping is shown as 미확인, never guessed.
CREATE TABLE part_identifiers (
  part_id        text NOT NULL REFERENCES parts(id) ON DELETE CASCADE,
  namespace      text NOT NULL CHECK (namespace IN ('bricklink', 'lego_element', 'rebrickable', 'brickowl')),
  external_code  text NOT NULL CHECK (char_length(external_code) BETWEEN 1 AND 64),
  confidence     text NOT NULL DEFAULT 'unverified' CHECK (confidence IN ('exact', 'probable', 'unverified')),
  source         text NOT NULL CHECK (char_length(source) BETWEEN 1 AND 200),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (part_id, namespace, external_code)
);
CREATE INDEX part_identifiers_code_idx ON part_identifiers (namespace, lower(external_code));
CREATE INDEX part_identifiers_any_code_idx ON part_identifiers (lower(external_code));

-- ---------------------------------------------------------------- collections (PRT-06)
-- Private by default (§8 개인정보); sharing is not part of S3.
CREATE TABLE user_collections (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  visibility  text NOT NULL DEFAULT 'private' CHECK (visibility = 'private'),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);
CREATE TRIGGER user_collections_touch BEFORE UPDATE ON user_collections FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- condition / allocation are kept apart so the user decides what counts as "available" (§5 주의).
CREATE TABLE collection_lines (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id  uuid NOT NULL REFERENCES user_collections(id) ON DELETE CASCADE,
  part_id        text NOT NULL CHECK (part_id = lower(part_id) AND char_length(part_id) BETWEEN 1 AND 64),  -- unknown ids allowed, flagged
  color_id       int NOT NULL,
  quantity       int NOT NULL CHECK (quantity > 0 AND quantity <= 1000000),
  condition      text NOT NULL DEFAULT 'used' CHECK (condition IN ('new', 'used', 'damaged')),
  allocation     text NOT NULL DEFAULT 'free' CHECK (allocation IN ('free', 'in_set', 'lent')),
  notes          text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 300),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (collection_id, part_id, color_id, condition, allocation)
);
CREATE INDEX collection_lines_part_idx ON collection_lines (collection_id, part_id, color_id);
CREATE TRIGGER collection_lines_touch BEFORE UPDATE ON collection_lines FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------- alternatives (PRT-09)
-- Release content (frozen with the release). Application order: EXACT → same mold → colour variant →
-- different part. Structural / different-part candidates are never applied without creator approval.
CREATE TABLE part_alternatives (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  release_id        uuid NOT NULL REFERENCES creation_releases(id) ON DELETE CASCADE,
  from_part_id      text NOT NULL CHECK (from_part_id = lower(from_part_id) AND char_length(from_part_id) BETWEEN 1 AND 64),
  from_color_id     int NOT NULL,
  to_part_id        text NOT NULL CHECK (to_part_id = lower(to_part_id) AND char_length(to_part_id) BETWEEN 1 AND 64),
  to_color_id       int NOT NULL,
  kind              text NOT NULL CHECK (kind IN ('same_mold', 'color_variant', 'different_part')),
  structural        boolean NOT NULL DEFAULT false,
  creator_approved  boolean NOT NULL DEFAULT false,
  notes             text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 300),
  UNIQUE (release_id, from_part_id, from_color_id, to_part_id, to_color_id),
  CHECK (NOT (from_part_id = to_part_id AND from_color_id = to_color_id))
);
CREATE INDEX part_alternatives_release_idx ON part_alternatives (release_id);
CREATE TRIGGER part_alternatives_locked BEFORE INSERT OR UPDATE OR DELETE ON part_alternatives
  FOR EACH ROW EXECUTE FUNCTION release_content_locked();

-- ---------------------------------------------------------------- sellers & offer snapshots (PRT-07, §6)
-- Only data LEFA is permitted to use (contract / API terms in data_source). No scraping.
CREATE TABLE part_sellers (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  country          text NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
  website          text CHECK (website ~ '^https://'),
  ships_to         text[] NOT NULL DEFAULT '{}',
  currency         text NOT NULL DEFAULT 'KRW' CHECK (currency ~ '^[A-Z]{3}$'),
  min_order_minor  bigint CHECK (min_order_minor >= 0),
  shipping_state   text NOT NULL DEFAULT 'unknown' CHECK (shipping_state IN ('confirmed', 'estimated', 'unknown')),
  shipping_minor   bigint CHECK (shipping_minor >= 0),
  data_source      text NOT NULL CHECK (char_length(data_source) BETWEEN 1 AND 300),  -- permission / contract reference
  is_demo          boolean NOT NULL DEFAULT false,   -- test data; always labelled as such in the UI
  active           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  -- 미확인 배송비 is never stored as 0.
  CHECK ((shipping_state = 'unknown') = (shipping_minor IS NULL))
);

CREATE TABLE part_offers (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id         uuid NOT NULL REFERENCES part_sellers(id) ON DELETE CASCADE,
  part_id           text NOT NULL CHECK (part_id = lower(part_id) AND char_length(part_id) BETWEEN 1 AND 64),
  color_id          int NOT NULL,
  condition         text NOT NULL DEFAULT 'new' CHECK (condition IN ('new', 'used')),
  unit_price_minor  bigint NOT NULL CHECK (unit_price_minor >= 0),
  price_state       text NOT NULL DEFAULT 'estimated' CHECK (price_state IN ('confirmed', 'estimated')),
  stock_qty         int NOT NULL CHECK (stock_qty >= 0),
  captured_at       timestamptz NOT NULL,
  expires_at        timestamptz NOT NULL,
  CHECK (expires_at > captured_at),
  UNIQUE (seller_id, part_id, color_id, condition)
);
CREATE INDEX part_offers_part_idx ON part_offers (part_id, color_id);

-- ---------------------------------------------------------------- procurement plans (PRT-04)
-- Pinned to one release forever; lines are a snapshot of the computation at snapshot_at.
CREATE TABLE procurement_plans (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  release_id   uuid NOT NULL REFERENCES creation_releases(id) ON DELETE CASCADE,
  title        text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  region       text NOT NULL DEFAULT 'KR' CHECK (region ~ '^[A-Z]{2}$'),   -- country/region only, never an address
  currency     text NOT NULL DEFAULT 'KRW' CHECK (currency ~ '^[A-Z]{3}$'),
  strategy     text NOT NULL DEFAULT 'total_cost' CHECK (strategy IN ('total_cost', 'fewest_sellers')),
  preferences  jsonb NOT NULL DEFAULT '{}'::jsonb,
  summary      jsonb NOT NULL DEFAULT '{}'::jsonb,
  snapshot_at  timestamptz NOT NULL DEFAULT now(),
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX procurement_plans_user_idx ON procurement_plans (user_id, updated_at DESC);
CREATE TRIGGER procurement_plans_touch BEFORE UPDATE ON procurement_plans FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE OR REPLACE FUNCTION procurement_plans_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.release_id <> OLD.release_id OR NEW.user_id <> OLD.user_id THEN
    RAISE EXCEPTION 'a plan stays pinned to its release' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER procurement_plans_guard BEFORE UPDATE ON procurement_plans FOR EACH ROW EXECUTE FUNCTION procurement_plans_guard();

CREATE TABLE procurement_plan_lines (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id       uuid NOT NULL REFERENCES procurement_plans(id) ON DELETE CASCADE,
  part_id       text NOT NULL,
  color_id      int NOT NULL,
  optional      boolean NOT NULL DEFAULT false,
  known         boolean NOT NULL,                      -- part and colour found in the catalog
  required_qty  int NOT NULL CHECK (required_qty > 0),
  owned_qty     int NOT NULL DEFAULT 0 CHECK (owned_qty >= 0),      -- exact match from collections
  alt_qty       int NOT NULL DEFAULT 0 CHECK (alt_qty >= 0),        -- covered by approved alternatives
  qty_needed    int NOT NULL CHECK (qty_needed >= 0),               -- to buy
  qty_covered   int NOT NULL DEFAULT 0 CHECK (qty_covered >= 0),    -- planned supply from seller offers
  quote_state   text NOT NULL DEFAULT 'unknown' CHECK (quote_state IN ('confirmed', 'estimated', 'unknown')),
  allocations   jsonb NOT NULL DEFAULT '[]'::jsonb,                 -- [{sellerId, qty, unitPriceMinor, priceState, stale}]
  alternatives  jsonb NOT NULL DEFAULT '[]'::jsonb,                 -- [{partId, colorId, qty, kind}]
  sort_order    int NOT NULL DEFAULT 0,
  CHECK (qty_needed = greatest(required_qty - owned_qty - alt_qty, 0)),
  CHECK (qty_covered <= qty_needed),
  UNIQUE (plan_id, part_id, color_id, optional)
);

-- Manual tracking of orders placed elsewhere. LEFA never claims an external order or payment happened.
CREATE TABLE external_purchase_checklist (
  line_id        uuid PRIMARY KEY REFERENCES procurement_plan_lines(id) ON DELETE CASCADE,
  plan_id        uuid NOT NULL REFERENCES procurement_plans(id) ON DELETE CASCADE,
  manual_status  text NOT NULL DEFAULT 'todo' CHECK (manual_status IN ('todo', 'ordered', 'received', 'skipped')),
  note           text NOT NULL DEFAULT '' CHECK (char_length(note) <= 300),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX external_purchase_checklist_plan_idx ON external_purchase_checklist (plan_id);
CREATE TRIGGER external_purchase_checklist_touch BEFORE UPDATE ON external_purchase_checklist FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------- RLS
GRANT SELECT ON part_identifiers, part_sellers, part_offers TO lefa_app;
GRANT INSERT, UPDATE, DELETE ON part_identifiers, part_sellers, part_offers TO lefa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON user_collections, collection_lines, part_alternatives,
  procurement_plan_lines, external_purchase_checklist TO lefa_app;
GRANT SELECT, INSERT, DELETE ON procurement_plans TO lefa_app;
GRANT UPDATE (title, status, strategy, preferences, summary, snapshot_at) ON procurement_plans TO lefa_app;

ALTER TABLE part_identifiers            ENABLE ROW LEVEL SECURITY;
ALTER TABLE part_sellers                ENABLE ROW LEVEL SECURITY;
ALTER TABLE part_offers                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_collections            ENABLE ROW LEVEL SECURITY;
ALTER TABLE collection_lines            ENABLE ROW LEVEL SECURITY;
ALTER TABLE part_alternatives           ENABLE ROW LEVEL SECURITY;
ALTER TABLE procurement_plans           ENABLE ROW LEVEL SECURITY;
ALTER TABLE procurement_plan_lines      ENABLE ROW LEVEL SECURITY;
ALTER TABLE external_purchase_checklist ENABLE ROW LEVEL SECURITY;

-- Reference data: readable by everyone, maintained by staff.
CREATE POLICY part_identifiers_select ON part_identifiers FOR SELECT TO lefa_app USING (true);
CREATE POLICY part_identifiers_write ON part_identifiers FOR ALL TO lefa_app USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY part_sellers_select ON part_sellers FOR SELECT TO lefa_app USING (true);
CREATE POLICY part_sellers_write ON part_sellers FOR ALL TO lefa_app USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY part_offers_select ON part_offers FOR SELECT TO lefa_app USING (true);
CREATE POLICY part_offers_write ON part_offers FOR ALL TO lefa_app USING (app_is_staff()) WITH CHECK (app_is_staff());

-- Collections and plans are personal: owner only — staff included, since nothing here needs review.
CREATE POLICY user_collections_owner ON user_collections FOR ALL TO lefa_app
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
CREATE POLICY collection_lines_owner ON collection_lines FOR ALL TO lefa_app
  USING (EXISTS (SELECT 1 FROM user_collections c WHERE c.id = collection_id AND c.user_id = app_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM user_collections c WHERE c.id = collection_id AND c.user_id = app_user_id()));

CREATE POLICY part_alternatives_select ON part_alternatives FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = release_id));
CREATE POLICY part_alternatives_write ON part_alternatives FOR ALL TO lefa_app
  USING (release_writable(release_id)) WITH CHECK (release_writable(release_id));

-- A plan can only be started on a published release the user can see.
CREATE POLICY procurement_plans_select ON procurement_plans FOR SELECT TO lefa_app USING (user_id = app_user_id());
CREATE POLICY procurement_plans_insert ON procurement_plans FOR INSERT TO lefa_app
  WITH CHECK (user_id = app_user_id()
              AND EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = release_id AND r.status = 'published'));
CREATE POLICY procurement_plans_update ON procurement_plans FOR UPDATE TO lefa_app
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
CREATE POLICY procurement_plans_delete ON procurement_plans FOR DELETE TO lefa_app USING (user_id = app_user_id());

CREATE POLICY procurement_plan_lines_owner ON procurement_plan_lines FOR ALL TO lefa_app
  USING (EXISTS (SELECT 1 FROM procurement_plans p WHERE p.id = plan_id AND p.user_id = app_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM procurement_plans p WHERE p.id = plan_id AND p.user_id = app_user_id()));
CREATE POLICY external_purchase_checklist_owner ON external_purchase_checklist FOR ALL TO lefa_app
  USING (EXISTS (SELECT 1 FROM procurement_plans p WHERE p.id = plan_id AND p.user_id = app_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM procurement_plans p WHERE p.id = plan_id AND p.user_id = app_user_id()));
