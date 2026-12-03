// 설명서 오류 신고 (10-07): 로그인한 사람이 어느 버전의 어디(3D 단계 · PDF 쪽)가 틀렸는지 만든 사람에게 알린다.
// 운영 신고(lib/reports · moderation)와 다르다 — 규칙 위반이 아니라 설명서의 품질 문제라서 처리는 만든 사람이 하고, 운영은 보기만 한다
import { eq, sql } from 'drizzle-orm';
import { instructionReports, notifications, projects } from '@lefa/db';
import { visibleTarget } from '../access';
import { db } from '../db';
import { LIMITS, rateLimited } from '../limits';
import { creatorJson, toCreator } from '../queries/shared';
import { projectPublished } from '../visibility';
import type { CreatorRef } from '../view';
import { livePdfs } from './pdfs';
import { INSTRUCTION_REPORT_KINDS, INSTRUCTION_REPORT_STATUSES, MAX_PAGE_NUMBER, MAX_REPORT_NOTE, MAX_REPORT_TEXT, REPORT_NEXT, reportKindLabel, type InstructionReportKind, type InstructionReportStatus } from './kinds';

export type ReportInput = { projectId: string; /** 보고 있는 버전 번호 (없으면 현재 버전) */ version?: number | null; kind: string; step?: number | null; pdfPage?: number | null; body?: string };
export type ReportResult = { ok: true; id: string } | { ok: false; error: string; needLogin?: true };

const uuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const page = (n: unknown): number | null | 'bad' => (n === null || n === undefined || n === '' ? null : Number.isInteger(Number(n)) && Number(n) >= 1 && Number(n) <= MAX_PAGE_NUMBER ? Number(n) : 'bad');

/** 신고하기. 내 프로젝트는 안 되고, 볼 수 없는 프로젝트(비공개 · 숨김 · 차단)도 안 된다. 횟수 제한은 rate_hits */
export async function fileReport(reporterId: string, input: ReportInput): Promise<ReportResult> {
  if (!uuid(input.projectId)) return { ok: false, error: 'This isn’t available.' };
  if (!INSTRUCTION_REPORT_KINDS.some(([k]) => k === input.kind)) return { ok: false, error: 'Choose what’s wrong.' };
  const step = page(input.step), pdfPage = page(input.pdfPage);
  if (step === 'bad' || pdfPage === 'bad') return { ok: false, error: `Step and page numbers go from 1 to ${MAX_PAGE_NUMBER}.` };
  const body = (input.body ?? '').trim();
  if (body.length > MAX_REPORT_TEXT) return { ok: false, error: `Keep it under ${MAX_REPORT_TEXT.toLocaleString('en')} characters.` };
  if (input.kind === 'other' && !body) return { ok: false, error: 'Tell the creator what’s wrong.' };
  if (!body && step === null && pdfPage === null) return { ok: false, error: 'Say where it is (a step or page) or describe it.' };

  const target = await visibleTarget(reporterId, 'project', input.projectId);
  if (!target) return { ok: false, error: 'This isn’t available.' };
  if (target.ownerId === reporterId) return { ok: false, error: 'This is your own project — fix it in Studio.' };

  // 어느 버전: 보고 있던 버전(남에게 공개된 것) · 없으면 현재 버전 · 모델이 없는 프로젝트는 없음
  const [rv] = await db.execute(sql`select rv.id, rv.number from revisions rv join projects pr on pr.id = rv.project_id
    where rv.project_id = ${input.projectId} and rv.status = 'ready' and rv.published_at is not null
      and ${input.version ? sql`rv.number = ${input.version}` : sql`rv.id = pr.current_revision_id`}`) as unknown as { id: string; number: number }[];
  if (input.version && !rv) return { ok: false, error: 'That version isn’t available.' };
  // 쪽 번호는 그때 남에게 보이던 그 버전의 PDF 기준이다
  const pdf = pdfPage !== null ? (await livePdfs(input.projectId, reporterId)).find((r) => r.number === (rv?.number ?? null)) : undefined;
  if (pdfPage !== null && !pdf) return { ok: false, error: 'There is no PDF for this version to point at.' };

  const [dup] = await db.execute(sql`select 1 from instruction_reports where reporter_id = ${reporterId} and project_id = ${input.projectId} and revision_id is not distinct from ${rv?.id ?? null}
    and kind = ${input.kind} and step is not distinct from ${step} and pdf_page is not distinct from ${pdfPage} and status in ('open', 'acknowledged')`) as unknown as unknown[];
  if (dup) return { ok: false, error: 'You already reported this — the creator hasn’t closed it yet.' };

  if (await rateLimited(`instr-report:${reporterId}`, ...LIMITS.instructionReportsPerUser) || await rateLimited(`instr-report:${reporterId}:${input.projectId}`, ...LIMITS.instructionReportsPerProject))
    return { ok: false, error: 'You’re reporting a lot — wait a little and try again.' };

  const [row] = await db.insert(instructionReports).values({ projectId: input.projectId, revisionId: rv?.id ?? null, reporterId, kind: input.kind as InstructionReportKind, step, pdfPage,
    pdfMediaId: pdf ? await pdfMediaId(input.projectId, rv?.id ?? null) : null, body }).returning({ id: instructionReports.id });
  await db.insert(notifications).values({ userId: target.ownerId, kind: 'instructions_report', actorId: reporterId, targetKind: 'project', targetId: input.projectId,
    data: { excerpt: body.slice(0, 140) || undefined, revisionId: rv?.id, guide: { reportId: row!.id, reportKind: input.kind, step, pdfPage, revision: rv?.number ?? null } } });
  return { ok: true, id: row!.id };
}

async function pdfMediaId(projectId: string, revisionId: string | null): Promise<string | null> {
  const [r] = await db.execute(sql`select case when ${projectPublished()} then ip.published_media_id else ip.media_id end as id from instruction_pdfs ip join projects pr on pr.id = ip.project_id
    where ip.project_id = ${projectId} and ip.revision_id is not distinct from ${revisionId}`) as unknown as { id: string | null }[];
  return r?.id ?? null;
}

/** 만든 사람이 상태를 바꾸고 말을 남긴다. 상태가 바뀌면 신고한 사람에게 알린다 */
export async function handleReport(ownerId: string, reportId: string, status: string, note: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!uuid(reportId)) return { ok: false, error: 'This report is gone.' };
  if (!INSTRUCTION_REPORT_STATUSES.includes(status as InstructionReportStatus)) return { ok: false, error: 'Choose a status.' };
  const text = note.trim();
  if (text.length > MAX_REPORT_NOTE) return { ok: false, error: `Keep the note under ${MAX_REPORT_NOTE} characters.` };
  const [r] = await db.select({ rep: instructionReports, owner: projects.ownerId, num: sql<number | null>`(select number from revisions where id = ${instructionReports.revisionId})` })
    .from(instructionReports).innerJoin(projects, eq(projects.id, instructionReports.projectId)).where(eq(instructionReports.id, reportId));
  if (!r || r.owner !== ownerId) return { ok: false, error: 'This report is gone.' };
  const next = status as InstructionReportStatus, was = r.rep.status;
  if (next !== was && !REPORT_NEXT[was].includes(next)) return { ok: false, error: `A ${was} report can’t go to ${next}.` };
  if (next === 'declined' && !text && !r.rep.creatorNote) return { ok: false, error: 'Say why you’re not changing it — the person who reported it sees this.' };
  const noteNow = text || (next === was ? '' : r.rep.creatorNote);
  await db.update(instructionReports).set({ status: next, creatorNote: next === 'open' ? r.rep.creatorNote : noteNow, handledAt: next === 'open' ? null : new Date(), updatedAt: new Date() }).where(eq(instructionReports.id, reportId));
  if (next !== was || (text && text !== r.rep.creatorNote))
    await db.insert(notifications).values({ userId: r.rep.reporterId, kind: 'instructions_report_update', actorId: ownerId, targetKind: 'project', targetId: r.rep.projectId,
      data: { excerpt: noteNow.slice(0, 140) || undefined, revisionId: r.rep.revisionId ?? undefined, guide: { reportId, reportKind: r.rep.kind, step: r.rep.step, pdfPage: r.rep.pdfPage, revision: r.num, status: next, note: noteNow.slice(0, 140) } } });
  return { ok: true };
}

export type ReportRow = {
  id: string; projectId: string; projectTitle: string; revision: number | null; isCurrent: boolean; kind: string; kindLabel: string; step: number | null; pdfPage: number | null; body: string;
  status: InstructionReportStatus; creatorNote: string; reporter: CreatorRef; createdAt: string; handledAt: string | null;
};
type Raw = Record<string, unknown>;
const toRow = (r: Raw): ReportRow => ({
  id: r.id as string, projectId: r.project_id as string, projectTitle: r.title as string, revision: (r.number as number | null) ?? null, isCurrent: !!r.is_current, kind: r.kind as string, kindLabel: reportKindLabel(r.kind as string),
  step: (r.step as number | null) ?? null, pdfPage: (r.pdf_page as number | null) ?? null, body: r.body as string, status: r.status as InstructionReportStatus, creatorNote: r.creator_note as string,
  reporter: toCreator(r.reporter as Parameters<typeof toCreator>[0]), createdAt: new Date(r.created_at as string).toISOString(), handledAt: r.handled_at ? new Date(r.handled_at as string).toISOString() : null,
});
const SELECT = sql`select ir.id, ir.project_id, pr.title, rv.number, (rv.id is not null and rv.id = pr.current_revision_id) as is_current, ir.kind::text as kind, ir.step, ir.pdf_page, ir.body, ir.status::text as status,
    ir.creator_note, ir.created_at, ir.handled_at, ${creatorJson(sql`ir.reporter_id`)} as reporter
  from instruction_reports ir join projects pr on pr.id = ir.project_id left join revisions rv on rv.id = ir.revision_id`;

/** 만든 사람의 목록 (Studio): 상태 · 프로젝트로 거른다. 열린 것부터 */
export async function ownerReports(ownerId: string, f: { status?: string; projectId?: string } = {}): Promise<ReportRow[]> {
  const rows = await db.execute(sql`${SELECT} where pr.owner_id = ${ownerId}
    ${INSTRUCTION_REPORT_STATUSES.includes(f.status as InstructionReportStatus) ? sql`and ir.status = ${f.status}` : sql``}
    ${f.projectId && uuid(f.projectId) ? sql`and ir.project_id = ${f.projectId}` : sql``}
    order by (ir.status = 'open') desc, ir.created_at desc limit 200`) as unknown as Raw[];
  return rows.map(toRow);
}
export async function ownerReportCounts(ownerId: string): Promise<Record<InstructionReportStatus, number>> {
  const rows = await db.execute(sql`select ir.status::text as s, count(*)::int as n from instruction_reports ir join projects pr on pr.id = ir.project_id where pr.owner_id = ${ownerId} group by ir.status`) as unknown as { s: InstructionReportStatus; n: number }[];
  const out = { open: 0, acknowledged: 0, fixed: 0, declined: 0 };
  for (const r of rows) out[r.s] = r.n;
  return out;
}

/** 이 프로젝트에 내가 낸 신고와 처리 상태 (프로젝트 페이지) */
export async function myReports(viewerId: string, projectId: string): Promise<ReportRow[]> {
  const rows = await db.execute(sql`${SELECT} where ir.reporter_id = ${viewerId} and ir.project_id = ${projectId} order by ir.created_at desc limit 20`) as unknown as Raw[];
  return rows.map(toRow);
}

/** 운영 화면 (Ops › Reports): 모든 설명서 신고를 보기만 한다 */
export async function opsReports(status?: string): Promise<{ rows: (ReportRow & { owner: CreatorRef })[]; counts: Record<InstructionReportStatus | 'all', number> }> {
  const rows = await db.execute(sql`select * from (${SELECT}) x ${INSTRUCTION_REPORT_STATUSES.includes(status as InstructionReportStatus) ? sql`where x.status = ${status}` : sql``} order by x.created_at desc limit 100`) as unknown as Raw[];
  const owners = new Map<string, CreatorRef>();
  const out: (ReportRow & { owner: CreatorRef })[] = [];
  for (const r of rows) {
    const row = toRow(r);
    if (!owners.has(row.projectId)) {
      const [o] = await db.execute(sql`select ${creatorJson(sql`pr.owner_id`)} as owner from projects pr where pr.id = ${row.projectId}`) as unknown as { owner: Parameters<typeof toCreator>[0] }[];
      owners.set(row.projectId, toCreator(o!.owner));
    }
    out.push({ ...row, owner: owners.get(row.projectId)! });
  }
  const c = await db.execute(sql`select status::text as s, count(*)::int as n from instruction_reports group by status`) as unknown as { s: InstructionReportStatus; n: number }[];
  const counts = { open: 0, acknowledged: 0, fixed: 0, declined: 0, all: 0 };
  for (const r of c) { counts[r.s] = r.n; counts.all += r.n; }
  return { rows: out, counts };
}
