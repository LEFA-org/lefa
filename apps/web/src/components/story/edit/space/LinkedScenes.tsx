// 편집 화면의 방문자 미리보기에 보이는 연결한 장면 (게시와 같은 visibleStory를 거친 것): 캡처 · 순번 · 제목 · 설명
import { useT } from '@/lib/i18n';
import type { StoryFiles } from '@api/lib/story';
import type { SpacePoint } from '@api/lib/story-space-config';

export function LinkedScenes({ ids, points, files }: { ids: string[]; points: SpacePoint[]; files: StoryFiles }) {
  const t = useT();
  const shown = ids.flatMap((id) => points.find((p) => p.id === id) ?? []);
  return (
    <ol className="lf-s3d__linked">
      {shown.map((p, i) => (
        <li key={p.id}>
          {p.capture && files[p.capture.mediaId] && <img src={files[p.capture.mediaId]!.url} alt={p.alt || p.title} loading="lazy" />}
          <span className="lf-caption">{t('{n} / {max}', { n: i + 1, max: shown.length })}</span>
          <b>{p.title}</b>
          {p.description && <p className="lf-muted">{p.description}</p>}
        </li>
      ))}
    </ol>
  );
}
