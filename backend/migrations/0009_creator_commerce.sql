-- LEFA S5 — Creator Commerce (PRD S5 §3–§9): seller accounts, creator license grants, listings with a
-- DB-enforced sales gate, orders / payment events (idempotent), entitlements, refunds, an append-only
-- ledger and payouts. Money is integer minor units. The payment provider is behind an adapter; until a
-- PG contract exists only the sandbox provider is wired (no real charges).

-- ---------------------------------------------------------------- rights vocabulary
-- 'promotion' joins the separate scopes (PRD §3 RightsScope). Existing scopes keep their names.
-- Third-party IP / licensed work can only be sold with evidence on the approved record.
CREATE OR REPLACE FUNCTION creation_paid_sale_ok(cid uuid, terr text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM rights_records r
     WHERE r.creation_id = cid AND r.review_state = 'approved'
       AND coalesce((r.scope_json ->> 'paid_sale')::boolean, false)
       AND (r.valid_until IS NULL OR r.valid_until >= current_date)
       AND (r.territory = 'GLOBAL' OR terr = ANY (string_to_array(r.territory, ',')))
       AND (r.rights_type IN ('original', 'co_creation') OR r.evidence_asset_id IS NOT NULL))
$$;

-- ---------------------------------------------------------------- sellers (COMR-02)
-- Only what selling needs: settlement details stay with the PG; LEFA keeps a masked reference.
CREATE TABLE seller_accounts (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              uuid NOT NULL UNIQUE REFERENCES users(id),
  display_name         text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 60),   -- shown on receipts
  business_type        text NOT NULL CHECK (business_type IN ('individual', 'business')),
  legal_name           text NOT NULL CHECK (char_length(btrim(legal_name)) BETWEEN 1 AND 100),
  business_number      text CHECK (business_number ~ '^[0-9]{3}-[0-9]{2}-[0-9]{5}$'),
  mail_order_number    text CHECK (char_length(mail_order_number) <= 40),                         -- 통신판매업 신고번호
  settlement_ref       text NOT NULL CHECK (settlement_ref ~ '^[a-z]+:[A-Za-z0-9_*-]{4,64}$'),    -- masked, e.g. 'sandbox:acct_****1234'
  terms_version        text NOT NULL,
  agreed_at            timestamptz NOT NULL DEFAULT now(),
  verification_state   text NOT NULL DEFAULT 'pending' CHECK (verification_state IN ('pending', 'verified', 'rejected', 'suspended')),
  review_note          text,
  reviewed_by          uuid REFERENCES users(id),
  reviewed_at          timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (business_type = 'individual' OR business_number IS NOT NULL)
);
CREATE TRIGGER seller_accounts_touch BEFORE UPDATE ON seller_accounts FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE OR REPLACE FUNCTION seller_accounts_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF app_is_request() AND NEW.verification_state <> 'pending' THEN
      RAISE EXCEPTION 'seller accounts start pending' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.user_id <> OLD.user_id THEN RAISE EXCEPTION 'user_id is immutable' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF NEW.verification_state <> OLD.verification_state THEN
    IF app_is_request() AND NOT app_is_staff() THEN
      RAISE EXCEPTION 'only moderators can verify sellers' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.reviewed_by := app_user_id();
    NEW.reviewed_at := now();
  END IF;
  -- Changing identity or payout details sends the account back to review.
  IF app_is_request() AND NOT app_is_staff() AND OLD.verification_state = 'verified'
     AND (NEW.legal_name <> OLD.legal_name OR NEW.business_type <> OLD.business_type
          OR NEW.business_number IS DISTINCT FROM OLD.business_number OR NEW.settlement_ref <> OLD.settlement_ref) THEN
    NEW.verification_state := 'pending';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER seller_accounts_guard BEFORE INSERT OR UPDATE ON seller_accounts FOR EACH ROW EXECUTE FUNCTION seller_accounts_guard();

-- What buyers see about a seller (product page, receipt). Business sellers disclose their registered
-- details; individual sellers only a display name (identity is provided on request via the platform).
CREATE VIEW seller_public AS
  SELECT id, display_name, business_type,
         CASE WHEN business_type = 'business' THEN legal_name END AS legal_name,
         CASE WHEN business_type = 'business' THEN business_number END AS business_number,
         CASE WHEN business_type = 'business' THEN mail_order_number END AS mail_order_number,
         verification_state
    FROM seller_accounts;

-- ---------------------------------------------------------------- license grants (COMR-02)
-- The creator lets LEFA sell copies of their instructions. Copyright stays with the creator.
CREATE TABLE creator_license_grants (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creation_id        uuid NOT NULL REFERENCES creations(id) ON DELETE CASCADE,
  granted_by         uuid NOT NULL REFERENCES users(id),
  scopes             text[] NOT NULL CHECK (scopes <@ ARRAY['paid_instruction_sales', 'promotion']::text[] AND cardinality(scopes) > 0),
  territory          text NOT NULL DEFAULT 'KR' CHECK (territory ~ '^(GLOBAL|[A-Z]{2})(,[A-Z]{2})*$'),
  begins_at          timestamptz NOT NULL DEFAULT now(),
  ends_at            timestamptz,
  agreement_version  text NOT NULL,
  ended_at           timestamptz,                         -- creator ended the grant early
  created_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at > begins_at)
);
CREATE INDEX creator_license_grants_creation_idx ON creator_license_grants (creation_id);

CREATE OR REPLACE FUNCTION creation_license_ok(cid uuid, scope text, terr text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM creator_license_grants g
     WHERE g.creation_id = cid AND scope = ANY (g.scopes) AND g.ended_at IS NULL
       AND g.begins_at <= now() AND (g.ends_at IS NULL OR g.ends_at > now())
       AND (g.territory = 'GLOBAL' OR terr = ANY (string_to_array(g.territory, ','))))
$$;

-- ---------------------------------------------------------------- listings (COMR-01, COMR-03)
CREATE TABLE listings (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  release_id      uuid NOT NULL REFERENCES creation_releases(id),
  creation_id     uuid NOT NULL REFERENCES creations(id),
  seller_id       uuid NOT NULL REFERENCES seller_accounts(id),
  kind            text NOT NULL DEFAULT 'paid_instructions' CHECK (kind = 'paid_instructions'),   -- kits are S6
  price_minor     bigint NOT NULL CHECK (price_minor >= 100 AND price_minor <= 10000000),
  currency        text NOT NULL DEFAULT 'KRW' CHECK (currency = 'KRW'),
  territory       text NOT NULL DEFAULT 'KR' CHECK (territory ~ '^[A-Z]{2}(,[A-Z]{2})*$'),
  free_updates    boolean NOT NULL DEFAULT true,       -- buyers get later paid versions of the same work
  support_note    text NOT NULL DEFAULT '' CHECK (char_length(support_note) <= 1000),
  status          text NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft', 'review', 'needs_info', 'active', 'paused', 'rejected', 'removed')),
  review_note     text,
  pause_reason    text,
  reviewed_by     uuid REFERENCES users(id),
  activated_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
-- One live listing per release.
CREATE UNIQUE INDEX listings_release_live_uq ON listings (release_id) WHERE status NOT IN ('rejected', 'removed');
CREATE INDEX listings_status_idx ON listings (status, updated_at);
CREATE TRIGGER listings_touch BEFORE UPDATE ON listings FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE listing_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id  uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  actor_id    uuid REFERENCES users(id),
  from_state  text, to_state text NOT NULL,
  note        text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Everything that must hold for a listing to be on sale right now. Returns the failed requirements.
CREATE OR REPLACE FUNCTION listing_blockers(lid uuid) RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  l listings;
  out text[] := '{}';
  t text;
BEGIN
  SELECT * INTO l FROM listings WHERE id = lid;
  IF NOT EXISTS (SELECT 1 FROM seller_accounts s WHERE s.id = l.seller_id AND s.verification_state = 'verified') THEN
    out := array_append(out, 'seller_not_verified');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = l.release_id AND r.status = 'published') THEN
    out := array_append(out, 'release_not_published');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM creations c WHERE c.id = l.creation_id AND c.lifecycle_status = 'active' AND c.visibility <> 'private') THEN
    out := array_append(out, 'creation_not_active');
  END IF;
  FOREACH t IN ARRAY string_to_array(l.territory, ',') LOOP
    IF NOT creation_paid_sale_ok(l.creation_id, t) THEN out := array_append(out, 'rights:' || t); END IF;
    IF NOT creation_license_ok(l.creation_id, 'paid_instruction_sales', t) THEN out := array_append(out, 'license:' || t); END IF;
  END LOOP;
  RETURN out;
END $$;

CREATE OR REPLACE FUNCTION listings_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  t text;
  blockers text[];
  staff boolean := app_is_staff();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF app_is_request() AND NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'listings start as draft' USING ERRCODE = 'check_violation';
    END IF;
    -- A listing can only be put on a release that was never distributed for free.
    IF NOT EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = NEW.release_id AND r.creation_id = NEW.creation_id AND r.status IN ('draft', 'in_review')) THEN
      RAISE EXCEPTION 'paid listings need a release that has not been published for free yet' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.release_id <> OLD.release_id OR NEW.creation_id <> OLD.creation_id OR NEW.seller_id <> OLD.seller_id THEN
    RAISE EXCEPTION 'listing identity is immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Price and territory are part of what was reviewed.
  IF (NEW.price_minor <> OLD.price_minor OR NEW.territory <> OLD.territory OR NEW.free_updates <> OLD.free_updates)
     AND OLD.status NOT IN ('draft', 'needs_info', 'rejected') THEN
    RAISE EXCEPTION 'listing terms are locked after review; pause and create a new version' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.status <> OLD.status THEN
    t := OLD.status || '>' || NEW.status;
    IF t NOT IN ('draft>review', 'review>draft', 'needs_info>review', 'rejected>draft',
                 'review>active', 'review>needs_info', 'review>rejected',
                 'active>paused', 'paused>active', 'paused>review',
                 'draft>removed', 'review>removed', 'needs_info>removed', 'active>removed', 'paused>removed', 'rejected>removed') THEN
      RAISE EXCEPTION 'invalid_transition: listing % -> %', OLD.status, NEW.status;
    END IF;
    IF app_is_request() AND NOT staff
       AND t NOT IN ('draft>review', 'review>draft', 'needs_info>review', 'rejected>draft', 'active>paused', 'paused>active', 'draft>removed') THEN
      RAISE EXCEPTION 'only moderators can move listing % -> %', OLD.status, NEW.status USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.status = 'active' THEN
      blockers := listing_blockers(NEW.id);
      IF array_length(blockers, 1) > 0 THEN
        RAISE EXCEPTION 'listing requirements missing: %', array_to_string(blockers, ', ') USING ERRCODE = 'check_violation';
      END IF;
      NEW.activated_at := coalesce(NEW.activated_at, now());
      NEW.pause_reason := NULL;
    END IF;
    IF NEW.status IN ('review', 'active', 'rejected', 'needs_info') AND staff THEN NEW.reviewed_by := app_user_id(); END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER listings_guard BEFORE INSERT OR UPDATE ON listings FOR EACH ROW EXECUTE FUNCTION listings_guard();

-- After a status change: keep creations.sale_mode in step, log the event, extend free updates to past buyers.
CREATE OR REPLACE FUNCTION listings_after() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status = OLD.status THEN RETURN NULL; END IF;
  INSERT INTO listing_events (listing_id, actor_id, from_state, to_state, note)
  VALUES (NEW.id, app_user_id(), CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END, NEW.status,
          coalesce(CASE WHEN NEW.status = 'paused' THEN NEW.pause_reason ELSE NEW.review_note END, ''));
  IF NEW.status = 'active' THEN
    UPDATE creations SET sale_mode = 'paid' WHERE id = NEW.creation_id AND sale_mode <> 'paid';
    INSERT INTO entitlements (buyer_id, release_id, source, granted_at)
    SELECT DISTINCT e.buyer_id, NEW.release_id, 'update', now()
      FROM entitlements e JOIN creation_releases r ON r.id = e.release_id
      JOIN listings pl ON pl.release_id = e.release_id AND pl.free_updates
     WHERE r.creation_id = NEW.creation_id AND r.id <> NEW.release_id AND e.state = 'active'
    ON CONFLICT DO NOTHING;
  ELSIF NOT EXISTS (SELECT 1 FROM listings WHERE creation_id = NEW.creation_id AND status = 'active') THEN
    UPDATE creations SET sale_mode = 'none' WHERE id = NEW.creation_id AND sale_mode = 'paid';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER listings_after AFTER INSERT OR UPDATE OF status ON listings FOR EACH ROW EXECUTE FUNCTION listings_after();

-- COMR-09 / rights expiry: stop new sales the moment a requirement lapses. Existing buyers keep access.
CREATE OR REPLACE FUNCTION pause_invalid_listings(cid uuid DEFAULT NULL) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  l record;
  n int := 0;
  b text[];
BEGIN
  FOR l IN SELECT id FROM listings WHERE status = 'active' AND (cid IS NULL OR creation_id = cid) LOOP
    b := listing_blockers(l.id);
    IF array_length(b, 1) > 0 THEN
      UPDATE listings SET status = 'paused', pause_reason = '자동 중지: ' || array_to_string(b, ', ') WHERE id = l.id;
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION commerce_recheck() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Separate branches: a field reference is only resolved when its statement runs.
  IF TG_TABLE_NAME = 'creations' THEN
    PERFORM pause_invalid_listings(NEW.id);
  ELSE
    PERFORM pause_invalid_listings(NEW.creation_id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER rights_records_commerce AFTER UPDATE OF review_state, valid_until, scope_json ON rights_records
  FOR EACH ROW EXECUTE FUNCTION commerce_recheck();
CREATE TRIGGER creations_commerce AFTER UPDATE OF lifecycle_status, visibility ON creations
  FOR EACH ROW EXECUTE FUNCTION commerce_recheck();
CREATE TRIGGER creation_releases_commerce AFTER UPDATE OF status ON creation_releases
  FOR EACH ROW EXECUTE FUNCTION commerce_recheck();
CREATE TRIGGER creator_license_grants_commerce AFTER UPDATE OF ended_at, ends_at ON creator_license_grants
  FOR EACH ROW EXECUTE FUNCTION commerce_recheck();

-- ---------------------------------------------------------------- orders & payments (COMR-04)
CREATE TABLE orders (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id          uuid NOT NULL REFERENCES users(id),
  state             text NOT NULL DEFAULT 'created'
                    CHECK (state IN ('created', 'pending_payment', 'paid', 'fulfilled', 'failed', 'cancelled', 'refunded', 'chargeback')),
  currency          text NOT NULL DEFAULT 'KRW',
  gross_amount      bigint NOT NULL CHECK (gross_amount > 0),
  payment_provider  text NOT NULL,
  provider_ref      text UNIQUE,
  hold_reason       text,                        -- e.g. amount_mismatch → no entitlement, payout held
  buyer_notices     jsonb NOT NULL DEFAULT '{}'::jsonb,   -- what the buyer acknowledged before paying
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  paid_at           timestamptz
);
CREATE INDEX orders_buyer_idx ON orders (buyer_id, created_at DESC);
CREATE TRIGGER orders_touch BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE OR REPLACE FUNCTION orders_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  t text;
BEGIN
  IF NEW.buyer_id <> OLD.buyer_id OR NEW.gross_amount <> OLD.gross_amount OR NEW.currency <> OLD.currency THEN
    RAISE EXCEPTION 'order amount and buyer are immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.state <> OLD.state THEN
    t := OLD.state || '>' || NEW.state;
    IF t NOT IN ('created>pending_payment', 'created>cancelled', 'pending_payment>paid', 'pending_payment>failed',
                 'pending_payment>cancelled', 'paid>fulfilled', 'paid>refunded', 'fulfilled>refunded',
                 'paid>chargeback', 'fulfilled>chargeback') THEN
      RAISE EXCEPTION 'invalid_transition: order % -> %', OLD.state, NEW.state;
    END IF;
    -- Payment outcomes come only from verified provider events (service path), never from a client.
    IF app_is_request() AND t NOT IN ('created>pending_payment', 'created>cancelled', 'pending_payment>cancelled') THEN
      RAISE EXCEPTION 'payment state changes only via verified provider events' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.state = 'paid' THEN NEW.paid_at := now(); END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_guard BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION orders_guard();

CREATE TABLE order_lines (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  listing_id   uuid NOT NULL REFERENCES listings(id),
  release_id   uuid NOT NULL REFERENCES creation_releases(id),
  seller_id    uuid NOT NULL REFERENCES seller_accounts(id),
  price_minor  bigint NOT NULL CHECK (price_minor > 0)
);
CREATE INDEX order_lines_order_idx ON order_lines (order_id);
CREATE INDEX order_lines_seller_idx ON order_lines (seller_id);

-- Every provider callback, verified or not, stored once (event_id UNIQUE = idempotency).
CREATE TABLE payment_events (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider     text NOT NULL,
  event_id     text NOT NULL,
  type         text NOT NULL,
  order_id     uuid REFERENCES orders(id),
  amount       bigint,
  payload      jsonb NOT NULL,
  verified_at  timestamptz NOT NULL DEFAULT now(),
  outcome      text NOT NULL DEFAULT 'applied',   -- applied | ignored:<reason>
  UNIQUE (provider, event_id)
);

-- ---------------------------------------------------------------- entitlements (COMR-05)
CREATE TABLE entitlements (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id       uuid NOT NULL REFERENCES users(id),
  release_id     uuid NOT NULL REFERENCES creation_releases(id),
  order_line_id  uuid REFERENCES order_lines(id),
  source         text NOT NULL DEFAULT 'purchase' CHECK (source IN ('purchase', 'update', 'grant')),
  state          text NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'revoked')),
  revoke_reason  text,
  granted_at     timestamptz NOT NULL DEFAULT now(),
  revoked_at     timestamptz,
  CHECK (source <> 'purchase' OR order_line_id IS NOT NULL)
);
CREATE UNIQUE INDEX entitlements_live_uq ON entitlements (buyer_id, release_id) WHERE state = 'active';
CREATE INDEX entitlements_buyer_idx ON entitlements (buyer_id);

CREATE TABLE download_events (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entitlement_id  uuid NOT NULL REFERENCES entitlements(id),
  instruction_id  uuid REFERENCES instruction_assets(id),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX download_events_entitlement_idx ON download_events (entitlement_id, created_at);

-- Paid release = has (or had) a listing; its instructions/model need an entitlement.
CREATE OR REPLACE FUNCTION release_is_paid(rid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM listings WHERE release_id = rid)
$$;
CREATE OR REPLACE FUNCTION has_entitlement(rid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM entitlements WHERE release_id = rid AND buyer_id = app_user_id() AND state = 'active')
$$;

-- ---------------------------------------------------------------- refunds (COMR-06)
CREATE TABLE refunds (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id       uuid NOT NULL REFERENCES orders(id),
  requested_by   uuid NOT NULL REFERENCES users(id),
  reason         text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 2 AND 1000),
  amount_minor   bigint NOT NULL CHECK (amount_minor > 0),
  state          text NOT NULL DEFAULT 'requested' CHECK (state IN ('requested', 'approved', 'rejected', 'completed', 'failed')),
  auto_approved  boolean NOT NULL DEFAULT false,
  provider_ref   text UNIQUE,
  decided_by     uuid REFERENCES users(id),
  decision_note  text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX refunds_open_uq ON refunds (order_id) WHERE state IN ('requested', 'approved');
CREATE TRIGGER refunds_touch BEFORE UPDATE ON refunds FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------- ledger & payouts (COMR-07)
-- Seller-perspective, append-only. Net for a seller = sum(amount_minor).
CREATE TABLE ledger_entries (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id      uuid NOT NULL REFERENCES orders(id),
  order_line_id uuid REFERENCES order_lines(id),
  seller_id     uuid NOT NULL REFERENCES seller_accounts(id),
  type          text NOT NULL CHECK (type IN ('sale', 'platform_fee', 'pg_fee', 'refund', 'platform_fee_reversal', 'pg_fee_reversal', 'chargeback')),
  amount_minor  bigint NOT NULL,
  currency      text NOT NULL DEFAULT 'KRW',
  occurred_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_entries_seller_idx ON ledger_entries (seller_id, occurred_at);
CREATE INDEX ledger_entries_order_idx ON ledger_entries (order_id);
CREATE TRIGGER ledger_entries_no_update BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION audit_events_append_only();

CREATE TABLE payouts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id     uuid NOT NULL REFERENCES seller_accounts(id),
  period        text NOT NULL CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  amount_minor  bigint NOT NULL,
  entry_count   int NOT NULL,
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'held', 'approved', 'paid')),
  hold_reason   text,
  reference     text,                 -- bank transfer / PG settlement id once paid
  decided_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  paid_at       timestamptz,
  UNIQUE (seller_id, period),
  CHECK (status <> 'held' OR hold_reason IS NOT NULL),
  CHECK (status <> 'paid' OR reference IS NOT NULL)
);
CREATE TRIGGER payouts_touch BEFORE UPDATE ON payouts FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------- RLS
GRANT SELECT, INSERT, UPDATE ON seller_accounts, listings TO lefa_app;
GRANT SELECT ON seller_public TO lefa_app;
GRANT DELETE ON listings TO lefa_app;
GRANT SELECT, INSERT, UPDATE ON creator_license_grants TO lefa_app;
GRANT SELECT ON listing_events, orders, order_lines, entitlements, refunds, ledger_entries, payouts, payment_events TO lefa_app;
GRANT INSERT, UPDATE ON orders, refunds, payouts TO lefa_app;
GRANT INSERT ON order_lines, download_events TO lefa_app;
GRANT SELECT ON download_events TO lefa_app;

ALTER TABLE seller_accounts        ENABLE ROW LEVEL SECURITY;
ALTER TABLE creator_license_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE listings               ENABLE ROW LEVEL SECURITY;
ALTER TABLE listing_events         ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_lines            ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_events         ENABLE ROW LEVEL SECURITY;
ALTER TABLE entitlements           ENABLE ROW LEVEL SECURITY;
ALTER TABLE download_events        ENABLE ROW LEVEL SECURITY;
ALTER TABLE refunds                ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_entries         ENABLE ROW LEVEL SECURITY;
ALTER TABLE payouts                ENABLE ROW LEVEL SECURITY;

CREATE POLICY seller_accounts_select ON seller_accounts FOR SELECT TO lefa_app USING (user_id = app_user_id() OR app_is_staff());
CREATE POLICY seller_accounts_insert ON seller_accounts FOR INSERT TO lefa_app WITH CHECK (user_id = app_user_id() AND app_has_role('creator'));
CREATE POLICY seller_accounts_update ON seller_accounts FOR UPDATE TO lefa_app
  USING (user_id = app_user_id() OR app_is_staff()) WITH CHECK (user_id = app_user_id() OR app_is_staff());

CREATE POLICY license_grants_select ON creator_license_grants FOR SELECT TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()));
CREATE POLICY license_grants_insert ON creator_license_grants FOR INSERT TO lefa_app
  WITH CHECK (granted_by = app_user_id() AND ended_at IS NULL
              AND EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()));
CREATE POLICY license_grants_update ON creator_license_grants FOR UPDATE TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()))
  WITH CHECK (app_is_staff() OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()));

-- Active listings are public (product page); everything else owner/staff.
CREATE POLICY listings_select ON listings FOR SELECT TO lefa_app
  USING (app_is_staff()
         OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id())
         OR (status IN ('active', 'paused') AND EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id)));
CREATE POLICY listings_insert ON listings FOR INSERT TO lefa_app
  WITH CHECK (EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id())
              AND EXISTS (SELECT 1 FROM seller_accounts s WHERE s.id = seller_id AND s.user_id = app_user_id()));
CREATE POLICY listings_update ON listings FOR UPDATE TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()))
  WITH CHECK (app_is_staff() OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()));
CREATE POLICY listings_delete ON listings FOR DELETE TO lefa_app
  USING (status IN ('draft', 'rejected') AND EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id())
         AND NOT EXISTS (SELECT 1 FROM order_lines ol WHERE ol.listing_id = listings.id));

CREATE POLICY listing_events_select ON listing_events FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM listings l WHERE l.id = listing_id AND (app_is_staff()
         OR EXISTS (SELECT 1 FROM creations c WHERE c.id = l.creation_id AND c.owner_id = app_user_id()))));

-- Buyers see their orders; sellers see only the lines for their own listings (no buyer identity via this path).
CREATE POLICY orders_select ON orders FOR SELECT TO lefa_app USING (buyer_id = app_user_id() OR app_is_staff());
CREATE POLICY orders_insert ON orders FOR INSERT TO lefa_app WITH CHECK (buyer_id = app_user_id() AND state = 'created');
CREATE POLICY orders_update ON orders FOR UPDATE TO lefa_app USING (buyer_id = app_user_id() OR app_is_staff()) WITH CHECK (buyer_id = app_user_id() OR app_is_staff());
CREATE POLICY order_lines_select ON order_lines FOR SELECT TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.buyer_id = app_user_id())
         OR EXISTS (SELECT 1 FROM seller_accounts s WHERE s.id = seller_id AND s.user_id = app_user_id()));
CREATE POLICY order_lines_insert ON order_lines FOR INSERT TO lefa_app
  WITH CHECK (EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.buyer_id = app_user_id() AND o.state = 'created'));

CREATE POLICY payment_events_select ON payment_events FOR SELECT TO lefa_app USING (app_is_staff());

CREATE POLICY entitlements_select ON entitlements FOR SELECT TO lefa_app USING (buyer_id = app_user_id() OR app_is_staff());
CREATE POLICY download_events_select ON download_events FOR SELECT TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM entitlements e WHERE e.id = entitlement_id AND e.buyer_id = app_user_id()));
CREATE POLICY download_events_insert ON download_events FOR INSERT TO lefa_app
  WITH CHECK (EXISTS (SELECT 1 FROM entitlements e WHERE e.id = entitlement_id AND e.buyer_id = app_user_id() AND e.state = 'active'));

CREATE POLICY refunds_select ON refunds FOR SELECT TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.buyer_id = app_user_id()));
CREATE POLICY refunds_insert ON refunds FOR INSERT TO lefa_app
  WITH CHECK (requested_by = app_user_id() AND state = 'requested' AND NOT auto_approved
              AND EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.buyer_id = app_user_id()));
CREATE POLICY refunds_update ON refunds FOR UPDATE TO lefa_app USING (app_is_staff()) WITH CHECK (app_is_staff());

CREATE POLICY ledger_select ON ledger_entries FOR SELECT TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM seller_accounts s WHERE s.id = seller_id AND s.user_id = app_user_id()));
CREATE POLICY payouts_select ON payouts FOR SELECT TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM seller_accounts s WHERE s.id = seller_id AND s.user_id = app_user_id()));
CREATE POLICY payouts_write ON payouts FOR ALL TO lefa_app USING (app_is_staff()) WITH CHECK (app_is_staff());
