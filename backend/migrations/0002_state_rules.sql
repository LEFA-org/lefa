-- LEFA S0 — state machines & invariants enforced in the database.
-- Each trigger validates (a) that the transition exists and (b) when running as the request role,
-- that the actor is allowed to make it. Errors use SQLSTATE codes the API maps to HTTP:
--   P0001 'invalid_transition' → 409, 42501 insufficient_privilege → 403, 23514 check_violation → 422.

-- ---------------------------------------------------------------- creations
CREATE OR REPLACE FUNCTION creations_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  staff boolean := app_is_staff();
  ok boolean;
BEGIN
  IF NEW.owner_id <> OLD.owner_id THEN
    RAISE EXCEPTION 'owner_id is immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.lifecycle_status <> OLD.lifecycle_status THEN
    ok := CASE OLD.lifecycle_status || '>' || NEW.lifecycle_status
      WHEN 'draft>active'       THEN true
      WHEN 'active>draft'       THEN true
      WHEN 'active>restricted'  THEN true
      WHEN 'restricted>active'  THEN true
      WHEN 'draft>removed'      THEN true
      WHEN 'active>removed'     THEN true
      WHEN 'restricted>removed' THEN true
      WHEN 'removed>active'     THEN true
      ELSE false END;
    IF NOT ok THEN
      RAISE EXCEPTION 'invalid_transition: creation % -> %', OLD.lifecycle_status, NEW.lifecycle_status;
    END IF;
    -- Owners may only publish/unpublish their own work; holds, removals and restores are staff-only.
    IF app_is_request() AND NOT staff
       AND NOT (OLD.lifecycle_status || '>' || NEW.lifecycle_status IN ('draft>active', 'active>draft')) THEN
      RAISE EXCEPTION 'only moderators can change lifecycle % -> %', OLD.lifecycle_status, NEW.lifecycle_status
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.lifecycle_status = 'active' AND NEW.published_at IS NULL THEN
      NEW.published_at := now();
    END IF;
  END IF;

  -- Restricted/removed work is frozen for its owner (no edits that dodge a moderation hold).
  IF app_is_request() AND NOT staff AND OLD.lifecycle_status IN ('restricted', 'removed') THEN
    RAISE EXCEPTION 'creation is under moderation hold' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END $$;
CREATE TRIGGER creations_guard BEFORE UPDATE ON creations FOR EACH ROW EXECUTE FUNCTION creations_guard();

-- Paid sale gate (PRD §9, UAT "rights_records 없이 paid 판매 상태로 전환할 수 없다").
CREATE OR REPLACE FUNCTION creation_has_paid_rights(cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM rights_records r
    WHERE r.creation_id = cid
      AND r.review_state = 'approved'
      AND coalesce((r.scope_json ->> 'paid_sale')::boolean, false)
      AND (r.valid_until IS NULL OR r.valid_until >= current_date)
  )
$$;

CREATE OR REPLACE FUNCTION creations_sale_gate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.sale_mode = 'paid' AND (TG_OP = 'INSERT' OR OLD.sale_mode <> 'paid') THEN
    IF NOT creation_has_paid_rights(NEW.id) THEN
      RAISE EXCEPTION 'paid sale requires an approved rights record granting paid_sale'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.lifecycle_status <> 'active' THEN
      RAISE EXCEPTION 'paid sale requires an active creation' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  -- Leaving 'active' always drops paid sale.
  IF NEW.lifecycle_status <> 'active' THEN
    NEW.sale_mode := 'none';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER creations_sale_gate BEFORE INSERT OR UPDATE ON creations FOR EACH ROW EXECUTE FUNCTION creations_sale_gate();

-- ---------------------------------------------------------------- releases
CREATE OR REPLACE FUNCTION creation_releases_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  staff boolean := app_is_staff();
  t text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' AND app_is_request() THEN
      RAISE EXCEPTION 'releases start as draft' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.creation_id <> OLD.creation_id THEN
    RAISE EXCEPTION 'creation_id is immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Immutability: once a release leaves draft, its content is frozen. Changes need a new version.
  IF OLD.status <> 'draft'
     AND (NEW.version <> OLD.version OR NEW.manifest <> OLD.manifest OR NEW.changelog <> OLD.changelog) THEN
    RAISE EXCEPTION 'release % is immutable once submitted; create a new version', OLD.version
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.status <> OLD.status THEN
    t := OLD.status || '>' || NEW.status;
    IF t NOT IN ('draft>in_review', 'in_review>draft', 'in_review>published', 'published>paused',
                 'paused>published', 'draft>removed', 'in_review>removed', 'published>removed', 'paused>removed') THEN
      RAISE EXCEPTION 'invalid_transition: release % -> %', OLD.status, NEW.status;
    END IF;
    -- Owner: submit, withdraw, pause. Everything else (approve, resume, remove) is staff.
    IF app_is_request() AND NOT staff AND t NOT IN ('draft>in_review', 'in_review>draft', 'published>paused') THEN
      RAISE EXCEPTION 'only moderators can move release % -> %', OLD.status, NEW.status
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.status = 'published' AND NEW.published_at IS NULL THEN
      NEW.published_at := now();
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER creation_releases_guard BEFORE INSERT OR UPDATE ON creation_releases
  FOR EACH ROW EXECUTE FUNCTION creation_releases_guard();

CREATE OR REPLACE FUNCTION creation_releases_no_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'draft' AND app_is_request() THEN
    RAISE EXCEPTION 'only draft releases can be deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER creation_releases_no_delete BEFORE DELETE ON creation_releases
  FOR EACH ROW EXECUTE FUNCTION creation_releases_no_delete();

-- ---------------------------------------------------------------- rights
CREATE OR REPLACE FUNCTION rights_records_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  staff boolean := app_is_staff();
  t text;
  content_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.review_state <> 'draft' AND app_is_request() THEN
      RAISE EXCEPTION 'rights records start as draft' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  content_changed := NEW.rights_type <> OLD.rights_type OR NEW.scope_json <> OLD.scope_json
    OR NEW.territory <> OLD.territory OR NEW.valid_until IS DISTINCT FROM OLD.valid_until
    OR NEW.evidence_asset_id IS DISTINCT FROM OLD.evidence_asset_id OR NEW.declaration <> OLD.declaration
    OR NEW.ip_holder <> OLD.ip_holder OR NEW.creation_id <> OLD.creation_id;
  IF content_changed AND OLD.review_state NOT IN ('draft', 'needs_info') THEN
    RAISE EXCEPTION 'rights record is locked in state %', OLD.review_state USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.review_state <> OLD.review_state THEN
    t := OLD.review_state || '>' || NEW.review_state;
    IF t NOT IN ('draft>submitted', 'submitted>draft', 'needs_info>submitted', 'rejected>draft',
                 'submitted>approved', 'submitted>rejected', 'submitted>needs_info', 'approved>revoked') THEN
      RAISE EXCEPTION 'invalid_transition: rights % -> %', OLD.review_state, NEW.review_state;
    END IF;
    IF app_is_request() THEN
      IF t IN ('submitted>approved', 'submitted>rejected', 'submitted>needs_info', 'approved>revoked') THEN
        IF NOT staff THEN
          RAISE EXCEPTION 'only moderators can review rights' USING ERRCODE = 'insufficient_privilege';
        END IF;
        NEW.reviewer_id := app_user_id();
        NEW.reviewed_at := now();
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER rights_records_guard BEFORE INSERT OR UPDATE ON rights_records
  FOR EACH ROW EXECUTE FUNCTION rights_records_guard();

-- Revoking/expiring the last paid_sale grant immediately drops paid sale on the creation.
CREATE OR REPLACE FUNCTION rights_records_after() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT creation_has_paid_rights(NEW.creation_id) THEN
    UPDATE creations SET sale_mode = 'none' WHERE id = NEW.creation_id AND sale_mode = 'paid';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER rights_records_after AFTER UPDATE OF review_state, valid_until, scope_json ON rights_records
  FOR EACH ROW EXECUTE FUNCTION rights_records_after();

-- ---------------------------------------------------------------- moderation
CREATE OR REPLACE FUNCTION moderation_cases_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  t text;
BEGIN
  IF NEW.status <> OLD.status THEN
    t := OLD.status || '>' || NEW.status;
    IF t NOT IN ('open>in_review', 'open>dismissed',
                 'in_review>temporary_action', 'in_review>dismissed', 'in_review>resolved_removed',
                 'in_review>resolved_restored',
                 'temporary_action>awaiting_response', 'temporary_action>resolved_restored',
                 'temporary_action>resolved_removed',
                 'awaiting_response>resolved_restored', 'awaiting_response>resolved_removed') THEN
      RAISE EXCEPTION 'invalid_transition: case % -> %', OLD.status, NEW.status;
    END IF;
    IF app_is_request() AND NOT app_is_staff() THEN
      RAISE EXCEPTION 'only moderators can change case status' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.status IN ('resolved_restored', 'resolved_removed', 'dismissed') THEN
      NEW.resolved_at := now();
      IF NEW.decision_note IS NULL OR btrim(NEW.decision_note) = '' THEN
        RAISE EXCEPTION 'closing a case requires a decision note' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER moderation_cases_guard BEFORE UPDATE ON moderation_cases
  FOR EACH ROW EXECUTE FUNCTION moderation_cases_guard();
