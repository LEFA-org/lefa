import { requireViewer } from '@api/lib/auth';
import { filmCards, filmSources } from '@api/lib/media-film';
import { wizardWorks } from '@api/lib/media-projects';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab · 새 영상: 프리셋 고르기 (시안 7-10). ?work=<내 작품> (없으면 가장 최근에 고친 작품). MEDIA_LAB_V2가 꺼져 있으면 404, 남의 작품은 404
export async function load({ sp }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer('/studio/media/new/film');
  const works = (await wizardWorks(v.id)).map((w) => ({ id: w.id, title: w.title, cover: w.cover }));
  const workId = typeof sp.work === 'string' ? sp.work.toLowerCase() : works[0]?.id;
  const src = workId ? await filmSources(v.id, workId) : null;
  if (sp.work && !src) notFound();
  return { works, chosen: src ? { ...src, cards: filmCards(src) } : null };
}
