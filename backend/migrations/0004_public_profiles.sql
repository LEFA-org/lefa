-- Public creator identity. `users` is self/staff-only under RLS; this view exposes only the
-- non-sensitive columns (never email) and runs with owner privileges so guests can resolve authors.
CREATE VIEW public_profiles AS
  SELECT p.user_id, p.handle, u.display_name, p.bio, p.avatar_asset_id
    FROM profiles p
    JOIN users u ON u.id = p.user_id
   WHERE u.deleted_at IS NULL;

GRANT SELECT ON public_profiles TO lefa_app;
