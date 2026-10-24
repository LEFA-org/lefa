-- LEFA S1 — Community Core (PRD S1 §7): gallery, tags, likes/saves, comments, follows,
-- build log, notifications, Magazine Lite. Same model as S0: RLS for reads/writes, guard triggers
-- for state rules, SECURITY DEFINER only for system side effects (cover sync, notifications).

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------------------------------------------------------------- creations: S1 fields
ALTER TABLE creations DROP CONSTRAINT creations_category_check;
UPDATE creations SET category = CASE category
  WHEN 'building' THEN 'architecture'
  WHEN 'scene' THEN 'nature'
  WHEN 'technic' THEN 'other'
  ELSE category END;
ALTER TABLE creations ALTER COLUMN category SET DEFAULT 'other';
ALTER TABLE creations ADD CONSTRAINT creations_category_check
  CHECK (category IN ('architecture', 'mech', 'vehicle', 'nature', 'interior', 'character', 'other'));

-- archived: owner-hidden from search/feeds, direct access owner/staff only (COM-02).
ALTER TABLE creations DROP CONSTRAINT creations_lifecycle_status_check;
ALTER TABLE creations ADD CONSTRAINT creations_lifecycle_status_check
  CHECK (lifecycle_status IN ('draft', 'active', 'archived', 'restricted', 'removed'));

ALTER TABLE creations
  ADD COLUMN build_status text NOT NULL DEFAULT 'wip' CHECK (build_status IN ('wip', 'completed')),
  ADD COLUMN tagline text NOT NULL DEFAULT '' CHECK (char_length(tagline) <= 140),
  ADD COLUMN featured_at timestamptz;   -- manual curation ("추천"); staff only
CREATE INDEX creations_featured_idx ON creations (featured_at DESC)
  WHERE featured_at IS NOT NULL AND visibility = 'public' AND lifecycle_status = 'active';
CREATE INDEX creations_title_trgm_idx ON creations USING gin (title gin_trgm_ops);

-- ---------------------------------------------------------------- assets: S1 purposes + derivatives
ALTER TABLE assets DROP CONSTRAINT assets_purpose_check;
ALTER TABLE assets ADD CONSTRAINT assets_purpose_check
  CHECK (purpose IN ('avatar', 'cover', 'gallery', 'build_log', 'editorial', 'rights_evidence', 'attachment'));
ALTER TABLE assets
  ADD COLUMN width int,
  ADD COLUMN height int,
  ADD COLUMN variants text[] NOT NULL DEFAULT '{}';   -- e.g. {thumb,large} stored as <storage_key>.<variant>.webp

-- ---------------------------------------------------------------- gallery
CREATE TABLE creation_media (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creation_id  uuid NOT NULL REFERENCES creations(id) ON DELETE CASCADE,
  asset_id     uuid NOT NULL REFERENCES assets(id),
  sort_order   int NOT NULL DEFAULT 0,
  caption      text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 300),
  alt_text     text NOT NULL DEFAULT '' CHECK (char_length(alt_text) <= 300),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (creation_id, asset_id)
);
CREATE INDEX creation_media_order_idx ON creation_media (creation_id, sort_order);
CREATE INDEX creation_media_asset_idx ON creation_media (asset_id);

-- Cover = first gallery image. Kept denormalised on creations for cheap cards.
CREATE OR REPLACE FUNCTION creation_media_sync_cover() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cid uuid := coalesce(NEW.creation_id, OLD.creation_id);
BEGIN
  UPDATE creations c SET cover_asset_id = (
    SELECT m.asset_id FROM creation_media m WHERE m.creation_id = cid ORDER BY m.sort_order, m.created_at LIMIT 1)
  WHERE c.id = cid AND c.cover_asset_id IS DISTINCT FROM (
    SELECT m.asset_id FROM creation_media m WHERE m.creation_id = cid ORDER BY m.sort_order, m.created_at LIMIT 1);
  RETURN NULL;
END $$;
CREATE TRIGGER creation_media_sync_cover AFTER INSERT OR UPDATE OR DELETE ON creation_media
  FOR EACH ROW EXECUTE FUNCTION creation_media_sync_cover();

-- ---------------------------------------------------------------- tags
CREATE TABLE tags (
  id            serial PRIMARY KEY,
  -- Unicode-friendly (Korean tags): lowercase, no whitespace/punctuation except '-'; normalised in the API.
  slug          text NOT NULL UNIQUE CHECK (slug = lower(slug) AND slug ~ '^[^[:space:]/?#]+$' AND char_length(slug) BETWEEN 1 AND 40),
  display_name  text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 40),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tags_trgm_idx ON tags USING gin (display_name gin_trgm_ops);

CREATE TABLE creation_tags (
  creation_id  uuid NOT NULL REFERENCES creations(id) ON DELETE CASCADE,
  tag_id       int NOT NULL REFERENCES tags(id),
  PRIMARY KEY (creation_id, tag_id)
);
CREATE INDEX creation_tags_tag_idx ON creation_tags (tag_id);

-- ---------------------------------------------------------------- likes / saves / follows
CREATE TABLE creation_likes (
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  creation_id  uuid NOT NULL REFERENCES creations(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, creation_id)
);
CREATE INDEX creation_likes_creation_idx ON creation_likes (creation_id);

CREATE TABLE saved_creations (
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  creation_id  uuid NOT NULL REFERENCES creations(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, creation_id)
);

CREATE TABLE follows (
  follower_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  creator_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, creator_id),
  CHECK (follower_id <> creator_id)
);
CREATE INDEX follows_creator_idx ON follows (creator_id);

-- ---------------------------------------------------------------- comments
CREATE TABLE comments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creation_id  uuid NOT NULL REFERENCES creations(id) ON DELETE CASCADE,
  author_id    uuid NOT NULL REFERENCES users(id),
  parent_id    uuid REFERENCES comments(id) ON DELETE CASCADE,
  body         text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  -- visible | deleted (by author) | hidden (by creation owner) | held (moderation hold) | removed (moderator)
  state        text NOT NULL DEFAULT 'visible' CHECK (state IN ('visible', 'deleted', 'hidden', 'held', 'removed')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  edited_at    timestamptz
);
CREATE INDEX comments_creation_idx ON comments (creation_id, created_at);
CREATE INDEX comments_author_idx ON comments (author_id, created_at DESC);

CREATE OR REPLACE FUNCTION comments_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  parent comments;
  creation_owner uuid;
  t text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.parent_id IS NOT NULL THEN
      SELECT * INTO parent FROM comments WHERE id = NEW.parent_id;
      IF parent.creation_id <> NEW.creation_id THEN
        RAISE EXCEPTION 'reply must belong to the same creation' USING ERRCODE = 'check_violation';
      END IF;
      IF parent.parent_id IS NOT NULL THEN
        RAISE EXCEPTION 'replies are one level deep' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.creation_id <> OLD.creation_id OR NEW.author_id <> OLD.author_id OR NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
    RAISE EXCEPTION 'comment identity is immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.body <> OLD.body THEN
    IF OLD.state <> 'visible' THEN
      RAISE EXCEPTION 'only visible comments can be edited' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF app_is_request() AND OLD.author_id <> app_user_id() THEN
      RAISE EXCEPTION 'only the author can edit a comment' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.edited_at := now();
  END IF;

  IF NEW.state <> OLD.state AND app_is_request() AND NOT app_is_staff() THEN
    SELECT owner_id INTO creation_owner FROM creations WHERE id = NEW.creation_id;
    t := OLD.state || '>' || NEW.state;
    IF NOT (
      (t = 'visible>deleted' AND OLD.author_id = app_user_id())
      OR (t IN ('visible>hidden', 'hidden>visible') AND creation_owner = app_user_id())
    ) THEN
      RAISE EXCEPTION 'not allowed to change comment % -> %', OLD.state, NEW.state USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER comments_guard BEFORE INSERT OR UPDATE ON comments FOR EACH ROW EXECUTE FUNCTION comments_guard();

-- ---------------------------------------------------------------- build log
CREATE TABLE build_log_entries (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creation_id  uuid NOT NULL REFERENCES creations(id) ON DELETE CASCADE,
  release_id   uuid REFERENCES creation_releases(id) ON DELETE SET NULL,   -- revision_ref
  title        text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body         text NOT NULL DEFAULT '' CHECK (char_length(body) <= 5000),
  asset_id     uuid REFERENCES assets(id),
  happened_at  date NOT NULL DEFAULT current_date,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX build_log_creation_idx ON build_log_entries (creation_id, happened_at DESC);

-- ---------------------------------------------------------------- profiles: S1 fields
ALTER TABLE profiles
  ADD COLUMN links jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(links) = 'array' AND jsonb_array_length(links) <= 5),
  ADD COLUMN pinned_creation_id uuid REFERENCES creations(id) ON DELETE SET NULL;

-- No push by default (COM-07): in-app notifications only, each kind can be turned off.
ALTER TABLE users ADD COLUMN notification_prefs jsonb NOT NULL
  DEFAULT '{"follow_uploads": true, "comments": true, "follows": true}'::jsonb;

CREATE OR REPLACE VIEW public_profiles AS
  SELECT p.user_id, p.handle, u.display_name, p.bio, p.avatar_asset_id, p.links, p.pinned_creation_id
    FROM profiles p
    JOIN users u ON u.id = p.user_id
   WHERE u.deleted_at IS NULL;

-- ---------------------------------------------------------------- notifications
CREATE TABLE notifications (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('new_creation', 'comment', 'reply', 'new_follower')),
  actor_id     uuid REFERENCES users(id) ON DELETE CASCADE,
  creation_id  uuid REFERENCES creations(id) ON DELETE CASCADE,
  comment_id   uuid REFERENCES comments(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  read_at      timestamptz
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION notify_pref(uid uuid, pref text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((notification_prefs ->> pref)::boolean, true) FROM users WHERE id = uid
$$;

CREATE OR REPLACE FUNCTION comments_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  owner uuid;
  parent_author uuid;
BEGIN
  SELECT owner_id INTO owner FROM creations WHERE id = NEW.creation_id;
  IF NEW.parent_id IS NOT NULL THEN
    SELECT author_id INTO parent_author FROM comments WHERE id = NEW.parent_id;
    IF parent_author <> NEW.author_id AND notify_pref(parent_author, 'comments') THEN
      INSERT INTO notifications (user_id, kind, actor_id, creation_id, comment_id)
      VALUES (parent_author, 'reply', NEW.author_id, NEW.creation_id, NEW.id);
    END IF;
  END IF;
  IF owner <> NEW.author_id AND owner IS DISTINCT FROM parent_author AND notify_pref(owner, 'comments') THEN
    INSERT INTO notifications (user_id, kind, actor_id, creation_id, comment_id)
    VALUES (owner, 'comment', NEW.author_id, NEW.creation_id, NEW.id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER comments_notify AFTER INSERT ON comments FOR EACH ROW EXECUTE FUNCTION comments_notify();

CREATE OR REPLACE FUNCTION follows_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF notify_pref(NEW.creator_id, 'follows') THEN
    INSERT INTO notifications (user_id, kind, actor_id) VALUES (NEW.creator_id, 'new_follower', NEW.follower_id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER follows_notify AFTER INSERT ON follows FOR EACH ROW EXECUTE FUNCTION follows_notify();

-- First time a creation becomes publicly visible, followers get one in-app notification.
CREATE OR REPLACE FUNCTION creations_notify_followers() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.lifecycle_status = 'active' AND NEW.visibility = 'public'
     AND NOT (OLD.lifecycle_status = 'active' AND OLD.visibility = 'public')
     AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.kind = 'new_creation' AND n.creation_id = NEW.id) THEN
    INSERT INTO notifications (user_id, kind, actor_id, creation_id)
    SELECT f.follower_id, 'new_creation', NEW.owner_id, NEW.id
      FROM follows f WHERE f.creator_id = NEW.owner_id AND notify_pref(f.follower_id, 'follow_uploads');
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER creations_notify_followers AFTER UPDATE OF lifecycle_status, visibility ON creations
  FOR EACH ROW EXECUTE FUNCTION creations_notify_followers();

-- ---------------------------------------------------------------- Magazine Lite
CREATE TABLE editorial_articles (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  editor_id      uuid NOT NULL REFERENCES users(id),
  slug           text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
  title          text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  summary        text NOT NULL DEFAULT '' CHECK (char_length(summary) <= 500),
  body           text NOT NULL DEFAULT '' CHECK (char_length(body) <= 30000),   -- Markdown, raw HTML escaped on render
  hero_asset_id  uuid REFERENCES assets(id),
  state          text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'published', 'archived')),
  published_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER editorial_articles_touch BEFORE UPDATE ON editorial_articles FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE OR REPLACE FUNCTION editorial_articles_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.state = 'published' AND (TG_OP = 'INSERT' OR OLD.state <> 'published') AND NEW.published_at IS NULL THEN
    NEW.published_at := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER editorial_articles_guard BEFORE INSERT OR UPDATE ON editorial_articles
  FOR EACH ROW EXECUTE FUNCTION editorial_articles_guard();

CREATE TABLE editorial_creations (
  article_id   uuid NOT NULL REFERENCES editorial_articles(id) ON DELETE CASCADE,
  creation_id  uuid NOT NULL REFERENCES creations(id) ON DELETE CASCADE,
  sort_order   int NOT NULL DEFAULT 0,
  note         text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  PRIMARY KEY (article_id, creation_id)
);
CREATE INDEX editorial_creations_creation_idx ON editorial_creations (creation_id);

-- ---------------------------------------------------------------- moderation: new object types
ALTER TABLE moderation_cases DROP CONSTRAINT moderation_cases_object_type_check;
ALTER TABLE moderation_cases ADD CONSTRAINT moderation_cases_object_type_check
  CHECK (object_type IN ('creation', 'release', 'asset', 'profile', 'comment', 'build_log', 'editorial', 'other'));

-- ---------------------------------------------------------------- creations guard (S1 rules)
CREATE OR REPLACE FUNCTION creations_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  staff boolean := app_is_staff();
  t text;
  ok boolean;
BEGIN
  IF NEW.owner_id <> OLD.owner_id THEN
    RAISE EXCEPTION 'owner_id is immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.featured_at IS DISTINCT FROM OLD.featured_at AND app_is_request() AND NOT staff THEN
    RAISE EXCEPTION 'only moderators can feature creations' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.lifecycle_status <> OLD.lifecycle_status THEN
    t := OLD.lifecycle_status || '>' || NEW.lifecycle_status;
    ok := t IN ('draft>active', 'active>draft', 'active>archived', 'archived>active', 'draft>archived', 'archived>draft',
                'active>restricted', 'archived>restricted', 'restricted>active',
                'draft>removed', 'active>removed', 'archived>removed', 'restricted>removed', 'removed>active');
    IF NOT ok THEN
      RAISE EXCEPTION 'invalid_transition: creation % -> %', OLD.lifecycle_status, NEW.lifecycle_status;
    END IF;
    IF app_is_request() AND NOT staff
       AND t NOT IN ('draft>active', 'active>draft', 'active>archived', 'archived>active', 'draft>archived', 'archived>draft') THEN
      RAISE EXCEPTION 'only moderators can change lifecycle % -> %', OLD.lifecycle_status, NEW.lifecycle_status
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    -- COM-01: a draft may have no images, a published work must have a cover.
    IF NEW.lifecycle_status = 'active' AND app_is_request()
       AND NOT EXISTS (SELECT 1 FROM creation_media m WHERE m.creation_id = NEW.id) THEN
      RAISE EXCEPTION 'publishing requires at least one gallery image' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.lifecycle_status = 'active' AND NEW.published_at IS NULL THEN
      NEW.published_at := now();
    END IF;
    IF NEW.lifecycle_status <> 'active' THEN
      NEW.featured_at := NULL;
    END IF;
  END IF;

  IF app_is_request() AND NOT staff AND OLD.lifecycle_status IN ('restricted', 'removed') THEN
    RAISE EXCEPTION 'creation is under moderation hold' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END $$;

-- ---------------------------------------------------------------- RLS
GRANT SELECT, INSERT, UPDATE, DELETE ON creation_media, creation_tags, build_log_entries TO lefa_app;
GRANT SELECT, INSERT ON tags TO lefa_app;
GRANT SELECT, INSERT, DELETE ON creation_likes, saved_creations, follows TO lefa_app;
GRANT SELECT, INSERT, UPDATE ON comments TO lefa_app;
GRANT SELECT, UPDATE (read_at) ON notifications TO lefa_app;
GRANT UPDATE (notification_prefs) ON users TO lefa_app;
GRANT UPDATE (links, pinned_creation_id) ON profiles TO lefa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON editorial_articles, editorial_creations TO lefa_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO lefa_app;
GRANT SELECT ON public_profiles TO lefa_app;

ALTER TABLE creation_media      ENABLE ROW LEVEL SECURITY;
ALTER TABLE tags                ENABLE ROW LEVEL SECURITY;
ALTER TABLE creation_tags       ENABLE ROW LEVEL SECURITY;
ALTER TABLE creation_likes      ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_creations     ENABLE ROW LEVEL SECURITY;
ALTER TABLE follows             ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments            ENABLE ROW LEVEL SECURITY;
ALTER TABLE build_log_entries   ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications       ENABLE ROW LEVEL SECURITY;
ALTER TABLE editorial_articles  ENABLE ROW LEVEL SECURITY;
ALTER TABLE editorial_creations ENABLE ROW LEVEL SECURITY;

-- Child content of a creation is visible exactly when the creation is (creations RLS applies inside).
CREATE OR REPLACE FUNCTION creation_writable(cid uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT app_is_staff() OR EXISTS (
    SELECT 1 FROM creations c WHERE c.id = cid AND c.owner_id = app_user_id()
       AND c.lifecycle_status IN ('draft', 'active', 'archived'))
$$;

CREATE POLICY creation_media_select ON creation_media FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id));
CREATE POLICY creation_media_write ON creation_media FOR ALL TO lefa_app
  USING (creation_writable(creation_id))
  WITH CHECK (
    creation_writable(creation_id)
    AND EXISTS (SELECT 1 FROM assets a JOIN creations c ON c.id = creation_id
                 WHERE a.id = asset_id AND a.owner_id = c.owner_id AND a.type = 'image' AND a.status = 'ready')
  );

CREATE POLICY tags_select ON tags FOR SELECT TO lefa_app USING (true);
CREATE POLICY tags_insert ON tags FOR INSERT TO lefa_app WITH CHECK (app_user_id() IS NOT NULL);

CREATE POLICY creation_tags_select ON creation_tags FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id));
CREATE POLICY creation_tags_write ON creation_tags FOR ALL TO lefa_app
  USING (creation_writable(creation_id)) WITH CHECK (creation_writable(creation_id));

CREATE POLICY creation_likes_select ON creation_likes FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id));
CREATE POLICY creation_likes_insert ON creation_likes FOR INSERT TO lefa_app
  WITH CHECK (user_id = app_user_id() AND EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.lifecycle_status = 'active'));
CREATE POLICY creation_likes_delete ON creation_likes FOR DELETE TO lefa_app USING (user_id = app_user_id());

CREATE POLICY saved_select ON saved_creations FOR SELECT TO lefa_app USING (user_id = app_user_id());
CREATE POLICY saved_insert ON saved_creations FOR INSERT TO lefa_app
  WITH CHECK (user_id = app_user_id() AND EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.lifecycle_status = 'active'));
CREATE POLICY saved_delete ON saved_creations FOR DELETE TO lefa_app USING (user_id = app_user_id());

CREATE POLICY follows_select ON follows FOR SELECT TO lefa_app USING (true);
CREATE POLICY follows_insert ON follows FOR INSERT TO lefa_app WITH CHECK (follower_id = app_user_id());
CREATE POLICY follows_delete ON follows FOR DELETE TO lefa_app USING (follower_id = app_user_id());

CREATE POLICY comments_select ON comments FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id));
CREATE POLICY comments_insert ON comments FOR INSERT TO lefa_app
  WITH CHECK (author_id = app_user_id() AND state = 'visible' AND edited_at IS NULL
              AND EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.lifecycle_status = 'active'));
CREATE POLICY comments_update ON comments FOR UPDATE TO lefa_app
  USING (author_id = app_user_id() OR app_is_staff()
         OR EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id AND c.owner_id = app_user_id()))
  WITH CHECK (true);

CREATE POLICY build_log_select ON build_log_entries FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id));
CREATE POLICY build_log_write ON build_log_entries FOR ALL TO lefa_app
  USING (creation_writable(creation_id))
  WITH CHECK (
    creation_writable(creation_id)
    AND (asset_id IS NULL OR EXISTS (SELECT 1 FROM assets a JOIN creations c ON c.id = creation_id
                                      WHERE a.id = asset_id AND a.owner_id = c.owner_id AND a.type = 'image' AND a.status = 'ready'))
  );

CREATE POLICY notifications_select ON notifications FOR SELECT TO lefa_app USING (user_id = app_user_id());
CREATE POLICY notifications_update ON notifications FOR UPDATE TO lefa_app
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());

CREATE POLICY editorial_select ON editorial_articles FOR SELECT TO lefa_app
  USING (state = 'published' OR app_is_staff());
CREATE POLICY editorial_write ON editorial_articles FOR ALL TO lefa_app
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY editorial_creations_select ON editorial_creations FOR SELECT TO lefa_app
  USING (EXISTS (SELECT 1 FROM editorial_articles a WHERE a.id = article_id)
         AND EXISTS (SELECT 1 FROM creations c WHERE c.id = creation_id));
CREATE POLICY editorial_creations_write ON editorial_creations FOR ALL TO lefa_app
  USING (app_is_staff()) WITH CHECK (app_is_staff());
