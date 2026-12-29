// 함께 보낼 진단 정보: 보낼 값을 그대로 보여 주고 항목별로 끈다. 끈 것은 보내지 않는다
import { Checkbox } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { browserOf, FEEDBACK_INCLUDES, maskIds, screenName, type FeedbackInclude } from '@api/lib/user-feedback-config';

export type Include = Record<FeedbackInclude, boolean>;
export const INCLUDE_DEFAULTS: Include = { page: true, stage: true, browser: true, errors: false, project: false };
export type Snapshot = { path: string; stage?: string; userAgent: string; viewport: string; language: string; errorCode?: string; logs: string[] };

const PROJECT_PAGE = /^\/(studio\/media\/projects|studio\/projects|projects)\/[0-9a-f-]{36}(\/|$)/i;
/** 이 화면에서 보낼 수 있는 항목. 값이 없는 것은 줄도 없다. 로그인하지 않으면 화면 · 브라우저만 */
const offered = (snap: Snapshot, member: boolean) => FEEDBACK_INCLUDES.filter((k) => (
  k === 'page' || k === 'browser' ? true
    : !member ? false
      : k === 'stage' ? !!snap.stage
        : k === 'errors' ? snap.logs.length > 0
          : PROJECT_PAGE.test(snap.path)
));
export const includedOf = (include: Include, snap: Snapshot, member: boolean) => offered(snap, member).filter((k) => include[k]);

const NAMES: Record<FeedbackInclude, string> = { page: 'Screen', stage: 'Step', browser: 'Browser', errors: 'Recent error messages', project: 'Project information' };

export function Diagnostics({ include, onChange, snap, member }: { include: Include; onChange: (i: Include) => void; snap: Snapshot; member: boolean }) {
  const t = useT();
  const value = (k: FeedbackInclude) => {
    if (k === 'page') return `${t(screenName(snap.path))} · ${maskIds(snap.path).replaceAll('[id]', '…')}`;
    if (k === 'stage') return snap.stage!.split('&').map((x) => { const at = /^at=(\d+)\/(\d+)$/.exec(x); return at ? t('Step {n} of {of}', { n: at[1]!, of: at[2]! }) : x; }).join(' · ');
    if (k === 'browser') { const b = browserOf(snap.userAgent); return `${b.browser} · ${b.os} · ${snap.viewport.replace('x', '×')}`; }
    if (k === 'errors') return t('{n} recorded · {last}', { n: snap.logs.length, last: snap.logs[snap.logs.length - 1]!.replace(/^\d\d:\d\d:\d\d /, '') });
    return t('ID and basic settings. Your model, photos and videos aren’t attached.');
  };
  return (
    <fieldset className="lf-fbk-box lf-fbk-diag">
      <legend>{t('Diagnostic information sent with this')}</legend>
      {member && <p className="lf-caption">{t('Unchecked items aren’t sent.')}</p>}
      {offered(snap, member).map((k) => (
        <Checkbox key={k} data-testid={`feedback-diag-${k}`} checked={include[k]} onChange={(e) => onChange({ ...include, [k]: e.target.checked })}
          label={<><span className="lf-fbk-diag__name">{t(NAMES[k])}</span><span className="lf-fbk-diag__value">{value(k)}</span></>} />
      ))}
    </fieldset>
  );
}
