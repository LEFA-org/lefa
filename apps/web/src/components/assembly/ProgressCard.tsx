// "Your progress" 카드 (10-02): 이 버전에서 어디까지 만들었는지. 로그인하면 계정에 저장 — 어느 기기에서든 이어진다.
// 다른 버전의 진행은 이어 쓰지 않는다: 있으면 알리고, 그 버전을 열거나 이 버전을 새로 시작하게 한다
import { useEffect, useState } from 'react';
import { LinkButton } from '@/components/LinkButton';
import { rich } from '@/components/DocPage';
import { useT } from '@/lib/i18n';
import { Button, Progress } from '@/ui';
import { localOthers, type useBuildProgress } from './useBuildProgress';
import '@/styles/build.css';

export type OtherProgress = { number: number; step: number; total: number };
type P = ReturnType<typeof useBuildProgress>;
type Props = {
  projectId: string; revisionId: string; number: number; total: number; signedIn: boolean; progress: P;
  /** 서버에 있는 다른 버전의 진행 */
  others: OtherProgress[];
  /** 이 버전을 처음(1단계)부터 */
  onStart: () => void; loginHref: string; versionHref: (number: number) => string;
};

export function ProgressCard({ projectId, revisionId, number, total, signedIn, progress, others, onStart, loginHref, versionHref }: Props) {
  const t = useT();
  const { saved, device, failed, adopt, discard } = progress;
  // 로그인하지 않았으면 다른 버전의 진행도 이 기기에서 찾는다 (그린 뒤에)
  const [local, setLocal] = useState<OtherProgress[]>([]);
  useEffect(() => { setLocal(signedIn ? [] : localOthers(projectId, revisionId).map((x) => ({ number: x.number, step: x.step, total: x.total }))); }, [signedIn, projectId, revisionId, saved]);
  const elsewhere = (signedIn ? others : local).filter((o) => o.number !== number);
  return (
    <section className="lf-panel lf-proj-card" aria-label={t('Your progress')} data-revision={revisionId} data-saved={saved ?? undefined}>
      <h2 className="lf-proj-card__title">{t('Your progress')}</h2>
      <Progress value={saved ? Math.round((saved / total) * 100) : 0} label={t('Your progress')} />
      <p className="lf-caption" data-testid="progress-line">
        {saved ? t('Step {n} of {total}', { n: saved, total }) : t('Not started · {total} steps', { total })}
        {' · '}{t.ctx(signedIn ? 'saved to your account' : 'saved on this device', 'status')}
      </p>
      {!signedIn && <p className="lf-caption">{rich(t('<0>Log in</0> to keep your place on every device.'), [(c) => <a className="lf-link" href={loginHref}>{c}</a>])}</p>}
      {failed && <p className="lf-caption" role="status">{t('Couldn’t save just now — it will try again on the next step.')}</p>}
      {saved != null && saved > 1 && <div><Button variant="ghost" size="sm" onClick={onStart}>{t('Start over')}</Button></div>}

      {/* 로그인 전에 이 기기에 저장한 진행 → 계정으로 (계정에 이 버전의 진행이 없을 때만 묻는다) */}
      {device && (
        <div className="lf-buildnote" role="group" aria-label={t('Progress from this device')}>
          <p>{t('This device has progress on this version: step {n} of {total}.', { n: device.step, total })}</p>
          <div className="lf-row" style={{ gap: 8 }}><Button size="sm" variant="secondary" onClick={() => void adopt()}>{t('Add to my account')}</Button><Button size="sm" variant="ghost" onClick={discard}>{t('Not now')}</Button></div>
        </div>
      )}

      {elsewhere.map((o) => (
        <div key={o.number} className="lf-buildnote" role="group" aria-label={t('Progress on v{v}', { v: o.number })}>
          <p>{t('You were building v{v}: step {n} of {total}. Progress doesn’t carry over to other versions.', { v: o.number, n: o.step, total: o.total })}</p>
          <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
            <LinkButton href={versionHref(o.number)} size="sm" variant="secondary">{t('Open v{v}', { v: o.number })}</LinkButton>
            {saved == null && <Button size="sm" variant="ghost" onClick={onStart}>{t('Start v{v} from step 1', { v: number })}</Button>}
          </div>
        </div>
      ))}
    </section>
  );
}
