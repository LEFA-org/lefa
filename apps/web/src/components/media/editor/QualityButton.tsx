// 편집기의 품질 점검 (계획 3.4): 미리보기 위 도구 줄의 "Quality" → 대화상자에 내보내기 화면과 같은 카드. 고침은 replace 한 번 — 되돌리기(⌘Z) 한 단계,
// "Fix all that can be fixed"도 한 단계. 고침이 없는 항목은 "Show"로 그 글자 · 장면을 고르고 그 프레임으로 옮긴다. 표본 프레임은 내보내기 화면에서만 그린다
import { Gauge } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button, Dialog, useToast } from 'ultima-ds';
import { QualityCard } from '@/components/media/QualityCard';
import { useT } from '@/lib/i18n';
import { textFormatter } from '@/lib/media/text-format';
import type { Bounds, MediaAspect, ProjectSnapshot } from '@api/lib/media-scene';
import { applyQualityFix, fixAllQuality, runQualityCheck, type QualityItem } from '@api/lib/media-scene/quality';
import type { PhotoDims } from '@api/lib/media-scene/photo-edit';
import type { EditorOp, EditorSelection, OpOutcome } from './panels';

type Props = {
  snapshot: ProjectSnapshot; aspect: MediaAspect; bounds: Bounds | null;
  dispatch: (op: EditorOp) => OpOutcome; select: (s: EditorSelection) => void; seek: (frame: number) => void;
  report: (r: OpOutcome) => void;
  /** 사진 자산의 원본 크기 (잘림 · 흐려짐 점검) */
  photos?: PhotoDims;
};

export function QualityButton({ snapshot, aspect, bounds, dispatch, select, seek, report, photos }: Props) {
  const t = useT(); const { toast } = useToast(); const [open, setOpen] = useState(false);
  const format = useMemo(() => textFormatter(t), [t]);
  const result = useMemo(() => (open ? runQualityCheck({ snapshot, aspect, bounds, format, ...(photos ? { photos } : {}) }) : null), [open, snapshot, aspect, bounds, format, photos]);
  const replace = (next: ProjectSnapshot) => { if (next !== snapshot) report(dispatch({ type: 'replace', snapshot: next })); else toast({ title: t('This one can’t be fixed automatically.'), tone: 'info' }); };
  const fix = (it: QualityItem) => { const r = applyQualityFix(snapshot, it.fix!, { aspect, bounds, format, ...(photos ? { photos } : {}) }); replace(r.ok ? r.snapshot : snapshot); };
  const show = (it: QualityItem) => {
    const track = snapshot.tracks.find((x) => x.clips.some((c) => c.id === it.targetId));
    if (track) select({ kind: 'clip', id: it.targetId!, trackId: track.id });
    else if (it.targetId && snapshot.scenes.some((x) => x.id === it.targetId)) select({ kind: 'scene', id: it.targetId });
    if (it.frame !== undefined) seek(it.frame);
    setOpen(false);
  };
  return (
    <>
      <Button size="sm" variant="ghost" leadingIcon={<Gauge size={14} />} onClick={() => setOpen(true)} data-testid="editor-quality">{t('Quality check')}</Button>
      <Dialog open={open} onOpenChange={setOpen} title={t('Quality check')} description={t('Advice for this video. It never stops an export.')}>
        {result && <QualityCard report={result} frames={{ state: 'idle' }} onFix={fix} onFixAll={() => replace(fixAllQuality({ snapshot, aspect, bounds, format, ...(photos ? { photos } : {}) }).snapshot)} headingLevel="h3" showTitle={false}
          manual={(it) => (it.targetId ? <button type="button" className="lf-mx__fix" onClick={() => show(it)}>{t('Show')}</button> : null)} />}
      </Dialog>
    </>
  );
}
