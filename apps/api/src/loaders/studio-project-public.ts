import { sql } from 'drizzle-orm';
import { requireViewer } from '@api/lib/auth';
import { CBT_CONFIG } from '@api/lib/cbt-config';
import { db } from '@api/lib/db';
import { held, ownerFileUrl, publicFileUrl, publicModelBase, snapshotView, type WorkSnapshot } from '@api/lib/publication';
import { picksOf, selectionFor, type Pickable } from '@api/lib/publication-pick';
import { workDraftSnapshot, workOptions } from '@api/lib/publication-write';
import { gated, phase } from '@api/lib/service-phase';
import { mediaUrl } from '@api/lib/storage';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// B05 /studio/projects/:id/public — 공개 승인 (계약 §3). 주인만, 남의 것은 404.
// available = 고를 수 있는 것, preview = 그것을 모두 골랐을 때 방문자가 볼 모습 (주인 주소), pending · approved · history = 제출 기록,
// live = 승인본의 모습, changed · draft = 승인한 뒤에 작품이 달라졌는가와 지금 요청하면 얼릴 모습, creator = 작가 전시관의 승인 상태
type Row = { id: string; status: string; selection: unknown; consent: unknown; submittedAt: string; reviewedAt: string | null; rejectReason: string | null; withdrawnAt: string | null };
export type ApprovalHistory = Row;

/** 키 순서와 상관없이 같은 내용인가 (jsonb는 키 순서를 바꾼다) */
const stable = (v: unknown): string => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));

/** 승인본의 위치 정보 없는 사본 id를 원본 id로 (지금 작품과 비교하려고) */
async function asOriginals(ownerId: string, snapshot: WorkSnapshot, mediaIds: string[]): Promise<WorkSnapshot> {
  if (!mediaIds.length) return snapshot;
  const copies = await db.execute(sql`select id, source_media_id as source from media where owner_id = ${ownerId} and source_media_id is not null
    and storage_key like ${`media/${ownerId}/pub-%`} and id in (${sql.join(mediaIds.map((i) => sql`${i}`), sql`, `)})`) as unknown as { id: string; source: string }[];
  return JSON.parse([...copies].reduce((json, c) => json.replaceAll(c.id, c.source), JSON.stringify(snapshot))) as WorkSnapshot;
}

export async function load({ params }: LoadArgs) {
  const viewer = await requireViewer(`/studio/projects/${params.id}/public`);
  const o = await workOptions(viewer.id, params.id);
  if (!o) notFound();
  const { project: p } = o!;
  const pickable: Pickable = { photos: o!.photos, videos: o!.videos, coverId: p.cover_id, photosMax: CBT_CONFIG.publicPhotosMax };
  const viewerBase = o!.revision ? `/api/revisions/${o!.revision.id}` : null;
  const all = { author: true, media: true, story: o!.blocks.length > 0, viewer: !!o!.revision };
  const draft = p.consentable ? await workDraftSnapshot(viewer.id, o!, selectionFor(all, pickable), true) : null;
  const preview = draft && 'ok' in draft ? await snapshotView(viewer.id, draft.snapshot, { id: p.id, authorHref: null, url: ownerFileUrl, viewerBase }) : null;
  const history = await db.execute(sql`select id, status, selection, consent, submitted_at as "submittedAt", reviewed_at as "reviewedAt", reject_reason as "rejectReason", withdrawn_at as "withdrawnAt"
    from publications where target_kind = 'work' and target_id = ${p.id} and owner_id = ${viewer.id} order by submitted_at desc, id limit 50`) as unknown as Row[];
  const approved = history.find((h) => h.status === 'approved') ?? null;

  let live = null; let changed = false; let next = null;
  const [frozen] = approved ? await db.execute(sql`select id, snapshot, media_ids as "mediaIds" from publications where id = ${approved.id}`) as unknown as { id: string; snapshot: WorkSnapshot; mediaIds: string[] }[] : [];
  if (frozen) {
    live = await snapshotView(viewer.id, frozen.snapshot, { id: frozen.id, authorHref: null, url: (id) => publicFileUrl(frozen.id, id), viewerBase: publicModelBase(frozen.id) });
    if (p.consentable) {
      const now = await workDraftSnapshot(viewer.id, o!, selectionFor(picksOf(approved!.selection), pickable), true);
      changed = !('ok' in now) || stable(now.snapshot) !== stable(await asOriginals(viewer.id, frozen.snapshot, frozen.mediaIds));
      if (changed && 'ok' in now) next = await snapshotView(viewer.id, now.snapshot, { id: p.id, authorHref: null, url: ownerFileUrl, viewerBase });
    }
  }

  const gallery = await db.execute(sql`select id, status, reject_reason as "rejectReason" from publications where target_kind = 'creator' and target_id = ${viewer.id}
    order by submitted_at desc, id limit 20`) as unknown as Pick<Row, 'id' | 'status' | 'rejectReason'>[];
  return {
    id: p.id,
    title: p.title,
    available: {
      published: p.consentable,
      photos: o!.photos.map((m) => ({ id: m.id, url: mediaUrl(m.key), width: m.width, height: m.height })),
      videos: o!.videos.map((m) => ({ id: m.id, url: mediaUrl(m.key), width: m.width, height: m.height })),
      story: o!.blocks.length > 0, viewer: !!o!.revision, photosMax: CBT_CONFIG.publicPhotosMax,
      storyBlocks: o!.blocks.length, coverId: p.cover_id, author: p.author, description: p.description,
      method: (p.production_method ?? (p.current_revision_id ? 'digital' : null)) as WorkSnapshot['method'] | null,
    },
    preview,
    pending: history.find((h) => h.status === 'pending') ?? null,
    approved,
    history: [...history],
    live, changed, next,
    // 방문자가 지금 보는 것이 몇 번째 승인인가
    version: history.filter((h) => h.status === 'approved' || h.status === 'superseded' || h.status === 'withdrawn').length,
    creator: {
      pending: gallery.find((g) => g.status === 'pending')?.id ?? null,
      approved: gallery.find((g) => g.status === 'approved')?.id ?? null,
      rejected: gallery[0]?.status === 'rejected' ? gallery[0].rejectReason : null,
    },
    held: p.public_hold,
    profileHeld: await held(viewer.id),
    gated: gated(),
    publicUrl: `${(process.env.APP_URL ?? '').replace(/\/$/, '')}/projects/${p.id}`,
    // 비공개 미리보기 주소의 앞부분: CBT에서는 테스터 주소 (작업 화면은 그쪽에만 있다)
    previewOrigin: ((phase() === 'CBT' ? process.env.BETA_URL : process.env.APP_URL) ?? '').replace(/\/$/, ''),
  };
}
