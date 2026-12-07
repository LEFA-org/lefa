// 템플릿 바꾸기 확인 (D4 MLQ02): 무엇이 남고 무엇이 템플릿 것으로 돌아가는지 (applyTemplate 'keep-content'가 정한 그대로).
// 스타일 · 정면은 남는다 (media-scene/style previewTemplateSwitchStyled). "Copy the project first"는 지금 모습을 복제본으로 남긴 뒤 이 프로젝트에서 바꾼다. 'blank'(목적 Blank)는 장면 하나의 빈 모습으로
import { CheckCircle2, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button, Dialog } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import { findStyle, previewTemplateSwitchStyled } from '@api/lib/media-scene/style';
import { findTemplate, type MediaTemplateSlug, type ModelInfo, type ProjectSnapshot, type TemplatePart } from '@api/lib/media-scene';

const PART_NAME: Record<TemplatePart, string> = {
  text: 'text', overlays: 'pictures on top', music: 'music', assets: 'photos and model', 'work-info': 'work name and creator', aspect: 'format', length: 'length',
  scenes: 'scene order and lengths', camera: 'camera', 'model-animation': 'model animation', transitions: 'transitions', background: 'background',
};
const list = (t: T, parts: TemplatePart[]) => new Intl.ListFormat(t.locale, { type: 'conjunction' }).format(parts.map((p) => t(PART_NAME[p])));

export function ChangeTemplateDialog({ snapshot, target, changes, hasBuildSteps, model = null, onCancel, onSwitch, onCopyFirst }: {
  snapshot: ProjectSnapshot; target: MediaTemplateSlug | 'blank' | null; changes: number; hasBuildSteps: boolean;
  /** 불러온 모델 정보 — 디렉터 템플릿은 이것으로 디테일을 고른다 (없으면 디테일 없이) */
  model?: ModelInfo | null;
  onCancel: () => void; onSwitch: (next: ProjectSnapshot) => void; onCopyFirst: (next: ProjectSnapshot) => Promise<void>;
}) {
  const t = useT(); const [copying, setCopying] = useState(false);
  const r = useMemo(() => (target ? previewTemplateSwitchStyled(snapshot, target, { hasBuildSteps, model }) : null), [snapshot, target, hasBuildSteps, model]);
  const tpl = target && target !== 'blank' ? findTemplate(target) : null;
  if (!r || (!tpl && target !== 'blank')) return null;
  const name = tpl ? t(tpl.name) : '';
  const copy = async () => { setCopying(true); try { await onCopyFirst(r.snapshot); } finally { setCopying(false); } };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onCancel(); }} size="md" title={tpl ? t('Switch to {name}?', { name }) : t('Start again from one plain scene?')} closeLabel={t('Close')}
      description={<>{changes === 0 ? t('You haven’t changed anything yet.') : changes === 1 ? t('You changed 1 thing in this video.') : t('You changed {n} things in this video.', { n: changes })}{' '}
        {tpl ? t('Switching templates keeps your content, but puts the scenes and camera back to the template’s own.') : t('Starting blank keeps your content, and replaces the scenes with one plain scene.')}</>}
      footer={<>
        <Button variant="ghost" loading={copying} onClick={() => void copy()}>{t('Copy the project first')}</Button>
        <Button variant="secondary" onClick={onCancel}>{t('Cancel')}</Button>
        <Button variant="primary" disabled={copying} onClick={() => onSwitch(r.snapshot)}>{tpl ? t('Switch template') : t('Start blank')}</Button>
      </>}>
      <ul className="lf-mq-switch">
        <li data-tone="success"><CheckCircle2 size={16} aria-hidden /><span>{t('Kept: {list}', { list: list(t, r.kept) })}</span></li>
        <li data-tone="warning"><TriangleAlert size={16} aria-hidden /><span>{t('Reset: {list}', { list: list(t, r.reset) })}</span></li>
        {r.style && <li data-tone="success"><CheckCircle2 size={16} aria-hidden /><span>{t('Style stays: {name}', { name: t(findStyle(r.style)!.name) })}</span></li>}
      </ul>
    </Dialog>
  );
}
