// 3D 모델 탭의 저장한 장면 (D01의 입구): 목록 · 고치기 · 새 시점. 저장은 곧바로 저장본에 (전시 구성의 자동 저장과 같은 규칙)
import { ArrowRight, MapPin, Pencil } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import type { CameraState } from '@lefa/viewer';
import { Button, IconButton, useToast } from 'ultima-ds';
import { LinkButton } from '@/components/LinkButton';
import { useNarrow } from '@/components/tour/TourBlock';
import { useT } from '@/lib/i18n';
import type { StoryFiles } from '@api/lib/story';
import type { StoryDoc } from '@api/lib/story-config';
import { putPoint, removePoint } from '@api/lib/story-space';
import { SCENE_PRESETS, STORY_SPACE_LIMITS, type SpacePoint, type SpaceTarget } from '@api/lib/story-space-config';
import { SceneRow, sceneName, useStoryDraft } from './common';
import { SceneEditor } from './SceneEditor';
import { useDeleteScene } from './useDeleteScene';

export type ModelScenesData = { draft: StoryDoc; version: number; files: StoryFiles; publishedAt: string | null; target: SpaceTarget | null };
/** 꺼져 있을 때의 문서. 그릴 때마다 새 객체를 주면 useStoryDraft가 끝없이 다시 그린다 */
const NONE: StoryDoc = { blocks: [] };

/**
 * 뷰어 아래 '이 시점 설명하기' 단추(button), 옆 목록(panel), 열린 편집(editor)이 같은 상태를 쓴다.
 * editor는 데스크톱이면 3D 모델 구역을 차지하고(큰 뷰어 + 패널), 휴대폰이면 대화상자다. dirty = 저장하지 않은 입력이 있다
 */
export function useModelScenes(workId: string, data: ModelScenesData | undefined, camera: () => CameraState | null): { button: ReactNode; panel: ReactNode; editor: ReactNode; dirty: boolean } {
  const t = useT(); const { toast } = useToast(); const narrow = useNarrow();
  const [dirty, setDirty] = useState(false);
  /** 닫으면 열었던 곳으로 초점을 돌린다 */
  const from = useRef<HTMLElement | null>(null);
  const { doc, apply } = useStoryDraft(workId, data?.draft ?? NONE, data?.version ?? 0);
  const ask = useDeleteScene(workId, !!data?.publishedAt);
  const [open, setOpen] = useState<{ point: SpacePoint | null; camera: CameraState | null } | null>(null);
  const [added, setAdded] = useState<StoryFiles>({});
  if (!data?.target) return { button: null, panel: null, editor: null, dirty: false };
  const points = doc.points ?? []; const files = { ...data.files, ...added };
  const create = () => {
    if (points.length >= STORY_SPACE_LIMITS.points) { toast({ title: t('You can’t add more scenes.'), tone: 'info' }); return; }
    show(null, camera());
  };
  const show = (point: SpacePoint | null, at: CameraState | null) => { from.current = document.activeElement as HTMLElement | null; setOpen({ point, camera: at }); };
  const close = () => { setOpen(null); setDirty(false); requestAnimationFrame(() => from.current?.focus()); };
  const remove = async (id: string) => { if (await ask(doc, id) && await apply((d) => removePoint(d, id))) close(); };
  const step = open?.point ? doc.tour?.steps.find((s) => s.pointId === open.point!.id) : undefined;
  return {
    button: <Button variant="primary" leadingIcon={<MapPin size={16} />} onClick={create} data-testid="scene-new">{t('Describe this view')}</Button>,
    panel: (
      <section className="lf-panel lf-stack lf-s3d__panel" aria-label={t('Saved scenes')}>
        <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Saved scenes: {n}', { n: points.length })}</h2>
        {points.length ? (
          <ul className="lf-s3d__list">
            {points.map((p) => (
              <SceneRow key={p.id} point={p} files={files}>
                <IconButton variant="ghost" icon={<Pencil size={16} />} aria-label={t('Edit {name}', { name: sceneName(t, p) })} onClick={() => show(p, null)} />
              </SceneRow>
            ))}
          </ul>
        ) : <p className="lf-caption">{t('Scenes are optional. You can publish just as before without any.')}</p>}
        {points.length > 0 && <LinkButton href={`/studio/projects/${workId}/story`} variant="secondary" full icon={<ArrowRight size={16} />}>{t('Set the viewing order in the story')}</LinkButton>}
      </section>
    ),
    editor: open && (
      <SceneEditor key={open.point?.id ?? 'new'} inline={!narrow} onDirty={setDirty} workId={workId} revisionId={data.target!.revisionId} heading={t('Describe this view')} point={open.point} camera={open.camera}
        transitionMs={step ? step.transitionMs : doc.tour?.enabled ? null : SCENE_PRESETS.transitionMs[1]}
        onClose={close} onDelete={open.point ? () => void remove(open.point!.id) : undefined}
        onSave={async ({ point, file, transitionMs }) => {
          if (file) setAdded((f) => ({ ...f, [file.id]: file }));
          const ok = await apply((d) => putPoint(d, point, transitionMs));
          if (ok) toast({ title: t('Scene saved'), tone: 'success' });
          return ok;
        }} />
    ),
    dirty,
  };
}
