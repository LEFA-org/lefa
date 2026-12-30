import { eq, sql } from 'drizzle-orm';
import { publications } from '@lefa/db';
import { requireStaff } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { isUuidLike, publicFileUrl, publicModelBase, snapshotView, type CreatorSnapshot, type WorkSnapshot } from '@api/lib/publication';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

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
  const history = await db.execute(sql`select id, status, submitted_at as "submittedAt", reviewed_at as "reviewedAt", reject_reason as "rejectReason", withdrawn_at as "withdrawnAt"
    from publications where target_kind = ${r.targetKind} and target_id = ${r.targetId} and id <> ${r.id} order by submitted_at desc limit 20`) as unknown as { id: string; status: string; submittedAt: string; reviewedAt: string | null; rejectReason: string | null; withdrawnAt: string | null }[];
  return {
    publication: {
      id: r.id, kind: r.targetKind, targetId: r.targetId, status: r.status, revisionId: r.revisionId, selection: r.selection, consent: r.consent,
      submittedAt: r.submittedAt.toISOString(), reviewedAt: r.reviewedAt?.toISOString() ?? null, rejectReason: r.rejectReason, withdrawnAt: r.withdrawnAt?.toISOString() ?? null,
      externalActionAt: r.externalActionAt?.toISOString() ?? null, externalDoneAt: r.externalDoneAt?.toISOString() ?? null,
    },
    owner: owner ?? null,
    preview: work ? await snapshotView(r.ownerId, work, { id: r.id, authorHref: null, url: (id) => publicFileUrl(r.id, id), viewerBase: publicModelBase(r.id) }) : null,
    creatorPreview: creator ? { name: creator.name, bio: creator.bio, links: creator.links, avatar: creator.avatarId ? publicFileUrl(r.id, creator.avatarId) : null } : null,
    history: [...history],
  };
}
