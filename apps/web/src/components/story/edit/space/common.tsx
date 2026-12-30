// 선택형 3D 장면의 편집 화면이 함께 쓰는 작은 것: 분류 이름 · 장면 카드 · 저장본 고치기
import { Image as ImageIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useToast } from 'ultima-ds';
import { saveStory } from '@/actions/stories';
import { useT, type T } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import type { StoryFiles } from '@api/lib/story';
import type { StoryDoc } from '@api/lib/story-config';
import type { SpaceEdit } from '@api/lib/story-space';
import type { SpacePoint } from '@api/lib/story-space-config';
import '@/styles/story-space.css';

/** 저장값은 둘이다 — 관람객의 '디테일' · '스토리' 보기 (PRD) */
export const CATEGORIES = [['detail', 'Detail and technique'], ['story', 'Story and world']] as const;
export const categoryName = (t: T, c: SpacePoint['category']) => t(CATEGORIES.find(([k]) => k === c)![1]);
export const sceneName = (t: T, p: Pick<SpacePoint, 'title'>) => p.title.trim() || t('Untitled scene');
/** 저장값(ms)을 '0.8초'처럼 */
export const seconds = (t: T, ms: number) => t('{n}s', { n: ms / 1000 });

export function SceneThumb({ point, files }: { point: Pick<SpacePoint, 'capture'>; files: StoryFiles }) {
  const file = point.capture ? files[point.capture.mediaId] : undefined;
  return <span className="lf-s3d__thumb">{file ? <img src={file.url} alt="" loading="lazy" /> : <ImageIcon size={18} aria-hidden />}</span>;
}

/** 그림 · 제목 · 아래 줄 + 오른쪽 단추 */
export function SceneRow({ point, files, sub, children, lead, current }: { point: SpacePoint; files: StoryFiles; sub?: ReactNode; children?: ReactNode; lead?: ReactNode; current?: boolean }) {
  const t = useT();
  return (
    <li className="lf-s3d__row" data-testid="scene-row" data-current={current || undefined}>
      {lead}
      <SceneThumb point={point} files={files} />
      <span className="lf-s3d__meta"><b className="lf-clamp1">{sceneName(t, point)}</b><span className="lf-caption">{sub ?? categoryName(t, point.category)}</span></span>
      {children && <span className="lf-s3d__acts">{children}</span>}
    </li>
  );
}

/**
 * 전시 구성 화면 밖(3D 모델 탭 · 게시 확인)에서 저장본의 3D 칸을 고친다. 순수 편집 → saveStory(space: 1).
 * 다른 곳에서 먼저 저장했으면 덮어쓰지 않고 새로 읽는다 (열어 둔 패널의 입력은 그대로 — 한 번 더 저장하면 된다)
 */
export function useStoryDraft(workId: string, draft: StoryDoc, version: number) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const [doc, setDoc] = useState(draft);
  const now = useRef({ doc: draft, version });
  useEffect(() => { if (version >= now.current.version) { now.current = { doc: draft, version }; setDoc(draft); } }, [draft, version]);
  const apply = async (edit: (d: StoryDoc) => SpaceEdit): Promise<boolean> => {
    const r = edit(now.current.doc);
    if (!r.ok) { toast({ title: t(r.error), tone: 'danger' }); return false; }
    try {
      const saved = await saveStory(workId, { ...r.doc, space: 1 }, now.current.version);
      if ('ok' in saved) { now.current = { doc: r.doc, version: saved.version }; setDoc(r.doc); router.refresh(); return true; }
      toast({ title: t(saved.code === 'CONFLICT' ? 'This story was saved somewhere else. We loaded the latest — save once more.' : saved.error), tone: 'danger' });
      if (saved.code === 'CONFLICT') router.refresh();
    } catch { toast({ title: t('Could not save'), tone: 'danger' }); }
    return false;
  };
  return { doc, apply };
}
