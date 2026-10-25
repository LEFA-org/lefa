-- LEFA S6 — Partner Kits (PRD S6 §4–§8): partner-fulfilled physical kits built from a creation release.
-- A kit SKU points at a *locked* production BOM snapshot (with bag numbers), carries its safety/display
-- review, sells only QC-passed lots, and reuses the S5 order/payment path. Physical shipping, returns and
-- missing-part cases are tracked separately from payment state. Nothing here moves real goods or money
-- until a partner contract exists; demo data is flagged.

-- ---------------------------------------------------------------- vocabulary
ALTER TABLE creator_license_grants DROP CONSTRAINT creator_license_grants_scopes_check;
ALTER TABLE creator_license_grants ADD CONSTRAINT creator_license_grants_scopes_check
  CHECK (scopes <@ ARRAY['paid_instruction_sales', 'promotion', 'physical_kit_sales']::text[] AND cardinality(scopes) > 0);

-- Physical kit rights: approved, unexpired 'physical_kit' scope for the region (evidence for third-party IP).
CREATE OR REPLACE FUNCTION creation_kit_rights_ok(cid uuid, terr text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM rights_records r
     WHERE r.creation_id = cid AND r.review_state = 'approved'
       AND coalesce((r.scope_json ->> 'physical_kit')::boolean, false)
       AND (r.valid_until IS NULL OR r.valid_until >= current_date)
       AND (r.territory = 'GLOBAL' OR terr = ANY (string_to_array(r.territory, ',')))
       AND (r.rights_type IN ('original', 'co_creation') OR r.evidence_asset_id IS NOT NULL))
$$;

ALTER TABLE entitlements DROP CONSTRAINT entitlements_source_check;
ALTER TABLE entitlements ADD CONSTRAINT entitlements_source_check CHECK (source IN ('purchase', 'update', 'grant', 'kit'));
ALTER TABLE entitlements DROP CONSTRAINT entitlements_check;
ALTER TABLE entitlements ADD CONSTRAINT entitlements_check CHECK (source NOT IN ('purchase', 'kit') OR order_line_id IS NOT NULL);

ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_type_check;
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_type_check
  CHECK (type IN ('sale', 'platform_fee', 'pg_fee', 'refund', 'platform_fee_reversal', 'pg_fee_reversal', 'chargeback',
                  'kit_royalty', 'kit_royalty_reversal'));

ALTER TABLE assets DROP CONSTRAINT assets_purpose_check;
ALTER TABLE assets ADD CONSTRAINT assets_purpose_check
  CHECK (purpose IN ('avatar', 'cover', 'gallery', 'build_log', 'editorial', 'rights_evidence', 'attachment',
                     'instructions', 'model', 'build_evidence', 'build_review', 'build_issue', 'kit_qc', 'kit_support'));

-- ---------------------------------------------------------------- partners (KIT-02)
-- Who packs, ships and answers customers is written down per partner; their webhook secret is service-only.
CREATE TABLE kit_partners (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name         text NOT NULL CHECK (char_length(btrim(legal_name)) BETWEEN 1 AND 100),
  display_name       text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 60),
  business_number    text CHECK (business_number ~ '^[0-9]{3}-[0-9]{2}-[0-9]{5}$'),
  contract_ref       text,                                     -- signed agreement id; required to sell
  seller_of_record   text NOT NULL CHECK (seller_of_record IN ('partner', 'lefa')),
  fulfillment_scope  text NOT NULL CHECK (fulfillment_scope IN ('partner_packs_and_ships', 'lefa_packs_partner_ships', 'lefa_packs_and_ships')),
  support_scope      text NOT NULL CHECK (support_scope IN ('partner', 'lefa', 'shared')),
  support_contact    text NOT NULL CHECK (char_length(btrim(support_contact)) BETWEEN 3 AND 200),   -- shown to buyers
  webhook_secret     text NOT NULL DEFAULT encode(gen_random_bytes(24), 'hex'),
  is_demo            boolean NOT NULL DEFAULT false,
  active             boolean NOT NULL DEFAULT true,
  created_at         timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- production BOM snapshots (KIT-01)
CREATE TABLE kit_bom_snapshots (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  release_id           uuid NOT NULL REFERENCES creation_releases(id),
  hash                 text,                                   -- sha256 over sorted lines, set on lock
  release_diff         jsonb NOT NULL DEFAULT '{}'::jsonb,     -- difference to the release BOM (substitutions etc.)
  notes                text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  created_by           uuid REFERENCES users(id),
  creator_approved_by  uuid REFERENCES users(id),
  creator_approved_at  timestamptz,
  approved_by          uuid REFERENCES users(id),             -- staff lock
  approved_at          timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE kit_bom_lines (
  snapshot_id  uuid NOT NULL REFERENCES kit_bom_snapshots(id) ON DELETE CASCADE,
  part_id      text NOT NULL CHECK (part_id = lower(part_id) AND char_length(part_id) BETWEEN 1 AND 64),
  color_id     int NOT NULL,
  qty          int NOT NULL CHECK (qty > 0),
  bag_no       int NOT NULL CHECK (bag_no BETWEEN 1 AND 99),
  PRIMARY KEY (snapshot_id, part_id, color_id, bag_no)
);

-- Which instruction pages each bag serves (KIT-07: "1번 봉투" in Build Mode).
CREATE TABLE kit_bags (
  snapshot_id  uuid NOT NULL REFERENCES kit_bom_snapshots(id) ON DELETE CASCADE,
  bag_no       int NOT NULL CHECK (bag_no BETWEEN 1 AND 99),
  label        text NOT NULL DEFAULT '' CHECK (char_length(label) <= 60),
  first_page   int NOT NULL CHECK (first_page >= 1),
  last_page    int NOT NULL,
  PRIMARY KEY (snapshot_id, bag_no),
  CHECK (last_page >= first_page)
);

-- Once staff lock a snapshot, its lines and bags never change (a new snapshot is needed).
CREATE OR REPLACE FUNCTION kit_snapshot_locked() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  sid uuid := coalesce(NEW.snapshot_id, OLD.snapshot_id);
BEGIN
  IF EXISTS (SELECT 1 FROM kit_bom_snapshots WHERE id = sid AND approved_at IS NOT NULL) THEN
    RAISE EXCEPTION 'kit snapshot % is locked; create a new snapshot', sid USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
CREATE TRIGGER kit_bom_lines_locked BEFORE INSERT OR UPDATE OR DELETE ON kit_bom_lines FOR EACH ROW EXECUTE FUNCTION kit_snapshot_locked();
CREATE TRIGGER kit_bags_locked BEFORE INSERT OR UPDATE OR DELETE ON kit_bags FOR EACH ROW EXECUTE FUNCTION kit_snapshot_locked();

CREATE OR REPLACE FUNCTION kit_bom_snapshots_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.approved_at IS NOT NULL AND (NEW.release_id <> OLD.release_id OR NEW.hash IS DISTINCT FROM OLD.hash
       OR NEW.release_diff <> OLD.release_diff OR NEW.approved_at IS DISTINCT FROM OLD.approved_at) THEN
    RAISE EXCEPTION 'kit snapshot is locked' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.approved_at IS NOT NULL AND OLD.approved_at IS NULL THEN
    -- A production BOM that differs from the published release needs the creator's sign-off first.
    IF NEW.release_diff ->> 'identical' = 'false' AND NEW.creator_approved_at IS NULL THEN
      RAISE EXCEPTION 'kit snapshot differs from the release BOM and needs creator approval' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM kit_bags WHERE snapshot_id = NEW.id) THEN
      RAISE EXCEPTION 'kit snapshot needs bag-to-page mapping' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER kit_bom_snapshots_guard BEFORE UPDATE ON kit_bom_snapshots FOR EACH ROW EXECUTE FUNCTION kit_bom_snapshots_guard();

-- ---------------------------------------------------------------- SKUs (KIT-01, KIT-03, KIT-04)
CREATE TABLE kit_skus (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku_code           text NOT NULL UNIQUE CHECK (sku_code ~ '^[A-Z0-9-]{4,40}$'),
  release_id         uuid NOT NULL REFERENCES creation_releases(id),
  creation_id        uuid NOT NULL REFERENCES creations(id),
  snapshot_id        uuid NOT NULL REFERENCES kit_bom_snapshots(id),
  partner_id         uuid NOT NULL REFERENCES kit_partners(id),
  title              text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  contents           text NOT NULL CHECK (contents IN ('full_kit', 'parts_pack')),     -- 부품+설명서 / 부품만
  parts_origin       text NOT NULL CHECK (parts_origin IN ('genuine_lego', 'compatible', 'mixed')),
  region             text NOT NULL DEFAULT 'KR' CHECK (region ~ '^[A-Z]{2}$'),
  price_minor        bigint NOT NULL CHECK (price_minor >= 1000),
  shipping_minor     bigint NOT NULL CHECK (shipping_minor >= 0),                    -- a kit is only sold with a known shipping price
  currency           text NOT NULL DEFAULT 'KRW' CHECK (currency = 'KRW'),
  age_label          text NOT NULL DEFAULT '' CHECK (char_length(age_label) <= 20),
  warnings           text[] NOT NULL DEFAULT '{}',
  return_policy      text NOT NULL DEFAULT '' CHECK (char_length(return_policy) <= 2000),
  -- Safety review (KIT-03): KC applicability is decided by an expert review, never assumed from an age label.
  safety_state       text NOT NULL DEFAULT 'unreviewed' CHECK (safety_state IN ('unreviewed', 'kc_certified', 'kc_not_applicable', 'blocked')),
  safety_ref         text,                                   -- certificate no. or review memo reference
  safety_reviewed_by uuid REFERENCES users(id),
  safety_reviewed_at timestamptz,
  royalty_bps        int NOT NULL DEFAULT 0 CHECK (royalty_bps BETWEEN 0 AND 5000),
  royalty_seller_id  uuid REFERENCES seller_accounts(id),    -- creator's seller account receiving royalties
  pilot_limit        int CHECK (pilot_limit > 0),
  status             text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pilot', 'active', 'paused', 'discontinued')),
  pause_reason       text,
  is_demo            boolean NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (safety_state NOT IN ('kc_certified', 'kc_not_applicable') OR (safety_ref IS NOT NULL AND safety_reviewed_by IS NOT NULL)),
  CHECK (royalty_bps = 0 OR royalty_seller_id IS NOT NULL)
);
CREATE TRIGGER kit_skus_touch BEFORE UPDATE ON kit_skus FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------- lots, QC, inventory (KIT-05)
CREATE TABLE kit_lots (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku_id         uuid NOT NULL REFERENCES kit_skus(id),
  lot_no         text NOT NULL CHECK (lot_no ~ '^[A-Z0-9-]{2,30}$'),
  packed_by      text NOT NULL CHECK (char_length(btrim(packed_by)) BETWEEN 1 AND 100),   -- partner staff / line
  packed_qty     int NOT NULL CHECK (packed_qty > 0),
  available_qty  int NOT NULL CHECK (available_qty >= 0),
  allocated_qty  int NOT NULL DEFAULT 0 CHECK (allocated_qty >= 0),
  qc_state       text NOT NULL DEFAULT 'pending' CHECK (qc_state IN ('pending', 'passed', 'failed')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sku_id, lot_no),
  CHECK (available_qty + allocated_qty <= packed_qty)
);

-- Every bag of every sampled kit is counted against the locked snapshot; any miscount fails the lot.
CREATE TABLE kit_qc_records (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lot_id             uuid NOT NULL REFERENCES kit_lots(id),
  reviewed_by        uuid NOT NULL REFERENCES users(id),
  sample_size        int NOT NULL CHECK (sample_size > 0),
  bag_checks         jsonb NOT NULL,          -- [{bagNo, expected, counted}]
  result             text NOT NULL CHECK (result IN ('pass', 'fail')),
  evidence_asset_id  uuid REFERENCES assets(id),
  notes              text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION kit_qc_apply() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE kit_lots SET qc_state = CASE NEW.result WHEN 'pass' THEN 'passed' ELSE 'failed' END WHERE id = NEW.lot_id;
  RETURN NULL;
END $$;
CREATE TRIGGER kit_qc_apply AFTER INSERT ON kit_qc_records FOR EACH ROW EXECUTE FUNCTION kit_qc_apply();

-- ---------------------------------------------------------------- sales gate (KIT-01..05)
CREATE OR REPLACE FUNCTION kit_sku_blockers(kid uuid) RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k kit_skus;
  out text[] := '{}';
BEGIN
  SELECT * INTO k FROM kit_skus WHERE id = kid;
  IF NOT EXISTS (SELECT 1 FROM kit_bom_snapshots s WHERE s.id = k.snapshot_id AND s.release_id = k.release_id AND s.approved_at IS NOT NULL) THEN
    out := array_append(out, 'bom_not_locked');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM kit_partners p WHERE p.id = k.partner_id AND p.active AND p.contract_ref IS NOT NULL) THEN
    out := array_append(out, 'partner_contract');
  END IF;
  IF k.safety_state NOT IN ('kc_certified', 'kc_not_applicable') THEN out := array_append(out, 'safety_review'); END IF;
  IF k.age_label = '' OR k.return_policy = '' THEN out := array_append(out, 'product_display'); END IF;
  IF NOT creation_kit_rights_ok(k.creation_id, k.region) THEN out := array_append(out, 'rights:physical_kit'); END IF;
  IF NOT creation_license_ok(k.creation_id, 'physical_kit_sales', k.region) THEN out := array_append(out, 'license:physical_kit_sales'); END IF;
  IF NOT EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = k.release_id AND r.status = 'published') THEN
    out := array_append(out, 'release_not_published');
  END IF;
  -- A real build of this release, reviewed by staff (KIT-05 "실제 조립 테스트").
  IF NOT EXISTS (SELECT 1 FROM readiness_checks c WHERE c.release_id = k.release_id AND c.kind = 'physical_build'
                  AND c.state = 'evidenced' AND (c.source = 'staff' OR c.reviewer_id IS NOT NULL)) THEN
    out := array_append(out, 'physical_build_test');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM kit_lots l WHERE l.sku_id = k.id AND l.qc_state = 'passed') THEN
    out := array_append(out, 'qc_passed_lot');
  END IF;
  IF k.royalty_bps > 0 AND NOT EXISTS (SELECT 1 FROM seller_accounts s WHERE s.id = k.royalty_seller_id AND s.verification_state = 'verified') THEN
    out := array_append(out, 'royalty_account');
  END IF;
  RETURN out;
END $$;

CREATE OR REPLACE FUNCTION kit_skus_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  t text;
  b text[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN RAISE EXCEPTION 'kit SKUs start as draft' USING ERRCODE = 'check_violation'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.release_id <> OLD.release_id OR NEW.snapshot_id <> OLD.snapshot_id OR NEW.creation_id <> OLD.creation_id OR NEW.sku_code <> OLD.sku_code THEN
    RAISE EXCEPTION 'a kit SKU keeps its release and production BOM; create a new SKU' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status <> 'draft' AND (NEW.price_minor <> OLD.price_minor OR NEW.contents <> OLD.contents OR NEW.parts_origin <> OLD.parts_origin
       OR NEW.partner_id <> OLD.partner_id OR NEW.royalty_bps <> OLD.royalty_bps) THEN
    RAISE EXCEPTION 'kit terms are locked once on sale' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.status <> OLD.status THEN
    t := OLD.status || '>' || NEW.status;
    IF t NOT IN ('draft>pilot', 'pilot>active', 'pilot>paused', 'active>paused', 'paused>pilot', 'paused>active',
                 'draft>discontinued', 'pilot>discontinued', 'active>discontinued', 'paused>discontinued') THEN
      RAISE EXCEPTION 'invalid_transition: kit % -> %', OLD.status, NEW.status;
    END IF;
    IF app_is_request() AND NOT app_is_staff() THEN
      RAISE EXCEPTION 'only operators can change kit status' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.status IN ('pilot', 'active') THEN
      b := kit_sku_blockers(NEW.id);
      IF array_length(b, 1) > 0 THEN
        RAISE EXCEPTION 'kit requirements missing: %', array_to_string(b, ', ') USING ERRCODE = 'check_violation';
      END IF;
      IF NEW.status = 'pilot' AND NEW.pilot_limit IS NULL THEN
        RAISE EXCEPTION 'a pilot needs an order limit' USING ERRCODE = 'check_violation';
      END IF;
      NEW.pause_reason := NULL;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER kit_skus_guard BEFORE INSERT OR UPDATE ON kit_skus FOR EACH ROW EXECUTE FUNCTION kit_skus_guard();

CREATE OR REPLACE FUNCTION pause_invalid_kits(cid uuid DEFAULT NULL) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k record;
  n int := 0;
  b text[];
BEGIN
  FOR k IN SELECT id FROM kit_skus WHERE status IN ('pilot', 'active') AND (cid IS NULL OR creation_id = cid) LOOP
    b := array(SELECT x FROM unnest(kit_sku_blockers(k.id)) x WHERE x <> 'qc_passed_lot');   -- running out of stock is not a pause
    IF array_length(b, 1) > 0 THEN
      UPDATE kit_skus SET status = 'paused', pause_reason = '자동 중지: ' || array_to_string(b, ', ') WHERE id = k.id;
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION kits_recheck() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'creations' THEN PERFORM pause_invalid_kits(NEW.id);
  ELSE PERFORM pause_invalid_kits(NEW.creation_id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER rights_records_kits AFTER UPDATE OF review_state, valid_until, scope_json ON rights_records FOR EACH ROW EXECUTE FUNCTION kits_recheck();
CREATE TRIGGER creations_kits AFTER UPDATE OF lifecycle_status ON creations FOR EACH ROW EXECUTE FUNCTION kits_recheck();
CREATE TRIGGER creation_releases_kits AFTER UPDATE OF status ON creation_releases FOR EACH ROW EXECUTE FUNCTION kits_recheck();
CREATE TRIGGER creator_license_grants_kits AFTER UPDATE OF ended_at, ends_at ON creator_license_grants FOR EACH ROW EXECUTE FUNCTION kits_recheck();

-- ---------------------------------------------------------------- orders: kit lines (KIT-06)
ALTER TABLE order_lines ALTER COLUMN listing_id DROP NOT NULL;
ALTER TABLE order_lines ALTER COLUMN seller_id DROP NOT NULL;
ALTER TABLE order_lines
  ADD COLUMN kit_sku_id uuid REFERENCES kit_skus(id),
  ADD COLUMN quantity int NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 5),
  ADD COLUMN shipping_minor bigint NOT NULL DEFAULT 0 CHECK (shipping_minor >= 0);
ALTER TABLE order_lines ADD CONSTRAINT order_lines_kind_check
  CHECK ((listing_id IS NOT NULL AND kit_sku_id IS NULL AND seller_id IS NOT NULL) OR (listing_id IS NULL AND kit_sku_id IS NOT NULL));

-- Shipping address lives only on the shipment (buyer + staff), and only for physical orders.
CREATE TABLE kit_shipments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL REFERENCES orders(id),
  order_line_id   uuid REFERENCES order_lines(id),
  support_case_id uuid,                                      -- replacement shipments
  partner_id      uuid NOT NULL REFERENCES kit_partners(id),
  lot_id          uuid REFERENCES kit_lots(id),
  kind            text NOT NULL DEFAULT 'order' CHECK (kind IN ('order', 'replacement')),
  state           text NOT NULL DEFAULT 'preparing' CHECK (state IN ('preparing', 'packed', 'shipped', 'delivered', 'returned', 'cancelled')),
  ship_to         jsonb NOT NULL,                             -- {name, phone, postcode, address1, address2}
  carrier         text,
  tracking_no     text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  delivered_at    timestamptz
);
CREATE INDEX kit_shipments_order_idx ON kit_shipments (order_id);
CREATE TRIGGER kit_shipments_touch BEFORE UPDATE ON kit_shipments FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE OR REPLACE FUNCTION kit_shipments_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  t text;
BEGIN
  IF NEW.state <> OLD.state THEN
    t := OLD.state || '>' || NEW.state;
    IF t NOT IN ('preparing>packed', 'preparing>cancelled', 'packed>shipped', 'packed>cancelled', 'shipped>delivered', 'shipped>returned', 'delivered>returned') THEN
      RAISE EXCEPTION 'invalid_transition: shipment % -> %', OLD.state, NEW.state;
    END IF;
    IF NEW.state = 'shipped' AND (NEW.carrier IS NULL OR NEW.tracking_no IS NULL) THEN
      RAISE EXCEPTION 'shipped needs carrier and tracking number' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.state = 'delivered' THEN NEW.delivered_at := now(); END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER kit_shipments_guard BEFORE UPDATE ON kit_shipments FOR EACH ROW EXECUTE FUNCTION kit_shipments_guard();

-- Partner-sent events (signed, idempotent) and LEFA-side events for one timeline.
CREATE TABLE kit_order_events (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id     uuid REFERENCES orders(id),
  shipment_id  uuid REFERENCES kit_shipments(id),
  partner_id   uuid REFERENCES kit_partners(id),
  source       text NOT NULL CHECK (source IN ('lefa', 'partner', 'provider')),
  event_id     text,
  state        text NOT NULL,
  payload      jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_id, event_id)
);
CREATE INDEX kit_order_events_order_idx ON kit_order_events (order_id, id);

-- ---------------------------------------------------------------- support (KIT-08)
CREATE TABLE kit_support_cases (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL REFERENCES orders(id),
  sku_id          uuid NOT NULL REFERENCES kit_skus(id),
  lot_id          uuid REFERENCES kit_lots(id),              -- auto-linked from the shipment
  opened_by       uuid NOT NULL REFERENCES users(id),
  issue_type      text NOT NULL CHECK (issue_type IN ('missing_part', 'damaged', 'wrong_part', 'not_delivered', 'build_error', 'other')),
  parts           jsonb NOT NULL DEFAULT '[]'::jsonb,        -- [{partId, colorId, qty, bagNo}]
  description     text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 5 AND 2000),
  media_asset_id  uuid REFERENCES assets(id),
  state           text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'investigating', 'replacement_sent', 'refunded', 'closed')),
  handled_by      text NOT NULL CHECK (handled_by IN ('partner', 'lefa', 'shared')),   -- copied from the partner's support scope
  resolution      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX kit_support_cases_state_idx ON kit_support_cases (state, created_at);
CREATE TRIGGER kit_support_cases_touch BEFORE UPDATE ON kit_support_cases FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
ALTER TABLE kit_shipments ADD CONSTRAINT kit_shipments_case_fk FOREIGN KEY (support_case_id) REFERENCES kit_support_cases(id);

CREATE TABLE kit_support_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  case_id     uuid NOT NULL REFERENCES kit_support_cases(id) ON DELETE CASCADE,
  actor_id    uuid REFERENCES users(id),
  source      text NOT NULL DEFAULT 'lefa' CHECK (source IN ('lefa', 'partner', 'buyer')),
  state       text NOT NULL,
  comment     text NOT NULL DEFAULT '' CHECK (char_length(comment) <= 2000),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- RLS
GRANT SELECT ON kit_skus, kit_bom_snapshots, kit_bom_lines, kit_bags TO lefa_app;
GRANT INSERT, UPDATE ON kit_skus, kit_bom_snapshots TO lefa_app;
GRANT INSERT, DELETE ON kit_bom_lines, kit_bags TO lefa_app;
GRANT SELECT (id, legal_name, display_name, business_number, contract_ref, seller_of_record, fulfillment_scope, support_scope, support_contact, is_demo, active, created_at)
  ON kit_partners TO lefa_app;
GRANT INSERT (legal_name, display_name, business_number, contract_ref, seller_of_record, fulfillment_scope, support_scope, support_contact, is_demo, active),
  UPDATE (legal_name, display_name, business_number, contract_ref, seller_of_record, fulfillment_scope, support_scope, support_contact, is_demo, active)
  ON kit_partners TO lefa_app;
GRANT SELECT, INSERT, UPDATE ON kit_lots TO lefa_app;
GRANT SELECT, INSERT ON kit_qc_records, kit_order_events, kit_support_events TO lefa_app;
GRANT SELECT, INSERT, UPDATE ON kit_shipments, kit_support_cases TO lefa_app;

ALTER TABLE kit_partners       ENABLE ROW LEVEL SECURITY;
ALTER TABLE kit_bom_snapshots  ENABLE ROW LEVEL SECURITY;
ALTER TABLE kit_bom_lines      ENABLE ROW LEVEL SECURITY;
ALTER TABLE kit_bags           ENABLE ROW LEVEL SECURITY;
ALTER TABLE kit_skus           ENABLE ROW LEVEL SECURITY;
ALTER TABLE kit_lots           ENABLE ROW LEVEL SECURITY;
ALTER TABLE kit_qc_records     ENABLE ROW LEVEL SECURITY;
ALTER TABLE kit_shipments      ENABLE ROW LEVEL SECURITY;
ALTER TABLE kit_order_events   ENABLE ROW LEVEL SECURITY;
ALTER TABLE kit_support_cases  ENABLE ROW LEVEL SECURITY;
ALTER TABLE kit_support_events ENABLE ROW LEVEL SECURITY;

-- Kit catalog: on-sale SKUs are public; drafts are for staff and the creation's owner.
CREATE OR REPLACE FUNCTION kit_visible(kid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_is_staff() OR EXISTS (
    SELECT 1 FROM kit_skus k JOIN creations c ON c.id = k.creation_id
     WHERE k.id = kid AND (k.status IN ('pilot', 'active', 'paused') OR c.owner_id = app_user_id()))
$$;
CREATE POLICY kit_partners_select ON kit_partners FOR SELECT TO lefa_app USING (true);
CREATE POLICY kit_partners_write ON kit_partners FOR ALL TO lefa_app USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY kit_skus_select ON kit_skus FOR SELECT TO lefa_app USING (kit_visible(id));
CREATE POLICY kit_skus_write ON kit_skus FOR ALL TO lefa_app USING (app_is_staff()) WITH CHECK (app_is_staff());

-- Snapshots: staff edit; the creation's owner reads and signs off (column-level: creator_approved_*).
CREATE POLICY kit_snapshots_select ON kit_bom_snapshots FOR SELECT TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM creation_releases r JOIN creations c ON c.id = r.creation_id WHERE r.id = release_id AND c.owner_id = app_user_id())
         OR EXISTS (SELECT 1 FROM kit_skus k WHERE k.snapshot_id = kit_bom_snapshots.id AND k.status IN ('pilot', 'active', 'paused')));
CREATE POLICY kit_snapshots_insert ON kit_bom_snapshots FOR INSERT TO lefa_app WITH CHECK (app_is_staff());
CREATE POLICY kit_snapshots_update ON kit_bom_snapshots FOR UPDATE TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM creation_releases r JOIN creations c ON c.id = r.creation_id WHERE r.id = release_id AND c.owner_id = app_user_id()))
  WITH CHECK (app_is_staff() OR EXISTS (SELECT 1 FROM creation_releases r JOIN creations c ON c.id = r.creation_id WHERE r.id = release_id AND c.owner_id = app_user_id()));
CREATE POLICY kit_bom_lines_select ON kit_bom_lines FOR SELECT TO lefa_app USING (EXISTS (SELECT 1 FROM kit_bom_snapshots s WHERE s.id = snapshot_id));
CREATE POLICY kit_bom_lines_write ON kit_bom_lines FOR ALL TO lefa_app USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY kit_bags_select ON kit_bags FOR SELECT TO lefa_app USING (EXISTS (SELECT 1 FROM kit_bom_snapshots s WHERE s.id = snapshot_id));
CREATE POLICY kit_bags_write ON kit_bags FOR ALL TO lefa_app USING (app_is_staff()) WITH CHECK (app_is_staff());

CREATE POLICY kit_lots_select ON kit_lots FOR SELECT TO lefa_app USING (app_is_staff());
CREATE POLICY kit_lots_write ON kit_lots FOR ALL TO lefa_app USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY kit_qc_select ON kit_qc_records FOR SELECT TO lefa_app USING (app_is_staff());
CREATE POLICY kit_qc_insert ON kit_qc_records FOR INSERT TO lefa_app WITH CHECK (app_is_staff() AND reviewed_by = app_user_id());

CREATE POLICY kit_shipments_select ON kit_shipments FOR SELECT TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.buyer_id = app_user_id()));
CREATE POLICY kit_shipments_write ON kit_shipments FOR ALL TO lefa_app USING (app_is_staff()) WITH CHECK (app_is_staff());
-- At checkout the buyer records where their own new order should go — nothing else.
CREATE POLICY kit_shipments_buyer_insert ON kit_shipments FOR INSERT TO lefa_app
  WITH CHECK (kind = 'order' AND state = 'preparing' AND lot_id IS NULL AND support_case_id IS NULL AND carrier IS NULL
              AND EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.buyer_id = app_user_id() AND o.state = 'created'));
CREATE POLICY kit_order_events_select ON kit_order_events FOR SELECT TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.buyer_id = app_user_id()));
CREATE POLICY kit_order_events_insert ON kit_order_events FOR INSERT TO lefa_app WITH CHECK (app_is_staff());

CREATE POLICY kit_support_select ON kit_support_cases FOR SELECT TO lefa_app USING (app_is_staff() OR opened_by = app_user_id());
CREATE POLICY kit_support_insert ON kit_support_cases FOR INSERT TO lefa_app
  WITH CHECK (opened_by = app_user_id() AND state = 'open'
              AND EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.buyer_id = app_user_id()));
CREATE POLICY kit_support_update ON kit_support_cases FOR UPDATE TO lefa_app USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY kit_support_events_select ON kit_support_events FOR SELECT TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM kit_support_cases c WHERE c.id = case_id AND c.opened_by = app_user_id()));
CREATE POLICY kit_support_events_insert ON kit_support_events FOR INSERT TO lefa_app
  WITH CHECK (actor_id = app_user_id() AND (app_is_staff() OR EXISTS (SELECT 1 FROM kit_support_cases c WHERE c.id = case_id AND c.opened_by = app_user_id())));
