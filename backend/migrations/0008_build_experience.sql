-- LEFA S4 — Build Experience (PRD S4 §5–§8): release-pinned build sessions with mergeable progress,
-- private notes/bookmarks, issue reports with a handling trail, completion reviews, release update
-- notices and creator FAQ. Same model as before: RLS for access, guard triggers for state rules,
-- SECURITY DEFINER triggers only for system side effects (notifications, notices).

-- ---------------------------------------------------------------- shared vocabulary
ALTER TABLE assets DROP CONSTRAINT assets_purpose_check;
ALTER TABLE assets ADD CONSTRAINT assets_purpose_check
  CHECK (purpose IN ('avatar', 'cover', 'gallery', 'build_log', 'editorial', 'rights_evidence', 'attachment',
                     'instructions', 'model', 'build_evidence', 'build_review', 'build_issue'));

ALTER TABLE moderation_cases DROP CONSTRAINT moderation_cases_object_type_check;
ALTER TABLE moderation_cases ADD CONSTRAINT moderation_cases_object_type_check
  CHECK (object_type IN ('creation', 'release', 'asset', 'profile', 'comment', 'build_log', 'editorial',
                         'build_issue', 'build_review', 'other'));

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('new_creation', 'comment', 'reply', 'new_follower', 'build_issue', 'issue_update', 'release_update', 'build_review'));
ALTER TABLE notifications ADD COLUMN ref_id uuid;   -- session / issue / review the notice is about

-- ---------------------------------------------------------------- sessions (EXP-01, EXP-03)
-- A session keeps the release it started on forever; moving to a newer release creates a new
-- session (explicit upgrade) and leaves the old one, with its progress and notes, untouched.
CREATE TABLE build_sessions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  release_id     uuid NOT NULL REFERENCES creation_releases(id),
  status         text NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'paused', 'completed')),
  blocked        boolean NOT NULL DEFAULT false,
  last_page      int NOT NULL DEFAULT 1 CHECK (last_page >= 1),
  revision       int NOT NULL DEFAULT 0,          -- bumps on every position change (cross-device conflict check)
  plan_id        uuid REFERENCES procurement_plans(id) ON DELETE SET NULL,
  superseded_by  uuid REFERENCES build_sessions(id),
  started_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  completed_at   timestamptz
);
-- One open session per user and release ("이어 하기"); finished or superseded ones are history.
CREATE UNIQUE INDEX build_sessions_open_uq ON build_sessions (user_id, release_id)
  WHERE status <> 'completed' AND superseded_by IS NULL;
CREATE INDEX build_sessions_user_idx ON build_sessions (user_id, updated_at DESC);
CREATE INDEX build_sessions_release_idx ON build_sessions (release_id);
CREATE TRIGGER build_sessions_touch BEFORE UPDATE ON build_sessions FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE OR REPLACE FUNCTION build_sessions_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  t text;
BEGIN
  IF NEW.release_id <> OLD.release_id OR NEW.user_id <> OLD.user_id THEN
    RAISE EXCEPTION 'a build session stays on its release; upgrade creates a new session' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.superseded_by IS NOT NULL AND NEW.superseded_by IS DISTINCT FROM OLD.superseded_by THEN
    RAISE EXCEPTION 'session already superseded' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status <> OLD.status THEN
    t := OLD.status || '>' || NEW.status;
    IF t NOT IN ('not_started>in_progress', 'not_started>paused', 'in_progress>paused', 'paused>in_progress',
                 'not_started>completed', 'in_progress>completed', 'paused>completed') THEN
      RAISE EXCEPTION 'invalid_transition: build session % -> %', OLD.status, NEW.status;
    END IF;
    IF NEW.status = 'completed' THEN NEW.completed_at := now(); NEW.blocked := false; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER build_sessions_guard BEFORE UPDATE ON build_sessions FOR EACH ROW EXECUTE FUNCTION build_sessions_guard();

-- Pages are the steps of a PDF/image build: step_ref = 'p<global page>' within the pinned release.
CREATE TABLE build_progress (
  session_id  uuid NOT NULL REFERENCES build_sessions(id) ON DELETE CASCADE,
  step_ref    text NOT NULL CHECK (step_ref ~ '^p[1-9][0-9]{0,4}$'),
  done_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, step_ref)
);

CREATE TABLE build_notes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id  uuid NOT NULL REFERENCES build_sessions(id) ON DELETE CASCADE,
  step_ref    text NOT NULL CHECK (step_ref ~ '^p[1-9][0-9]{0,4}$'),
  kind        text NOT NULL DEFAULT 'note' CHECK (kind IN ('note', 'bookmark')),
  content     text NOT NULL DEFAULT '' CHECK (char_length(content) <= 1000),
  private     boolean NOT NULL DEFAULT true CHECK (private),    -- EXP-06: notes are personal
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (kind = 'bookmark' OR char_length(btrim(content)) > 0)
);
CREATE UNIQUE INDEX build_notes_bookmark_uq ON build_notes (session_id, step_ref) WHERE kind = 'bookmark';
CREATE INDEX build_notes_session_idx ON build_notes (session_id, step_ref);
CREATE TRIGGER build_notes_touch BEFORE UPDATE ON build_notes FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------- issues (EXP-04)
-- Release, file and page are mandatory so a report always points at something the creator can open.
CREATE TABLE build_issues (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id            uuid NOT NULL REFERENCES build_sessions(id),
  reporter_id           uuid NOT NULL REFERENCES users(id),
  release_id            uuid NOT NULL REFERENCES creation_releases(id),
  creation_id           uuid NOT NULL REFERENCES creations(id),
  instruction_asset_id  uuid NOT NULL REFERENCES instruction_assets(id),
  page                  int NOT NULL CHECK (page >= 1),            -- page within that file
  step_ref              text NOT NULL CHECK (step_ref ~ '^p[1-9][0-9]{0,4}$'),
  category              text NOT NULL CHECK (category IN ('missing_part', 'instruction_error', 'unstable_build', 'hard_to_read', 'other')),
  description           text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 10 AND 2000),
  media_asset_id        uuid REFERENCES assets(id),
  -- The reporter decides whether a resolved report may be shown publicly (never with their identity).
  visibility            text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  blocking              boolean NOT NULL DEFAULT false,
  status                text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved', 'wont_fix')),
  creator_response      text CHECK (char_length(creator_response) <= 2000),
  escalated_at          timestamptz,
  hidden                boolean NOT NULL DEFAULT false,            -- moderation
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX build_issues_creation_idx ON build_issues (creation_id, status, created_at DESC);
CREATE INDEX build_issues_reporter_idx ON build_issues (reporter_id, created_at DESC);
CREATE INDEX build_issues_escalated_idx ON build_issues (escalated_at) WHERE escalated_at IS NOT NULL;
CREATE TRIGGER build_issues_touch BEFORE UPDATE ON build_issues FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE OR REPLACE FUNCTION build_issues_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  me uuid := app_user_id();
  owner uuid;
BEGIN
  IF NEW.reporter_id <> OLD.reporter_id OR NEW.release_id <> OLD.release_id OR NEW.creation_id <> OLD.creation_id
     OR NEW.instruction_asset_id <> OLD.instruction_asset_id OR NEW.page <> OLD.page OR NEW.step_ref <> OLD.step_ref
     OR NEW.session_id <> OLD.session_id OR NEW.category <> OLD.category OR NEW.description <> OLD.description
     OR NEW.media_asset_id IS DISTINCT FROM OLD.media_asset_id THEN
    RAISE EXCEPTION 'a submitted report cannot be rewritten' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.status <> OLD.status AND (OLD.status || '>' || NEW.status) NOT IN (
       'open>acknowledged', 'open>resolved', 'open>wont_fix', 'acknowledged>resolved', 'acknowledged>wont_fix',
       'resolved>open', 'wont_fix>open', 'acknowledged>open') THEN
    RAISE EXCEPTION 'invalid_transition: build issue % -> %', OLD.status, NEW.status;
  END IF;
  IF app_is_request() AND NOT app_is_staff() THEN
    SELECT owner_id INTO owner FROM creations WHERE id = NEW.creation_id;
    -- Creator handles status/response; reporter controls public visibility and may escalate; hiding is staff-only.
    IF NEW.hidden <> OLD.hidden THEN
      RAISE EXCEPTION 'only moderators can hide a report' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF (NEW.status <> OLD.status OR NEW.creator_response IS DISTINCT FROM OLD.creator_response) AND me IS DISTINCT FROM owner THEN
      RAISE EXCEPTION 'only the creator can answer a report' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.visibility <> OLD.visibility AND me <> OLD.reporter_id THEN
      RAISE EXCEPTION 'only the reporter decides visibility' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.escalated_at IS DISTINCT FROM OLD.escalated_at AND (OLD.escalated_at IS NOT NULL OR (me <> OLD.reporter_id AND me IS DISTINCT FROM owner)) THEN
      RAISE EXCEPTION 'escalation can only be requested once by the reporter or creator' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER build_issues_guard BEFORE UPDATE ON build_issues FOR EACH ROW EXECUTE FUNCTION build_issues_guard();

CREATE TABLE build_issue_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  issue_id    uuid NOT NULL REFERENCES build_issues(id) ON DELETE CASCADE,
  actor_id    uuid REFERENCES users(id),
  state       text NOT NULL,                       -- status after the event, or 'comment' / 'escalated' / 'hidden'
  comment     text NOT NULL DEFAULT '' CHECK (char_length(comment) <= 2000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX build_issue_events_issue_idx ON build_issue_events (issue_id, id);

-- ---------------------------------------------------------------- reviews (EXP-07)
CREATE TABLE build_reviews (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id      uuid NOT NULL UNIQUE REFERENCES build_sessions(id),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  release_id      uuid NOT NULL REFERENCES creation_releases(id),
  creation_id     uuid NOT NULL REFERENCES creations(id) ON DELETE CASCADE,
  accuracy        int NOT NULL CHECK (accuracy BETWEEN 1 AND 5),       -- 설명서 정확도
  difficulty      int NOT NULL CHECK (difficulty BETWEEN 1 AND 5),     -- 체감 난이도
  build_minutes   int CHECK (build_minutes BETWEEN 1 AND 100000),
  comment         text NOT NULL DEFAULT '' CHECK (char_length(comment) <= 2000),
  media_asset_id  uuid REFERENCES assets(id),
  visibility      text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
  tag_creator     boolean NOT NULL DEFAULT true,
  state           text NOT NULL DEFAULT 'visible' CHECK (state IN ('visible', 'held', 'removed')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX build_reviews_creation_idx ON build_reviews (creation_id, created_at DESC);
CREATE TRIGGER build_reviews_touch BEFORE UPDATE ON build_reviews FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE OR REPLACE FUNCTION build_reviews_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM build_sessions s WHERE s.id = NEW.session_id AND s.status = 'completed'
                    AND s.user_id = NEW.user_id AND s.release_id = NEW.release_id) THEN
      RAISE EXCEPTION 'a review needs a completed build of this release' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.state <> OLD.state AND app_is_request() AND NOT app_is_staff() THEN
    RAISE EXCEPTION 'only moderators can change review state' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.state <> 'visible' AND app_is_request() AND NOT app_is_staff() THEN
    RAISE EXCEPTION 'review is under moderation hold' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER build_reviews_guard BEFORE INSERT OR UPDATE ON build_reviews FOR EACH ROW EXECUTE FUNCTION build_reviews_guard();

-- ---------------------------------------------------------------- creator FAQ (EXP-08)
CREATE TABLE creation_faqs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creation_id  uuid NOT NULL REFERENCES creations(id) ON DELETE CASCADE,
  question     text NOT NULL CHECK (char_length(btrim(question)) BETWEEN 1 AND 200),
  answer       text NOT NULL CHECK (char_length(btrim(answer)) BETWEEN 1 AND 2000),
  sort_order   int NOT NULL DEFAULT 0,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX creation_faqs_creation_idx ON creation_faqs (creation_id, sort_order);

-- ---------------------------------------------------------------- release update notices (EXP-05)
CREATE TABLE release_notifications (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  release_id              uuid NOT NULL REFERENCES creation_releases(id) ON DELETE CASCADE,   -- the older release
  superseding_release_id  uuid NOT NULL REFERENCES creation_releases(id) ON DELETE CASCADE,
  reason                  text NOT NULL DEFAULT '',
  severity                text NOT NULL CHECK (severity IN ('minor', 'important')),
  created_at              timestamptz NOT NULL DEFAULT now(),
  UNIQUE (release_id, superseding_release_id)
);

-- When a release becomes published, every older public release of the same creation gets a notice.
-- "important" when parts or instruction files changed; builders on the old release are told, never moved.
CREATE OR REPLACE FUNCTION creation_releases_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  old_rel record;
  sev text;
BEGIN
  IF NEW.status <> 'published' OR OLD.status = 'published' THEN RETURN NULL; END IF;
  FOR old_rel IN
    SELECT r.id FROM creation_releases r
     WHERE r.creation_id = NEW.creation_id AND r.id <> NEW.id AND r.status IN ('published', 'paused') AND r.created_at < NEW.created_at
  LOOP
    sev := CASE WHEN EXISTS (
        (SELECT part_id, color_id, quantity, optional FROM part_requirements WHERE release_id = old_rel.id
         EXCEPT SELECT part_id, color_id, quantity, optional FROM part_requirements WHERE release_id = NEW.id)
        UNION ALL
        (SELECT part_id, color_id, quantity, optional FROM part_requirements WHERE release_id = NEW.id
         EXCEPT SELECT part_id, color_id, quantity, optional FROM part_requirements WHERE release_id = old_rel.id))
      OR (SELECT string_agg(a.content_hash, ',' ORDER BY i.sort_order) FROM instruction_assets i JOIN assets a ON a.id = i.asset_id WHERE i.release_id = old_rel.id)
         IS DISTINCT FROM
         (SELECT string_agg(a.content_hash, ',' ORDER BY i.sort_order) FROM instruction_assets i JOIN assets a ON a.id = i.asset_id WHERE i.release_id = NEW.id)
      THEN 'important' ELSE 'minor' END;
    INSERT INTO release_notifications (release_id, superseding_release_id, reason, severity)
    VALUES (old_rel.id, NEW.id, NEW.changelog, sev) ON CONFLICT DO NOTHING;
  END LOOP;
  RETURN NULL;
END $$;
CREATE TRIGGER creation_releases_notice AFTER UPDATE OF status ON creation_releases
  FOR EACH ROW EXECUTE FUNCTION creation_releases_notice();

-- ---------------------------------------------------------------- notifications (in-app, pref 'builds')
CREATE OR REPLACE FUNCTION release_notifications_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO notifications (user_id, kind, creation_id, ref_id)
  SELECT s.user_id, 'release_update', r.creation_id, s.id
    FROM build_sessions s JOIN creation_releases r ON r.id = s.release_id
   WHERE s.release_id = NEW.release_id AND s.status <> 'completed' AND s.superseded_by IS NULL
     AND notify_pref(s.user_id, 'builds');
  RETURN NULL;
END $$;
CREATE TRIGGER release_notifications_notify AFTER INSERT ON release_notifications
  FOR EACH ROW EXECUTE FUNCTION release_notifications_notify();

CREATE OR REPLACE FUNCTION build_issues_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  owner uuid;
BEGIN
  SELECT owner_id INTO owner FROM creations WHERE id = NEW.creation_id;
  IF owner <> NEW.reporter_id AND notify_pref(owner, 'builds') THEN
    INSERT INTO notifications (user_id, kind, actor_id, creation_id, ref_id) VALUES (owner, 'build_issue', NEW.reporter_id, NEW.creation_id, NEW.id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER build_issues_notify AFTER INSERT ON build_issues FOR EACH ROW EXECUTE FUNCTION build_issues_notify();

CREATE OR REPLACE FUNCTION build_issue_events_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  i build_issues;
BEGIN
  SELECT * INTO i FROM build_issues WHERE id = NEW.issue_id;
  IF NEW.actor_id IS DISTINCT FROM i.reporter_id AND notify_pref(i.reporter_id, 'builds') THEN
    INSERT INTO notifications (user_id, kind, actor_id, creation_id, ref_id) VALUES (i.reporter_id, 'issue_update', NEW.actor_id, i.creation_id, i.id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER build_issue_events_notify AFTER INSERT ON build_issue_events FOR EACH ROW EXECUTE FUNCTION build_issue_events_notify();

CREATE OR REPLACE FUNCTION build_reviews_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  owner uuid;
BEGIN
  SELECT owner_id INTO owner FROM creations WHERE id = NEW.creation_id;
  IF NEW.tag_creator AND NEW.visibility = 'public' AND owner <> NEW.user_id AND notify_pref(owner, 'builds') THEN
    INSERT INTO notifications (user_id, kind, actor_id, creation_id, ref_id) VALUES (owner, 'build_review', NEW.user_id, NEW.creation_id, NEW.id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER build_reviews_notify AFTER INSERT ON build_reviews FOR EACH ROW EXECUTE FUNCTION build_reviews_notify();

ALTER TABLE users ALTER COLUMN notification_prefs
  SET DEFAULT '{"follow_uploads": true, "comments": true, "follows": true, "builds": true}'::jsonb;

-- ---------------------------------------------------------------- RLS
GRANT SELECT, INSERT, UPDATE ON build_sessions, build_reviews TO lefa_app;
GRANT SELECT, INSERT, DELETE ON build_progress TO lefa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON build_notes, creation_faqs TO lefa_app;
GRANT SELECT, INSERT, UPDATE ON build_issues TO lefa_app;
GRANT SELECT, INSERT ON build_issue_events, release_notifications TO lefa_app;

ALTER TABLE build_sessions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE build_progress        ENABLE ROW LEVEL SECURITY;
ALTER TABLE build_notes           ENABLE ROW LEVEL SECURITY;
ALTER TABLE build_issues          ENABLE ROW LEVEL SECURITY;
ALTER TABLE build_issue_events    ENABLE ROW LEVEL SECURITY;
ALTER TABLE build_reviews         ENABLE ROW LEVEL SECURITY;
ALTER TABLE creation_faqs         ENABLE ROW LEVEL SECURITY;
ALTER TABLE release_notifications ENABLE ROW LEVEL SECURITY;

-- Sessions, progress and notes are personal (staff included: aggregate stats come later, anonymised).
CREATE POLICY build_sessions_select ON build_sessions FOR SELECT TO lefa_app USING (user_id = app_user_id());
CREATE POLICY build_sessions_insert ON build_sessions FOR INSERT TO lefa_app
  WITH CHECK (user_id = app_user_id() AND status = 'not_started' AND superseded_by IS NULL
              AND EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = release_id AND r.status = 'published'));
CREATE POLICY build_sessions_update ON build_sessions FOR UPDATE TO lefa_app
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());

CREATE OR REPLACE FUNCTION own_session(sid uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM build_sessions s WHERE s.id = sid AND s.user_id = app_user_id())
$$;
CREATE POLICY build_progress_owner ON build_progress FOR ALL TO lefa_app USING (own_session(session_id)) WITH CHECK (own_session(session_id));
CREATE POLICY build_notes_owner ON build_notes FOR ALL TO lefa_app USING (own_session(session_id)) WITH CHECK (own_session(session_id));

-- Issues: reporter, the creation's owner and staff; resolved public reports of visible works for everyone.
CREATE OR REPLACE FUNCTION build_issue_party(iid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_is_staff() OR EXISTS (
    SELECT 1 FROM build_issues i JOIN creations c ON c.id = i.creation_id
     WHERE i.id = iid AND (i.reporter_id = app_user_id() OR c.owner_id = app_user_id()))
$$;
-- Row-level checks are written on the row's own columns: a function lookup cannot see a row
-- inserted by the same statement (INSERT … RETURNING would fail).
CREATE POLICY build_issues_select ON build_issues FOR SELECT TO lefa_app
  USING (reporter_id = app_user_id() OR app_is_staff()
         OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id())
         OR (visibility = 'public' AND status = 'resolved' AND NOT hidden
             AND EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.lifecycle_status = 'active')));
CREATE POLICY build_issues_insert ON build_issues FOR INSERT TO lefa_app
  WITH CHECK (reporter_id = app_user_id() AND status = 'open' AND NOT hidden AND escalated_at IS NULL AND creator_response IS NULL
              AND EXISTS (SELECT 1 FROM build_sessions s JOIN creation_releases r ON r.id = s.release_id
                           WHERE s.id = session_id AND s.user_id = app_user_id() AND s.release_id = build_issues.release_id
                             AND r.creation_id = build_issues.creation_id));
CREATE POLICY build_issues_update ON build_issues FOR UPDATE TO lefa_app
  USING (reporter_id = app_user_id() OR app_is_staff() OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()))
  WITH CHECK (reporter_id = app_user_id() OR app_is_staff() OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()));

CREATE POLICY build_issue_events_select ON build_issue_events FOR SELECT TO lefa_app USING (build_issue_party(issue_id));
CREATE POLICY build_issue_events_insert ON build_issue_events FOR INSERT TO lefa_app
  WITH CHECK (actor_id = app_user_id() AND build_issue_party(issue_id));

CREATE POLICY build_reviews_select ON build_reviews FOR SELECT TO lefa_app
  USING (user_id = app_user_id() OR app_is_staff()
         OR (visibility = 'public' AND state = 'visible'
             AND EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.lifecycle_status = 'active' AND c.visibility <> 'private')));
CREATE POLICY build_reviews_insert ON build_reviews FOR INSERT TO lefa_app
  WITH CHECK (user_id = app_user_id() AND state = 'visible');
CREATE POLICY build_reviews_update ON build_reviews FOR UPDATE TO lefa_app
  USING (user_id = app_user_id() OR app_is_staff()) WITH CHECK (user_id = app_user_id() OR app_is_staff());

CREATE POLICY creation_faqs_select ON creation_faqs FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id));
CREATE POLICY creation_faqs_write ON creation_faqs FOR ALL TO lefa_app
  USING (creation_writable(creation_id)) WITH CHECK (creation_writable(creation_id));

CREATE POLICY release_notifications_select ON release_notifications FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creation_releases r WHERE r.id = superseding_release_id));
CREATE POLICY release_notifications_insert ON release_notifications FOR INSERT TO lefa_app WITH CHECK (app_is_staff());
