// 편집기 왼쪽 아이콘 레일 + 서랍 (D4 MLE01 Templates · Media · Scenes · Text · Audio · Effects). 휴대폰(MLM03)에서는 아래 시트의 항목이 된다.
// - Templates: 프로젝트 템플릿 바꾸기 (Quick Create와 같은 확인 대화상자 · applyTemplate 'keep-content', 되돌리기 한 단계)
// - Media: 프로젝트 파일(모델 · 사진) — 고른 장면에 넣기. Scenes: 장면 목록(편집기가 그린다)
// - Text · Audio: 오른쪽 Inspector의 그 탭을 연다. Effects: 장면마다 들어오는 전환
// - Elements(그림 · 도형 얹기)는 아직 만드는 기능이 없어 레일에 두지 않는다 (누를 수 없는 단추를 보이지 않는다)
import { AudioLines, Box, Clapperboard, Image as ImageIcon, LayoutTemplate, Sparkles, Type } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, NativeSelect, Tag } from '@/ui';
import { previewOf } from '@/components/media/Templates';
import { useT } from '@/lib/i18n';
import { assetChoices, sceneSource, setSceneSource, transitionFor } from '@api/lib/media-editor-scene';
import { MEDIA_TEMPLATES, TRANSITION_TYPES, sortedScenes, type MediaTemplateSlug, type ProjectSnapshot, type TransitionType } from '@api/lib/media-scene';
import { choiceName, TRANSITION_NAME } from './ScenePanel';
import type { EditorOp, EditorPanelProps, OpOutcome } from './panels';

export type RailDrawer = 'templates' | 'media' | 'scenes' | 'effects';
type RailItem = { key: RailDrawer | 'text' | 'audio'; label: string; icon: ReactNode };
const ITEMS: RailItem[] = [
  { key: 'templates', label: 'Templates', icon: <LayoutTemplate size={18} /> },
  { key: 'media', label: 'Media', icon: <ImageIcon size={18} /> },
  { key: 'scenes', label: 'Scenes', icon: <Clapperboard size={18} /> },
  { key: 'text', label: 'Text', icon: <Type size={18} /> },
  { key: 'audio', label: 'Audio', icon: <AudioLines size={18} /> },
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
export function TemplatesDrawer({ snapshot, onPick, compact }: { snapshot: ProjectSnapshot; onPick: (slug: MediaTemplateSlug) => void; compact?: boolean }) {
  const t = useT();
  return (
    <div className="lf-stack lf-mle-scn-drawer">
      {!compact && <h2 className="lf-mle-h2">{t('Templates')}</h2>}
      <ul className="lf-mle-scn-tpls" aria-label={t('Templates')}>
        {MEDIA_TEMPLATES.map((tpl) => {
          const on = snapshot.templateSlug === tpl.slug; const img = previewOf(tpl.slug, 'card');
          return (
            <li key={tpl.slug}>
              <button type="button" className="lf-mle-scn-tpl" aria-pressed={on} onClick={() => { if (!on) onPick(tpl.slug); }} data-testid="rail-template">
                <span className="lf-mle-scn-tpl__shot">{img && <img src={img} alt="" loading="lazy" width={540} height={675} />}</span>
                <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><b>{t(tpl.name)}</b><span className="lf-caption">{t(tpl.tagline)}</span></span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="lf-caption">{t('Your text, music and photos stay when you change the template. You’ll be asked first.')}</p>
    </div>
  );
}

/** Media 서랍: 프로젝트의 모델 · 사진 — "Add to scene"은 고른 장면이 그것을 보이게 한다 (되돌리기 한 단계) */
export function MediaDrawer({ snapshot: s, project, sceneId, sceneLabel, dispatch, compact }: Pick<EditorPanelProps, 'snapshot' | 'project' | 'dispatch'> & { sceneId: string; sceneLabel: string; compact?: boolean }) {
  const t = useT();
  const list = assetChoices(s, project.assets, project.model);
  const using = sceneSource(s, sceneId)?.assetId;
  const add = (kind: 'model' | 'image', assetId: string) => { const r = setSceneSource(s, sceneId, { kind, assetId }); if (r.ok) dispatch({ type: 'replace', snapshot: r.snapshot }); };
  return (
    <div className="lf-stack lf-mle-scn-drawer">
      {!compact && <h2 className="lf-mle-h2">{t('Media')}</h2>}
      <p className="lf-caption">{t('Adding puts it in {scene}.', { scene: sceneLabel })}</p>
      {list.length ? (
        <ul className="lf-mle-scn-assets" aria-label={t('Files in this project')}>
          {list.map((a) => {
            const name = choiceName(t, a, list);
            return (
              <li key={a.id} data-testid="rail-asset">
                <span className="lf-mle-scn-assets__thumb" aria-hidden>{a.url ? <img src={a.url} alt="" loading="lazy" /> : <Box size={18} />}</span>
                <span className="lf-stack" style={{ gap: 2, minWidth: 0, flex: 1 }}><b className="lf-clamp1">{name}</b><span className="lf-caption">{a.kind === 'model' ? t('3D model · read-only copy') : t('Photo')}</span></span>
                {using === a.id ? <Tag color="neutral">{t('In this scene')}</Tag>
                  : <Button size="sm" variant="secondary" aria-label={t('Add {name} to {scene}', { name, scene: sceneLabel })} onClick={() => add(a.kind, a.id)}>{t('Add to scene')}</Button>}
              </li>
            );
          })}
        </ul>
      ) : <p className="lf-caption">{t('This project has no 3D model or photos ready yet.')}</p>}
    </div>
  );
}

/** Effects 서랍: 장면마다 들어오는 전환 (타임라인 Effects 줄과 같은 값). 첫 장면은 앞 장면이 없어 고를 수 없다 */
export function EffectsDrawer({ snapshot: s, dispatch }: { snapshot: ProjectSnapshot; dispatch: (op: EditorOp) => OpOutcome }) {
  const t = useT();
  const scenes = sortedScenes(s.scenes);
  const set = (sceneId: string, type: TransitionType) => { const tr = transitionFor(s, sceneId, type); if (tr) dispatch({ type: 'update-scene', sceneId, patch: { transition: tr } }); };
  return (
    <div className="lf-stack lf-mle-scn-drawer">
      <h2 className="lf-mle-h2">{t('Effects')}</h2>
      <p className="lf-caption">{t('How each scene comes in.')}</p>
      <ol className="lf-mle-scn-fx">
        {scenes.slice(1).map((sc, i) => (
          <li key={sc.id}>
            <label htmlFor={`fx-${sc.id}`} className="lf-clamp1">{t('{n}. {name}', { n: i + 2, name: t(sc.name) })}</label>
            <NativeSelect id={`fx-${sc.id}`} value={sc.transition.type} onChange={(e) => set(sc.id, e.currentTarget.value as TransitionType)} data-testid="rail-effect">
              {TRANSITION_TYPES.map((k) => <option key={k} value={k}>{t(TRANSITION_NAME[k])}</option>)}
            </NativeSelect>
          </li>
        ))}
      </ol>
      {scenes.length < 2 && <p className="lf-caption">{t('Add a second scene to choose how it comes in.')}</p>}
    </div>
  );
}
