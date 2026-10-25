import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, parse, requireUser } from '../app.js';
import { audit } from '../audit.js';
import { badRequest, HttpError, notFound } from '../errors.js';

const HIGH_PRIORITY = new Set(['copyright', 'trademark', 'privacy', 'safety']);

const ReportBody = z
  .object({
    objectType: z.enum(['creation', 'release', 'asset', 'profile', 'comment', 'build_log', 'editorial', 'build_issue', 'build_review', 'other']),
    objectId: z.uuid().optional(),
    objectUrl: z.string().trim().max(500).optional(),
    reason: z.enum(['copyright', 'trademark', 'privacy', 'inappropriate', 'spam', 'safety', 'other']),
    details: z.string().trim().min(10, '10자 이상 적어 주세요.').max(5000),
    reporterEmail: z.email().max(254).optional(),
    reporterName: z.string().trim().max(100).optional(),
  })
  .refine((b) => b.objectId || b.objectUrl, { message: '신고 대상(ID 또는 URL)이 필요합니다.', path: ['objectId'] });
const TrackQuery = z.object({ code: z.string().trim().min(8).max(64) });
const StatementBody = z.object({ statement: z.string().trim().min(10).max(5000) });
const IdParam = z.object({ id: z.uuid() });

const hashCode = (code: string) => createHash('sha256').update(code.toUpperCase()).digest('hex');

/** Public-facing status wording (internal notes are never exposed to reporters). */
export const CASE_STATUS_LABEL: Record<string, string> = {
  open: '접수됨',
  in_review: '검토 중',
  temporary_action: '임시 조치 중',
  awaiting_response: '당사자 소명 대기',
  resolved_restored: '처리 완료 (복원)',
  resolved_removed: '처리 완료 (삭제)',
  dismissed: '처리 완료 (조치 없음)',
};

const OBJECT_TABLE: Record<string, string> = {
  creation: 'creations', release: 'creation_releases', asset: 'assets', profile: 'profiles',
  comment: 'comments', build_log: 'build_log_entries', editorial: 'editorial_articles',
  build_issue: 'build_issues', build_review: 'build_reviews',
};

export async function reportRoutes(app: FastifyInstance, { db }: AppContext) {
  // Anyone (including rights holders without an account) can file a report.
  app.post('/reports', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = parse(ReportBody, req.body);
    const reporterId = req.actor.userId;
    if (!reporterId && !body.reporterEmail) throw badRequest('비회원 신고는 연락받을 이메일이 필요합니다.');

    // The reporter must be able to see what they report (prevents probing hidden IDs).
    if (body.objectId && body.objectType !== 'other') {
      const table = OBJECT_TABLE[body.objectType]!;
      const idCol = body.objectType === 'profile' ? 'user_id' : 'id';
      const visible = await db.asActor(req.actor, async (tx) =>
        (await tx.query(`SELECT 1 FROM ${table} WHERE ${idCol} = $1`, [body.objectId])).rows[0],
      );
      if (!visible) throw notFound('신고 대상을 찾을 수 없습니다.');
    }

    const trackingCode = randomBytes(8).toString('hex').toUpperCase();
    // Service path: guests cannot read back their own row under RLS, and the tracking code hash
    // must be written regardless. Fields are fully server-controlled here.
    const created = await db.asService(async (tx) => {
      const { rows } = await tx.query(
        `INSERT INTO moderation_cases (object_type, object_id, object_url, reason, details, priority,
                                       reporter_id, reporter_email, reporter_name, tracking_code_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id, case_number, status, created_at`,
        [body.objectType, body.objectId ?? null, body.objectUrl ?? null, body.reason, body.details,
         HIGH_PRIORITY.has(body.reason) ? 'high' : 'normal', reporterId, body.reporterEmail ?? null,
         body.reporterName ?? null, hashCode(trackingCode)],
      );
      const c = rows[0];
      await audit(tx, { actorId: reporterId, action: 'report.created', objectType: 'moderation_case', objectId: c.id, metadata: { reason: body.reason, target: { type: body.objectType, id: body.objectId ?? null } } });
      return c;
    });
    return reply.status(201).send({
      id: created.id, caseNumber: created.case_number, trackingCode,
      status: created.status, statusLabel: CASE_STATUS_LABEL[created.status], createdAt: created.created_at,
    });
  });

  app.get('/reports/mine', async (req) => {
    const actor = requireUser(req);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT id, case_number, object_type, object_id, object_url, reason, status, created_at, updated_at, resolved_at
           FROM moderation_cases WHERE reporter_id = $1 ORDER BY created_at DESC`,
        [actor.userId],
      );
      return { items: rows.map((r) => ({ ...camel(r), statusLabel: CASE_STATUS_LABEL[r.status] })) };
    });
  });

  app.get('/reports/track', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const { code } = parse(TrackQuery, req.query);
    const r = await db.asService(async (tx) =>
      (await tx.query(
        'SELECT case_number, reason, status, created_at, updated_at, resolved_at FROM moderation_cases WHERE tracking_code_hash = $1',
        [hashCode(code)],
      )).rows[0],
    );
    if (!r) throw notFound('해당 접수번호를 찾을 수 없습니다.');
    return { ...camel(r), statusLabel: CASE_STATUS_LABEL[r.status] };
  });

  // ---------------------------------------------------------- respondent side (당사자 소명)
  // Cases about the caller's own content, without reporter identity.
  const OWNED_CASES = `
    SELECT mc.id, mc.case_number, mc.object_type, mc.object_id, mc.reason, mc.details, mc.status,
           mc.respondent_statement, mc.respondent_submitted_at, mc.created_at, mc.updated_at, mc.resolved_at
      FROM moderation_cases mc
     WHERE (mc.object_type = 'creation' AND EXISTS (SELECT 1 FROM creations c WHERE c.id = mc.object_id AND c.owner_id = $1))
        OR (mc.object_type = 'release' AND EXISTS (SELECT 1 FROM creation_releases r JOIN creations c ON c.id = r.creation_id
                                                    WHERE r.id = mc.object_id AND c.owner_id = $1))
        OR (mc.object_type = 'asset' AND EXISTS (SELECT 1 FROM assets a WHERE a.id = mc.object_id AND a.owner_id = $1))
        OR (mc.object_type = 'profile' AND mc.object_id = $1)
        OR (mc.object_type = 'comment' AND EXISTS (SELECT 1 FROM comments cm WHERE cm.id = mc.object_id AND cm.author_id = $1))
        OR (mc.object_type = 'build_log' AND EXISTS (SELECT 1 FROM build_log_entries b JOIN creations c ON c.id = b.creation_id
                                                      WHERE b.id = mc.object_id AND c.owner_id = $1))
        OR (mc.object_type = 'build_review' AND EXISTS (SELECT 1 FROM build_reviews v WHERE v.id = mc.object_id AND v.user_id = $1))`;

  app.get('/studio/cases', async (req) => {
    const actor = requireUser(req);
    // Only cases that reached a stage involving the owner are shown.
    const rows = await db.asService(async (tx) =>
      (await tx.query(`SELECT * FROM (${OWNED_CASES}) x WHERE status NOT IN ('open', 'in_review', 'dismissed') ORDER BY created_at DESC`, [actor.userId])).rows,
    );
    return { items: rows.map((r) => ({ ...camel(r), statusLabel: CASE_STATUS_LABEL[r.status] })) };
  });

  app.post('/studio/cases/:id/statement', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const { statement } = parse(StatementBody, req.body);
    return db.asService(async (tx) => {
      const c = (await tx.query(`SELECT * FROM (${OWNED_CASES}) x WHERE id = $2`, [actor.userId, id])).rows[0];
      if (!c) throw notFound();
      if (!['temporary_action', 'awaiting_response'].includes(c.status)) {
        throw new HttpError(409, 'not_accepting_statements', '현재 소명을 받을 수 없는 단계입니다.');
      }
      await tx.query(
        'UPDATE moderation_cases SET respondent_statement = $2, respondent_submitted_at = now() WHERE id = $1',
        [id, statement],
      );
      await audit(tx, { actorId: actor.userId, action: 'report.statement_submitted', objectType: 'moderation_case', objectId: id });
      return { ok: true };
    });
  });
}

export function camel(r: Record<string, any>): Record<string, any> {
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()), v]));
}
