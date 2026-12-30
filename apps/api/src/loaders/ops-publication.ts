import { eq, sql } from 'drizzle-orm';
import { publications } from '@lefa/db';
import { requireStaff } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { isUuidLike, publicFileUrl, publicModelBase, snapshotView, type CreatorSnapshot, type WorkSnapshot } from '@api/lib/publication';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

type Event = { at: string; kind: 'sent' | 'approved' | 'rejected' | 'cancelled' | 'withdrawn' | 'taken_down' | 'external_done'; version: number; who: string | null; reason: string | null };

// Ops › Publications 한 건 — staff만. 동의 항목 · 대상 버전 · 방문자가 볼 모습(얼린 그대로) · 같은 대상의 이력
export async function load({ params }: LoadArgs) {
  await requireStaff();
  if (!isUuidLike(params.id)) notFound();
  const [row] = await db.select().from(publications).where(eq(publications.id, params.id!));
  if (!row) notFound();
  const r = row!;
  const [owner] = await db.execute(sql`select handle, display_name as name from profiles where user_id = ${r.ownerId}`) as unknown as { handle: string | null; name: string }[];
  const work = r.targetKind === 'work' ? r.snapshot as unknown as WorkSnapshot : null;
  const creator = r.targetKind === 'creator' ? r.snapshot as unknown as CreatorSnapshot : null;
  // 같은 대상의 모든 버전 (오래된 것부터). 버전 번호 = 보낸 순서
  const versions = [...await db.execute(sql`select pu.id, pu.status, pu.submitted_at as "submittedAt", pu.reviewed_at as "reviewedAt", pu.withdrawn_at as "withdrawnAt",
      pu.reject_reason as "rejectReason", pu.external_done_at as "externalDoneAt",
      (select display_name from profiles where user_id = pu.reviewed_by) as reviewer, (select display_name from profiles where user_id = pu.withdrawn_by) as withdrawer
    from publications pu where pu.target_kind = ${r.targetKind} and pu.target_id = ${r.targetId} order by pu.submitted_at, pu.id limit 100`) as unknown as
    { id: string; status: string; submittedAt: string; reviewedAt: string | null; withdrawnAt: string | null; rejectReason: string | null; externalDoneAt: string | null; reviewer: string | null; withdrawer: string | null }[]];
  const by = owner?.handle ? `@${owner.handle}` : owner?.name ?? null;
  const events = versions.flatMap((v, i) => {
    const version = i + 1;
    const list: Event[] = [{ at: v.submittedAt, kind: 'sent', version, who: by, reason: null }];
    if (v.reviewedAt) list.push({ at: v.reviewedAt, kind: v.status === 'rejected' ? 'rejected' : 'approved', version, who: v.reviewer, reason: v.status === 'rejected' ? v.rejectReason : null });
    if (v.withdrawnAt) list.push({ at: v.withdrawnAt, kind: v.status === 'cancelled' ? 'cancelled' : v.rejectReason ? 'taken_down' : 'withdrawn', version, who: v.withdrawer, reason: v.status === 'cancelled' ? null : v.rejectReason });
    if (v.externalDoneAt) list.push({ at: v.externalDoneAt, kind: 'external_done', version, who: null, reason: null });
    return list;
  }).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const [gallery] = await db.execute(sql`select exists (select 1 from publications where target_kind = 'creator' and target_id = ${r.ownerId} and status in ('pending', 'approved')) as yes`) as unknown as { yes: boolean }[];
  return {
    publication: {
      id: r.id, kind: r.targetKind, targetId: r.targetId, status: r.status, revisionId: r.revisionId, selection: r.selection, consent: r.consent as Record<string, unknown>,
      submittedAt: r.submittedAt.toISOString(), reviewedAt: r.reviewedAt?.toISOString() ?? null, rejectReason: r.rejectReason, withdrawnAt: r.withdrawnAt?.toISOString() ?? null,
      externalActionAt: r.externalActionAt?.toISOString() ?? null, externalDoneAt: r.externalDoneAt?.toISOString() ?? null,
      version: versions.findIndex((v) => v.id === r.id) + 1,
      earlierLive: versions.some((v) => v.id !== r.id && v.status === 'approved'),
    },
    owner: owner ?? null,
    gallery: !!gallery?.yes,
    preview: work ? await snapshotView(r.ownerId, work, { id: r.id, authorHref: null, url: (id) => publicFileUrl(r.id, id), viewerBase: publicModelBase(r.id) }) : null,
    creatorPreview: creator ? { name: creator.name, bio: creator.bio, links: creator.links, avatar: creator.avatarId ? publicFileUrl(r.id, creator.avatarId) : null } : null,
    events,
  };
}
