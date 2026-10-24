-- LEFA S0 — row level security (PRD §7, §9: permissions are checked on the server/DB, never by hiding UI).
--
-- Two database paths, mirroring Supabase's service-role vs authenticated split:
--   * request path: API opens a transaction, `SET LOCAL ROLE lefa_app` and sets app.user_id / app.roles.
--     lefa_app is NOLOGIN, not the table owner, and every table below has RLS enabled → policies apply.
--   * service path: owner connection (migrations, auth/session bookkeeping, guest report tracking,
--     failure audit logs). Only server code holds it; never exposed to clients.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lefa_app') THEN
    CREATE ROLE lefa_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END $$;
GRANT lefa_app TO CURRENT_USER;

GRANT USAGE ON SCHEMA public TO lefa_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO lefa_app;

GRANT SELECT                 ON users, user_roles, profiles TO lefa_app;
GRANT UPDATE (display_name)  ON users TO lefa_app;
GRANT UPDATE (bio, avatar_asset_id) ON profiles TO lefa_app;
GRANT SELECT, INSERT, UPDATE ON creations, assets, rights_records, moderation_cases TO lefa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON creation_releases TO lefa_app;
GRANT SELECT, INSERT         ON audit_events TO lefa_app;
-- sessions / user_credentials: no grants at all — service path only.

ALTER TABLE users             ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_credentials  ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions          ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles        ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE assets            ENABLE ROW LEVEL SECURITY;
ALTER TABLE creations         ENABLE ROW LEVEL SECURITY;
ALTER TABLE creation_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE rights_records    ENABLE ROW LEVEL SECURITY;
ALTER TABLE moderation_cases  ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events      ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------- identity
CREATE POLICY users_select ON users FOR SELECT TO lefa_app
  USING (id = app_user_id() OR app_is_staff());
CREATE POLICY users_update ON users FOR UPDATE TO lefa_app
  USING (id = app_user_id()) WITH CHECK (id = app_user_id());

CREATE POLICY user_roles_select ON user_roles FOR SELECT TO lefa_app
  USING (user_id = app_user_id() OR app_is_staff());

CREATE POLICY profiles_select ON profiles FOR SELECT TO lefa_app USING (true);
CREATE POLICY profiles_update ON profiles FOR UPDATE TO lefa_app
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());

-- ---------------------------------------------------------------- assets
CREATE POLICY assets_select ON assets FOR SELECT TO lefa_app
  USING (owner_id = app_user_id() OR app_is_staff() OR (visibility = 'public' AND status = 'ready'));
CREATE POLICY assets_insert ON assets FOR INSERT TO lefa_app
  WITH CHECK (owner_id = app_user_id() AND status = 'pending_upload');
CREATE POLICY assets_update ON assets FOR UPDATE TO lefa_app
  USING (owner_id = app_user_id() OR app_is_staff())
  WITH CHECK (owner_id = app_user_id() OR app_is_staff());

-- ---------------------------------------------------------------- creations
CREATE POLICY creations_select ON creations FOR SELECT TO lefa_app
  USING (
    owner_id = app_user_id()
    OR app_is_staff()
    OR (visibility IN ('public', 'unlisted') AND lifecycle_status = 'active')
  );
CREATE POLICY creations_insert ON creations FOR INSERT TO lefa_app
  WITH CHECK (
    owner_id = app_user_id() AND app_has_role('creator')
    AND lifecycle_status = 'draft' AND sale_mode = 'none'
  );
CREATE POLICY creations_update ON creations FOR UPDATE TO lefa_app
  USING (owner_id = app_user_id() OR app_is_staff())
  WITH CHECK (owner_id = app_user_id() OR app_is_staff());

-- ---------------------------------------------------------------- releases
CREATE POLICY creation_releases_select ON creation_releases FOR SELECT TO lefa_app
  USING (
    app_is_staff()
    OR EXISTS (
      SELECT 1 FROM creations c WHERE c.id = creation_id AND (
        c.owner_id = app_user_id()
        OR (creation_releases.status = 'published' AND c.lifecycle_status = 'active' AND c.visibility <> 'private')
      )
    )
  );
CREATE POLICY creation_releases_write ON creation_releases FOR ALL TO lefa_app
  USING (
    app_is_staff()
    OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()
               AND c.lifecycle_status IN ('draft', 'active'))
  )
  WITH CHECK (
    app_is_staff()
    OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()
               AND c.lifecycle_status IN ('draft', 'active'))
  );

-- ---------------------------------------------------------------- rights
-- Evidence and declarations are visible only to the creation owner and staff (open decision §12:
-- finer evidence access tiers, e.g. legal-only).
CREATE POLICY rights_records_select ON rights_records FOR SELECT TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()));
CREATE POLICY rights_records_insert ON rights_records FOR INSERT TO lefa_app
  WITH CHECK (
    created_by = app_user_id()
    AND EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id())
  );
CREATE POLICY rights_records_update ON rights_records FOR UPDATE TO lefa_app
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()))
  WITH CHECK (app_is_staff() OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()));

-- ---------------------------------------------------------------- moderation
CREATE POLICY moderation_cases_select ON moderation_cases FOR SELECT TO lefa_app
  USING (app_is_staff() OR reporter_id = app_user_id());
CREATE POLICY moderation_cases_insert ON moderation_cases FOR INSERT TO lefa_app
  WITH CHECK (reporter_id IS NOT DISTINCT FROM app_user_id() AND status = 'open' AND reviewer_id IS NULL
              AND decision_note IS NULL AND respondent_statement IS NULL);
CREATE POLICY moderation_cases_update ON moderation_cases FOR UPDATE TO lefa_app
  USING (app_is_staff()) WITH CHECK (app_is_staff());

-- ---------------------------------------------------------------- audit
CREATE POLICY audit_events_select ON audit_events FOR SELECT TO lefa_app USING (app_is_staff());
CREATE POLICY audit_events_insert ON audit_events FOR INSERT TO lefa_app
  WITH CHECK (actor_id IS NOT DISTINCT FROM app_user_id());
