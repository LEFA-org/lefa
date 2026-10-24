import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, parse, requireUser } from '../app.js';
import { audit } from '../audit.js';
import { DUMMY_HASH, hashPassword, verifyPassword } from '../auth/password.js';
import { createSession, revokeSession, SESSION_COOKIE, SESSION_TTL_DAYS } from '../auth/session.js';
import { conflict, HttpError, unauthorized } from '../errors.js';

const SignupBody = z.object({
  email: z.email().max(254),
  password: z.string().min(10, '비밀번호는 10자 이상이어야 합니다.').max(200),
  displayName: z.string().trim().min(1).max(60),
  handle: z.string().regex(/^[a-z0-9_]{3,30}$/, '영문 소문자/숫자/밑줄 3~30자'),
});
const LoginBody = z.object({ email: z.email(), password: z.string().min(1).max(200) });
const ProfileBody = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  bio: z.string().max(500).optional(),
  avatarAssetId: z.uuid().nullable().optional(),
});

const authLimit = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };

export async function authRoutes(app: FastifyInstance, { db, config }: AppContext) {
  const setCookie = (reply: import('fastify').FastifyReply, token: string) =>
    reply.setCookie(SESSION_COOKIE, token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: config.cookieSecure,
      maxAge: SESSION_TTL_DAYS * 86400,
    });

  async function loadMe(userId: string) {
    return db.asActor({ userId, roles: [] }, async (tx) => {
      const { rows } = await tx.query(
        `SELECT u.id, u.email, u.display_name, p.handle, p.bio, p.avatar_asset_id,
                coalesce((SELECT array_agg(role ORDER BY role) FROM user_roles r WHERE r.user_id = u.id), '{}') AS roles
           FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`,
        [userId],
      );
      const r = rows[0];
      if (!r) throw unauthorized();
      return {
        user: { id: r.id, email: r.email, displayName: r.display_name },
        profile: { handle: r.handle, bio: r.bio, avatarAssetId: r.avatar_asset_id },
        roles: r.roles as string[],
      };
    });
  }

  app.post('/auth/signup', authLimit, async (req, reply) => {
    const body = parse(SignupBody, req.body);
    const passwordHash = await hashPassword(body.password);
    const userId = await db.asService(async (tx) => {
      const taken = await tx.query(
        'SELECT (SELECT 1 FROM users WHERE lower(email) = lower($1)) AS email, (SELECT 1 FROM profiles WHERE handle = $2) AS handle',
        [body.email, body.handle],
      );
      if (taken.rows[0].email) throw conflict('이미 가입된 이메일입니다.');
      if (taken.rows[0].handle) throw conflict('이미 사용 중인 핸들입니다.');
      const { rows } = await tx.query<{ id: string }>(
        'INSERT INTO users (email, display_name) VALUES ($1, $2) RETURNING id',
        [body.email, body.displayName],
      );
      const id = rows[0]!.id;
      await tx.query('INSERT INTO user_credentials (user_id, password_hash) VALUES ($1, $2)', [id, passwordHash]);
      await tx.query('INSERT INTO profiles (user_id, handle) VALUES ($1, $2)', [id, body.handle]);
      await tx.query("INSERT INTO user_roles (user_id, role) VALUES ($1, 'user')", [id]);
      await audit(tx, { actorId: id, action: 'user.signed_up', objectType: 'user', objectId: id });
      return id;
    });
    const session = await createSession(db, userId, { ip: req.ip, userAgent: req.headers['user-agent'] });
    setCookie(reply, session.token);
    return reply.status(201).send(await loadMe(userId));
  });

  app.post('/auth/login', authLimit, async (req, reply) => {
    const body = parse(LoginBody, req.body);
    const row = await db.asService(async (tx) => {
      const { rows } = await tx.query<{ id: string; password_hash: string }>(
        `SELECT u.id, c.password_hash FROM users u JOIN user_credentials c ON c.user_id = u.id
          WHERE lower(u.email) = lower($1) AND u.deleted_at IS NULL`,
        [body.email],
      );
      return rows[0];
    });
    const ok = await verifyPassword(body.password, row?.password_hash ?? DUMMY_HASH);
    if (!row || !ok) {
      await db.asService((tx) =>
        audit(tx, { actorId: row?.id ?? null, action: 'auth.login_failed', objectType: 'user', objectId: row?.id, metadata: { ip: req.ip } }),
      );
      throw new HttpError(401, 'invalid_credentials', '이메일 또는 비밀번호가 올바르지 않습니다.');
    }
    const session = await createSession(db, row.id, { ip: req.ip, userAgent: req.headers['user-agent'] });
    setCookie(reply, session.token);
    return loadMe(row.id);
  });

  app.post('/auth/logout', async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) await revokeSession(db, token);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/me', async (req) => loadMe(requireUser(req).userId));

  // Creator onboarding is self-serve in S0. Application criteria are an open decision (PRD §12).
  app.post('/me/creator', async (req) => {
    const actor = requireUser(req);
    await db.asService(async (tx) => {
      const { rowCount } = await tx.query(
        "INSERT INTO user_roles (user_id, role, granted_by) VALUES ($1, 'creator', $1) ON CONFLICT DO NOTHING",
        [actor.userId],
      );
      if (rowCount) await audit(tx, { actorId: actor.userId, action: 'role.granted', objectType: 'user', objectId: actor.userId, metadata: { role: 'creator', via: 'self_serve' } });
    });
    return loadMe(actor.userId);
  });

  app.patch('/me/profile', async (req) => {
    const actor = requireUser(req);
    const body = parse(ProfileBody, req.body);
    await db.asActor(actor, async (tx) => {
      if (body.displayName !== undefined) {
        await tx.query('UPDATE users SET display_name = $2 WHERE id = $1', [actor.userId, body.displayName]);
      }
      if (body.avatarAssetId) {
        const { rows } = await tx.query(
          "SELECT 1 FROM assets WHERE id = $1 AND owner_id = $2 AND status = 'ready' AND type = 'image' AND visibility = 'public'",
          [body.avatarAssetId, actor.userId],
        );
        if (!rows[0]) throw new HttpError(422, 'invalid_asset', '공개 이미지만 아바타로 쓸 수 있습니다.');
      }
      if (body.bio !== undefined || body.avatarAssetId !== undefined) {
        await tx.query(
          `UPDATE profiles SET bio = coalesce($2, bio),
                  avatar_asset_id = CASE WHEN $3::boolean THEN $4::uuid ELSE avatar_asset_id END
            WHERE user_id = $1`,
          [actor.userId, body.bio ?? null, body.avatarAssetId !== undefined, body.avatarAssetId ?? null],
        );
      }
      await audit(tx, { actorId: actor.userId, action: 'profile.updated', objectType: 'user', objectId: actor.userId, metadata: { fields: Object.keys(body) } });
    });
    return loadMe(actor.userId);
  });
}
