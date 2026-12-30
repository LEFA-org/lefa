// D04 · 게시 확인의 3D (PRD R19): 실시간 3D 감상 / 캡처만 공개, 공개할 장면, 캡처에 실패한 장면. 고른 것은 곧바로 저장본에 담고 게시할 때 나간다
import { Box, Camera, Check, EyeOff, Globe, Image as ImageIcon, Lock, X, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Alert, Button, Switch } from 'ultima-ds';
import { useConfirm } from '@/components/Confirm';
import Link from '@/components/Link';
import { useT, type T } from '@/lib/i18n';
import type { StoryFiles } from '@api/lib/story';
import type { StoryDoc } from '@api/lib/story-config';
import { putPoint, setDisplay3d, setHidden } from '@api/lib/story-space';
import type { SpacePublishReport, SpaceSceneReport } from '@api/lib/story-space-config';
import { SceneRow, useStoryDraft } from './common';
import { SceneEditor } from './SceneEditor';

type Row = { icon: LucideIcon; title: string; sub: string };

/** 공개돼요 · 나만 봐요 목록에 더하는 줄 */
export function sceneRows(t: T, space: SpacePublishReport): { shown: Row[]; own: Row[] } {
  const out = space.scenes.filter((s) => s.out !== 'omitted');
  const hidden = space.scenes.filter((s) => s.omitted === 'hidden').length;
  return {
    shown: out.length ? [
      { icon: Camera, title: t('Titles and descriptions of {n} scenes', { n: out.length }), sub: t('Scene pictures: {n}', { n: out.length }) },
      ...(out.some((s) => s.out === 'live') ? [{ icon: Box, title: t('3D model for display'), sub: t('Every part, including ones inside, is sent to the visitor’s device') }] : []),
    ] : [],
    own: [
      ...(hidden ? [{ icon: Lock, title: t('Private scenes: {n}', { n: hidden }), sub: t('Title, picture and thoughts aren’t shown either') }] : []),
      ...(space.display3d === 'capture' && space.viewModel === 'nobody' ? [{ icon: EyeOff, title: t('3D model and part paths'), sub: t('Visitors get pictures only') }] : []),
    ],
  };
}

const sceneStatus = (t: T, s: SpaceSceneReport, live: boolean) => s.omitted === 'hidden' ? t('Private · title, picture and thoughts are hidden too')
  : s.omitted === 'no_capture' ? t('The picture couldn’t be made')
  : s.omitted === 'hidden_block' ? t('Only in a hidden block, so it isn’t published')
  : live && s.out === 'capture' ? t('Shown as a picture instead of 3D. Check its parts.')
  : t('Picture ready');

export function PublishScenes({ workId, space, edit, busy, approvedOnly, onHide3d }: {
  workId: string; space: SpacePublishReport; edit: { draft: StoryDoc; version: number; files: StoryFiles }; busy: boolean;
  /** 공개 승인 · 보류 중: 바깥에는 승인본만 나가고 승인본에는 3D 장면이 없다 */
  approvedOnly?: boolean; onHide3d: () => void;
}) {
  const t = useT(); const confirm = useConfirm();
  const { doc, apply } = useStoryDraft(workId, edit.draft, edit.version);
  const [retake, setRetake] = useState<string | null>(null);
  const [added, setAdded] = useState<StoryFiles>({});
  const [saving, setSaving] = useState(false);
  const files = { ...edit.files, ...added };
  const live = space.display3d === 'live'; const off = space.viewModel === 'nobody';
  const shown = space.scenes.filter((s) => s.out !== 'omitted').length;
  const run = async (fn: Parameters<typeof apply>[0]) => { setSaving(true); try { return await apply(fn); } finally { setSaving(false); } };
  const choose = async (next: boolean) => {
    // 형상이 관람객 기기에 간다는 안내 뒤에 저장한다
    if (next && !(await confirm({ title: t('Turn on live 3D viewing?'), description: t('The whole display model, including inside parts you can’t see, is sent to the visitor’s device.'), confirmLabel: t('Turn on'), tone: 'primary' }))) return;
    await run((d) => setDisplay3d(d, next));
  };
  const card = (value: boolean, icon: LucideIcon, name: string, body: string, sent: string[], kept: string[], note: string) => {
    const Icon = icon; const on = live === value; const disabled = busy || saving || (value && off);
    return (
      <label className="lf-s3d__choice" data-on={on || undefined} data-disabled={(value && off) || undefined}>
        <span className="lf-row" style={{ gap: 8 }}><input type="radio" name="display3d" checked={on} disabled={disabled} onChange={() => void choose(value)} /><Icon size={18} aria-hidden /><b>{name}</b></span>
        <span className="lf-muted">{body}</span>
        {([[t.ctx('Sent', '3d'), sent, Check], [t.ctx('Not sent', '3d'), kept, X]] as const).map(([head, items, Mark]) => (
          <span key={head} className="lf-s3d__sent"><b>{head}</b>{items.map((x) => <span key={x}><Mark size={14} aria-hidden />{x}</span>)}</span>
        ))}
        <span className="lf-caption">{note}</span>
      </label>
    );
  };
  const point = doc.points?.find((p) => p.id === retake) ?? null;
  return (
    <>
      <section className="lf-pub__panel" aria-labelledby="pub-3d" data-testid="pub-3d">
        <h2 id="pub-3d">{t('How should 3D be shown?')}</h2>
        {approvedOnly && <Alert tone="info" title={t('Approved public versions don’t include 3D scenes')}>{null}</Alert>}
        {off && <Alert tone="info" title={t('“Pictures only” is selected')}>{t('3D viewing is turned off for this work. Nothing gets wider until you change it yourself.')} <Link href={`/studio/projects/${workId}?tab=publish`} className="lf-link">{t('3D model setting')}</Link></Alert>}
        <div className="lf-s3d__choices" role="radiogroup" aria-labelledby="pub-3d">
          {card(true, Globe, t('Live 3D viewing'), t('Visitors can turn the work around and follow the tour.'),
            [t('3D model for display'), t('Public scenes and their descriptions'), t('Pictures for when 3D can’t open')], [t('Design source files'), t('Private memos'), t('Private scenes')], t('The display model is sent to the visitor’s device.'))}
          {card(false, ImageIcon, t('Pictures only'), t('Shows the scene pictures and descriptions in order.'),
            [t('Approved scene pictures'), t('Scene descriptions'), t('Viewing order')], [t('3D model shape'), t('Part paths'), t('Private file addresses')], t('Visitors can’t turn or zoom.'))}
        </div>
        {!live && !off && (
          <Alert tone="info" title={t('The 3D model tab stays public')} actions={<Button size="sm" variant="secondary" disabled={busy || saving} onClick={onHide3d}>{t('Turn off 3D viewing')}</Button>}>{null}</Alert>
        )}
      </section>
      <section className="lf-pub__panel" aria-labelledby="pub-scenes" data-testid="pub-scenes">
        <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}>
          <h2 id="pub-scenes">{t('Scenes to publish')}</h2>
          <span className="lf-caption">{t('{n} of {max} public', { n: shown, max: space.scenes.length })}</span>
        </div>
        <ul className="lf-s3d__list">
          {space.scenes.map((s) => {
            const p = doc.points?.find((x) => x.id === s.pointId); if (!p) return null;
            const failed = s.omitted === 'no_capture';
            return (
              <SceneRow key={p.id} point={p} files={files} sub={sceneStatus(t, s, live)}>
                {failed && <Button size="sm" variant="primary" disabled={!space.target} onClick={() => setRetake(p.id)}>{t('Capture again')}</Button>}
                <span className="lf-s3d__public"><span className="lf-caption" aria-hidden>{p.hidden ? t('Private') : t('Public')}</span><Switch checked={!p.hidden} disabled={busy || saving} aria-label={t('Publish {name}', { name: p.title || t('Untitled scene') })} onChange={(e) => void run((d) => setHidden(d, p.id, !e.target.checked))} /></span>
              </SceneRow>
            );
          })}
        </ul>
        <p className="lf-caption">{t('With fewer than 2 public scenes only the tour button is hidden. You can still publish the work.')}</p>
      </section>
      {point && space.target && (
        <SceneEditor workId={workId} revisionId={space.target.revisionId} heading={t('Capture the scene again')} point={point} recapture transitionMs={null} onClose={() => setRetake(null)}
          onSave={async ({ point: next, file }) => { if (file) setAdded((f) => ({ ...f, [file.id]: file })); return run((d) => putPoint(d, next)); }} />
      )}
    </>
  );
}
