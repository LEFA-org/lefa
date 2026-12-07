// 품질 점검 카드 (계획 3.4 · 문서 8장): 점수 줄 ("72 of 85 checkable points · advice only"), 고칠 것(rework) · 권고(advice) 두 묶음, 항목마다 Fix,
// "Fix all that can be fixed". 내보내기 화면과 편집기(대화상자)가 같이 쓴다 — 고치는 법은 부르는 쪽 (내보내기: 저장 + 되돌리기, 편집기: replace 한 번).
// 모양은 내보내기 화면의 "Before you export" 목록(lf-mx__checks · lf-mx__fix)을 그대로 쓴다. 점수와 항목은 내보내기를 막지 않는다
import { AlertTriangle, CircleAlert, Loader2, Wand2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/ui';
import { useT } from '@/lib/i18n';
import { CATEGORY_LABEL, type QualityItem, type QualityReport } from '@api/lib/media-scene/quality';
import '@/styles/media-export.css';
import '@/styles/media-check.css';

/** 표본 프레임: idle = 그리지 않는 곳(편집기), running · done · unavailable(WebGL 없음) · failed */
export type FrameCheckState = { state: 'idle' | 'running' | 'done' | 'unavailable' | 'failed'; count?: number };

type Props = {
  report: QualityReport;
  frames: FrameCheckState;
  /** 고침이 있는 항목의 Fix (busy면 누를 수 없다) */
  onFix: (item: QualityItem) => void;
  onFixAll: () => void;
  busy?: boolean;
  /** 고침이 없는 항목: 고치러 가는 곳 (내보내기 화면 → 편집기 링크, 편집기 → 그 자리로 옮기기) */
  manual?: (item: QualityItem) => ReactNode;
  /** 고친 뒤 되돌리기 줄 등 */
  footer?: ReactNode;
  headingLevel?: 'h2' | 'h3';
  /** false = 둘레(대화상자)가 이미 같은 제목을 보인다 */
  showTitle?: boolean;
};

export function QualityCard({ report, frames, onFix, onFixAll, busy = false, manual, footer, headingLevel = 'h2', showTitle = true }: Props) {
  const t = useT();
  const H = headingLevel;
  const rework = report.items.filter((x) => x.severity === 'rework');
  const advice = report.items.filter((x) => x.severity === 'advice');
  const fixable = report.items.filter((x) => x.fix).length;
  const notChecked = report.score.categories.filter((c) => !c.checked).map((c) => t(CATEGORY_LABEL[c.id]));
  const row = (it: QualityItem) => (
    <li key={it.id} data-state={it.severity === 'rework' ? 'error' : 'warn'} data-rule={it.rule} data-id={it.id} data-severity={it.severity} data-testid="quality-item">
      {it.severity === 'rework' ? <CircleAlert size={18} className="lf-mx__err" aria-label={t('Fix before you export')} /> : <AlertTriangle size={18} className="lf-mx__warn" aria-label={t('Could be better')} />}
      <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><span>{t(it.title, it.params)}</span><span className="lf-caption lf-mx__detail">{t(it.detail, it.params)}</span></span>
      {it.fix ? <button type="button" className="lf-mx__fix" disabled={busy} onClick={() => onFix(it)} aria-label={t('Fix: {item}', { item: t(it.title, it.params) })}>{t('Fix')}</button> : manual?.(it) ?? <span />}
    </li>
  );
  return (
    <section className="lf-mx__checks lf-mqc" {...(showTitle ? { 'aria-labelledby': 'mqc-title' } : { 'aria-label': t('Quality check') })} data-testid="quality-check">
      <div className="lf-mqc__head">
        {showTitle && <H id="mqc-title" className="lf-mx__label">{t('Quality check')}</H>}
        {fixable > 0 && <Button size="sm" variant="secondary" leadingIcon={<Wand2 size={14} />} loading={busy} disabled={busy} onClick={onFixAll} data-testid="quality-fix-all">{t('Fix all that can be fixed')}</Button>}
      </div>
      <p className="lf-mqc__score" data-testid="quality-score" data-points={report.score.points} data-possible={report.score.possible}>
        {t('{points} of {possible} checkable points · advice only', { points: report.score.points, possible: report.score.possible })}
      </p>
      <p className="lf-caption lf-mqc__frames" data-testid="quality-frames" data-state={frames.state} role="status">
        {frames.state === 'running' && <><Loader2 size={14} className="lf-spin" aria-hidden />{t('Checking a few frames…')}</>}
        {frames.state === 'done' && t('Frames checked on this device: {n}', { n: frames.count ?? 0 })}
        {frames.state === 'unavailable' && t('Frames: Not checked on this browser')}
        {frames.state === 'failed' && t('Couldn’t check the frames. The rest of the check still works.')}
        {frames.state === 'idle' && t('Frames are checked on the Export page.')}
      </p>
      {rework.length > 0 && <div className="lf-stack lf-mqc__group"><H className="lf-mqc__sub">{t('Fix before you export')}</H><ul>{rework.map(row)}</ul></div>}
      {advice.length > 0 && <div className="lf-stack lf-mqc__group"><H className="lf-mqc__sub">{t('Could be better')}</H><ul>{advice.map(row)}</ul></div>}
      {!report.items.length && <p className="lf-mqc__none">{t('Nothing to fix in what we can check.')}</p>}
      {notChecked.length > 0 && <p className="lf-caption">{t('Not checked: {list}', { list: notChecked.join(', ') })}</p>}
      <p className="lf-caption">{t('The score is advice. It never stops an export.')}</p>
      {footer}
    </section>
  );
}
