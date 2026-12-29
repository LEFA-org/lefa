// 작업실 S02: 편집 화면 오른쪽 위의 저장 상태 (저장 단추 자리). 실패하면 다시 시도 · 사본으로 저장, 충돌이면 비교해 보기
import { CloudAlert, CloudCheck, CloudOff, CloudUpload } from 'lucide-react';
import { Alert, Button } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { agoText } from './Bits';
import type { Autosave } from './useAutosave';

export function SaveStatus({ auto, onCompare }: { auto: Autosave; onCompare: () => void }) {
  const t = useT();
  const [Icon, label] = auto.state === 'conflict' ? [CloudAlert, t('Changed in another tab')]
    : auto.state === 'failed' ? [CloudOff, t('Couldn’t save')]
    : auto.state === 'saved' ? [CloudCheck, t('Saved · {ago}', { ago: agoText(t, auto.savedAt) })]
    : [CloudUpload, t('Saving…')];
  return (
    <span className="lf-wk__save" data-state={auto.state} data-testid="work-save">
      <Icon size={16} aria-hidden /><span role="status">{label}</span>
      {auto.state === 'conflict' && <Button size="sm" variant="secondary" onClick={onCompare}>{t('Compare both')}</Button>}
    </span>
  );
}

/** 저장에 실패했을 때 (시안 5-S02-자동저장-새작품-상태): 쓴 글은 화면에 남는다 */
export function SaveFailed({ auto, onCopy, copying }: { auto: Autosave; onCopy: () => void; copying: boolean }) {
  const t = useT();
  const reasons = [...new Set(Object.values(auto.errors))];
  return (
    <Alert tone="danger" title={t('Couldn’t save your changes')} data-testid="work-save-failed">
      <span className="lf-stack" style={{ gap: 8 }}>
        <span>{reasons.length ? reasons.map((r) => t(r!)).join(' ') : t('What you wrote is still on this screen.')}</span>
        <span className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          <Button size="sm" variant="secondary" onClick={auto.retry}>{t('Try again')}</Button>
          <Button size="sm" variant="secondary" loading={copying} onClick={onCopy}>{t('Save as a copy')}</Button>
        </span>
      </span>
    </Alert>
  );
}
