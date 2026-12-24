// 편집기 왼쪽 아이콘 레일 + 서랍 (D4 MLE01 Templates · Media · Scenes · Text · Audio · Effects). 휴대폰(MLM03)에서는 아래 시트의 항목이 된다.
// - Templates: 프로젝트 템플릿 바꾸기 (Quick Create와 같은 확인 대화상자 · applyTemplate 'keep-content', 되돌리기 한 단계)
// - Media: 프로젝트 파일(모델 · 사진 · 영상) — 고른 장면에 넣기, 올리기(Upload), 쓰지 않는 파일 빼기. Scenes: 장면 목록(편집기가 그린다)
// - Text · Audio: 오른쪽 Inspector의 그 탭을 연다. Effects: 장면마다 들어오는 전환
// - Elements: 로고 · 그림 · 도형 얹기 (ElementsDrawer — 별도 파일)
import { AudioLines, Box, Clapperboard, Image as ImageIcon, LayoutTemplate, Shapes, Sparkles, Trash2, Type, Video } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button, IconButton, NativeSelect, Tag } from '@/ui';
import { useToast } from 'ultima-ds';
import { removeMediaProjectAsset } from '@/actions/media-projects';
import { AssetUploadButton } from '@/components/media/AssetUpload';
import { useRouter } from '@/lib/navigation';
import { previewOf } from '@/components/media/Templates';
import { useT } from '@/lib/i18n';
import { assetChoices, sceneSource, setSceneSource, transitionFor } from '@api/lib/media-editor-scene';
import { hiddenByAssembly, listedTemplates, resolveTemplateSlug, assetInUse, forgetAsset, sortedScenes, transitionChoiceOf, type MediaTemplateSlug, type ProjectSnapshot, type TransitionChoice } from '@api/lib/media-scene';
import { TRANSITION_CONFIG } from '@api/lib/media-ft-transition-config';
import { choiceName } from './ScenePanel';
import { TRANSITION_NAME } from './TransitionPicker';
import type { EditorOp, EditorPanelProps, OpOutcome } from './panels';
import '@/styles/media-director.css';
import { sceneName } from '@/lib/media/scene-name';

export type RailDrawer = 'templates' | 'media' | 'scenes' | 'elements' | 'effects';
type RailItem = { key: RailDrawer | 'text' | 'audio'; label: string; icon: ReactNode };
const ITEMS: RailItem[] = [
  { key: 'templates', label: 'Templates', icon: <LayoutTemplate size={18} /> },
  { key: 'media', label: 'Media', icon: <ImageIcon size={18} /> },
  { key: 'scenes', label: 'Scenes', icon: <Clapperboard size={18} /> },
  { key: 'text', label: 'Text', icon: <Type size={18} /> },
  { key: 'audio', label: 'Audio', icon: <AudioLines size={18} /> },
  { key: 'elements', label: 'Elements', icon: <Shapes size={18} /> },
  { key: 'effects', label: 'Effects', icon: <Sparkles size={18} /> },
];

/** 레일: 서랍 항목은 눌린 상태(aria-pressed), Text · Audio는 Inspector 탭으로 가는 단추 */
export function EditorRail({ drawer, onDrawer, onTab }: { drawer: RailDrawer; onDrawer: (d: RailDrawer) => void; onTab: (tab: 'text' | 'audio') => void }) {
  const t = useT();
  return (
    <nav className="lf-mle-scn-rail" aria-label={t('Tools')}>
      {ITEMS.map((it) => {
        const tab = it.key === 'text' || it.key === 'audio';
        return (
          <button key={it.key} type="button" className="lf-mle-scn-rail__item" data-testid={`rail-${it.key}`}
            aria-pressed={tab ? undefined : drawer === it.key} onClick={() => (tab ? onTab(it.key as 'text' | 'audio') : onDrawer(it.key as RailDrawer))}>
            <span aria-hidden>{it.icon}</span><span>{t(it.label)}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** Templates 서랍: 네 템플릿 (그림은 실제 렌더 — Quick Create와 같은 것). 지금 것은 눌린 상태, 다른 것을 누르면 확인 대화상자 */
export function TemplatesDrawer({ snapshot, onPick, compact, hasBuildSteps = true, v3 = false, asm = false }: { snapshot: ProjectSnapshot; onPick: (slug: MediaTemplateSlug) => void; compact?: boolean;
  /** 템플릿 개편(MEDIA_TEMPLATES_V3)이 켜졌는지 — 꺼져 있으면 개편 전의 카드뿐 */
  v3?: boolean;
  /** 조립 재설계(MEDIA_ASSEMBLY_V1)가 켜졌는지 — 켜지면 조립 · 모델 투어가 앞에 오고 옛 3D 카드는 숨는다 (지금 템플릿은 남는다) */
  asm?: boolean;
  /** 파일에 실제 조립 단계가 있는지 — 없으면 조립 단계가 꼭 필요한 템플릿(Assembly Preview)은 고를 수 없고 이유를 적는다 */
  hasBuildSteps?: boolean }) {
  const t = useT();
  return (
    <div className="lf-stack lf-mle-scn-drawer">
      {!compact && <h2 className="lf-mle-h2">{t('Templates')}</h2>}
      <ul className="lf-mle-scn-tpls" aria-label={t('Templates')}>
        {listedTemplates({ v3, asm }).filter((tpl) => !(asm && hiddenByAssembly(tpl.slug) && resolveTemplateSlug(snapshot.templateSlug) !== tpl.slug)).map((tpl) => {
          const on = resolveTemplateSlug(snapshot.templateSlug) === tpl.slug; const img = previewOf(tpl.slug, 'card');
          const off = !on && !hasBuildSteps && tpl.needs.some((n) => n.kind === 'build-steps' && !n.optional);
          return (
            <li key={tpl.slug}>
              <button type="button" className="lf-mle-scn-tpl" aria-pressed={on} disabled={off} onClick={() => { if (!on) onPick(tpl.slug); }} data-testid="rail-template">
                <span className="lf-mle-scn-tpl__shot">{img && <img src={img} alt="" loading="lazy" width={540} height={675} />}</span>
                <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><b>{t(tpl.name)}</b><span className="lf-caption">{t(off ? 'Needs build steps in the file' : tpl.tagline)}</span></span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="lf-caption">{t('Your text, music and photos stay when you change the template. You can undo it.')}</p>
    </div>
  );
}

/**
 * Media 서랍: 프로젝트의 모델 · 사진 · 영상 — "Add to scene"은 고른 장면이 그것을 보이게 한다 (되돌리기 한 단계).
 * "Upload"는 개요의 Add files와 같은 올리기. 빼기는 이 영상이 쓰지 않는 파일만 (저장을 끝낸 뒤 서버가 다시 확인한다)
 */
export function MediaDrawer({ snapshot: s, project, sceneId, sceneLabel, dispatch, compact, flush }: Pick<EditorPanelProps, 'snapshot' | 'project' | 'dispatch'> & { sceneId: string; sceneLabel: string; compact?: boolean; flush?: () => Promise<boolean> }) {
  const t = useT(); const { toast } = useToast(); const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const list = assetChoices(s, project.assets, project.model).filter((a) => !a.logo);
  const using = sceneSource(s, sceneId)?.assetId;
  const add = (kind: 'model' | 'image' | 'video', assetId: string) => { const r = setSceneSource(s, sceneId, { kind, assetId }); if (r.ok) dispatch({ type: 'replace', snapshot: r.snapshot }); };
  const remove = async (id: string) => {
    if (busy) return; setBusy(id);
    try {
      if (flush && !(await flush())) { toast({ title: t('Save your changes first, then remove the file.'), tone: 'info' }); return; }
      const r = await removeMediaProjectAsset(project.id, id);
      if ('error' in r) { toast({ title: t(r.error), tone: r.code === 'IN_USE' ? 'info' : 'danger' }); return; }
      const next = forgetAsset(s, id); if (next !== s) dispatch({ type: 'replace', snapshot: next });
      toast({ title: t('Removed from the project'), tone: 'success' }); router.refresh();
    } finally { setBusy(null); }
  };
  const kindLine = (k: 'model' | 'image' | 'video') => (k === 'model' ? t('3D model · read-only copy') : k === 'video' ? t('Video') : t('Photo'));
  return (
    <div className="lf-stack lf-mle-scn-drawer">
      {!compact && <h2 className="lf-mle-h2">{t('Media')}</h2>}
      <AssetUploadButton projectId={project.id} label={t('Upload photos or videos')} testId="rail-upload" />
      <p className="lf-caption">{t('Adding puts it in {scene}.', { scene: sceneLabel })}</p>
      {list.length ? (
        <ul className="lf-mle-scn-assets" aria-label={t('Files in this project')}>
          {list.map((a) => {
            const name = choiceName(t, a, list); const thumb = a.kind === 'video' ? a.poster : a.url;
            const inUse = assetInUse(s, a.id);
            return (
              <li key={a.id} data-testid="rail-asset" data-kind={a.kind}>
                <span className="lf-mle-scn-assets__thumb" aria-hidden>{thumb ? <img src={thumb} alt="" loading="lazy" /> : a.kind === 'video' ? <Video size={18} /> : <Box size={18} />}</span>
                <span className="lf-stack" style={{ gap: 2, minWidth: 0, flex: 1 }}><b className="lf-clamp1">{name}</b>
                  <span className="lf-caption">{a.kind === 'video' && a.durationS ? `${kindLine(a.kind)} · ${t('{n} s', { n: Math.round(a.durationS * 10) / 10 })}` : kindLine(a.kind)}</span></span>
                {using === a.id ? <Tag color="neutral">{t('In this scene')}</Tag>
                  : <Button size="sm" variant="secondary" aria-label={t('Add {name} to {scene}', { name, scene: sceneLabel })} onClick={() => add(a.kind, a.id)}>{t('Add to scene')}</Button>}
                {a.kind !== 'model' && !inUse && <IconButton size="sm" variant="ghost" icon={<Trash2 size={14} />} aria-label={t('Remove {name} from the project', { name })} disabled={busy === a.id} onClick={() => void remove(a.id)} data-testid="rail-asset-remove" />}
              </li>
            );
          })}
        </ul>
      ) : <p className="lf-caption">{t('This project has no 3D model, photos or videos ready yet.')}</p>}
    </div>
  );
}

/** Effects 서랍: 장면마다 들어오는 전환 (타임라인 Effects 줄과 같은 값). 첫 장면은 앞 장면이 없어 고를 수 없다 */
export function EffectsDrawer({ snapshot: s, dispatch }: { snapshot: ProjectSnapshot; dispatch: (op: EditorOp) => OpOutcome }) {
  const t = useT();
  const scenes = sortedScenes(s.scenes);
  const set = (sceneId: string, choice: TransitionChoice) => { const tr = transitionFor(s, sceneId, choice); if (tr) dispatch({ type: 'update-scene', sceneId, patch: { transition: tr } }); };
  return (
    <div className="lf-stack lf-mle-scn-drawer">
      <h2 className="lf-mle-h2">{t('Effects')}</h2>
      <p className="lf-caption">{t('How each scene comes in. Pick a scene on the timeline to set its length and direction.')}</p>
      <ol className="lf-mle-scn-fx">
        {scenes.slice(1).map((sc, i) => (
          <li key={sc.id}>
            <label htmlFor={`fx-${sc.id}`} className="lf-clamp1">{t('{n}. {name}', { n: i + 2, name: sceneName(t, sc) })}</label>
            <NativeSelect id={`fx-${sc.id}`} value={transitionChoiceOf(sc.transition)} onChange={(e) => set(sc.id, e.currentTarget.value as TransitionChoice)} data-testid="rail-effect">
              {TRANSITION_CONFIG.choices.map((k) => <option key={k} value={k}>{t(TRANSITION_NAME[k])}</option>)}
            </NativeSelect>
          </li>
        ))}
      </ol>
      {scenes.length < 2 && <p className="lf-caption">{t('Add a second scene to choose how it comes in.')}</p>}
    </div>
  );
}
