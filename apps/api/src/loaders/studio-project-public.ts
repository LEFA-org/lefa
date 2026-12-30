import { sql } from 'drizzle-orm';
import { requireViewer } from '@api/lib/auth';
import { CBT_CONFIG } from '@api/lib/cbt-config';
import { db } from '@api/lib/db';
import { ownerFileUrl, snapshotView } from '@api/lib/publication';
import { workDraftSnapshot, workOptions } from '@api/lib/publication-write';
import { mediaUrl } from '@api/lib/storage';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// B05 /studio/projects/:id/public — 공개 승인 (계약 §3). 주인만, 남의 것은 404.
// available = 고를 수 있는 것, preview = 그것을 모두 골랐을 때 방문자가 볼 모습 (주인 주소), pending · approved · history = 제출 기록
export async function load({ params }: LoadArgs) {
  const viewer = await requireViewer(`/studio/projects/${params.id}/public`);
  const o = await workOptions(viewer.id, params.id);
  if (!o) notFound();
  const { project: p } = o!;
  const draft = p.consentable ? await workDraftSnapshot(viewer.id, o!, {
    authorName: true, photos: o!.photos.slice(0, CBT_CONFIG.publicPhotosMax).map((m) => m.id), video: o!.videos[0]?.id ?? null, story: o!.blocks.length > 0, viewer: !!o!.revision,
  }) : null;
  const preview = draft && 'ok' in draft
    ? await snapshotView(viewer.id, draft.snapshot, { id: p.id, authorHref: null, url: ownerFileUrl, viewerBase: o!.revision ? `/api/revisions/${o!.revision.id}` : null })
    : null;
  const history = await db.execute(sql`select id, status, selection, consent, submitted_at as "submittedAt", reviewed_at as "reviewedAt", reject_reason as "rejectReason", withdrawn_at as "withdrawnAt"
    from publications where target_kind = 'work' and target_id = ${p.id} and owner_id = ${viewer.id} order by submitted_at desc, id limit 50`) as unknown as { id: string; status: string; selection: unknown; consent: unknown; submittedAt: string; reviewedAt: string | null; rejectReason: string | null; withdrawnAt: string | null }[];
  return {
    id: p.id,
    available: {
      published: p.consentable,
      photos: o!.photos.map((m) => ({ id: m.id, url: mediaUrl(m.key), width: m.width, height: m.height })),
      videos: o!.videos.map((m) => ({ id: m.id, url: mediaUrl(m.key), width: m.width, height: m.height })),
      story: o!.blocks.length > 0, viewer: !!o!.revision, photosMax: CBT_CONFIG.publicPhotosMax,
    },
    preview,
    pending: history.find((h) => h.status === 'pending') ?? null,
    approved: history.find((h) => h.status === 'approved') ?? null,
    history: [...history],
    held: p.public_hold,
    publicUrl: `${(process.env.APP_URL ?? '').replace(/\/$/, '')}/projects/${p.id}`,
  };
}
