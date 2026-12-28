// 조립 모드 (10-05): 한 단계를 화면 가득 — 큰 그림(3D 또는 단계 이미지) · 이 단계의 부품 · 이전 / 다음 · 진행 막대 · 단계로 건너뛰기 · PDF.
// 단계를 넘길 때마다 진행을 저장해서 (10-02) 다시 들어오면 그 자리에서 이어진다. 화살표 키 · 휴대폰(390px)에서도 쓸 수 있다
import { FeedbackButton } from '@/components/feedback/Feedback';
import { ArrowLeft, ArrowRight, Check, FileText, ListOrdered, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { StepParts } from '@/components/assembly/StepParts';
import { StepStage } from '@/components/assembly/StepStage';
import { useBuildProgress } from '@/components/assembly/useBuildProgress';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/project-build';
import '@/styles/build.css';

export const clientLoader = apiClientLoader<typeof load>('project-build');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Build mode');

export default function BuildMode() {
  const d = useLoaderData<typeof clientLoader>();
  const t = useT();
  const total = d.steps.length;
  const [i, setI] = useState(d.step - 1);
  const [pdf, setPdf] = useState(false);
  const [hot, setHot] = useState<string[]>([]);
  const progress = useBuildProgress({ projectId: d.p.id, revisionId: d.sel.id, number: d.sel.number, total, signedIn: !!d.viewerId, serverStep: d.saved });
  const s = d.steps[i]!;
  const here = (n: number) => `/projects/${d.p.id}/build?v=${d.sel.number}&step=${n + 1}`;
  const exit = `/projects/${d.p.id}?tab=instructions&v=${d.sel.number}&step=${i + 1}`;

  // 주소의 step은 늘 지금 단계 (새로 고치거나 링크를 나눠도 그 자리) — 단계마다 기록이 쌓이지 않게 replace, 데이터는 다시 읽지 않는다
  const go = useCallback((n: number) => {
    const next = Math.min(Math.max(n, 0), total - 1);
    setI(next); progress.save(next + 1);
    try { history.replaceState(history.state, '', here(next)); } catch { /* 주소를 못 바꿔도 화면은 그대로 */ }
  }, [total, progress.save]); // eslint-disable-line react-hooks/exhaustive-deps

  // 로그인하지 않은 사람: 단계 없이 열면 이 기기에 저장한 단계에서 이어서 (로그인했으면 서버가 이미 보냈다)
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || d.viewerId || new URLSearchParams(location.search).has('step') || !progress.saved) return;
    resumed.current = true;
    if (progress.saved > 1 && progress.saved <= total) { setI(progress.saved - 1); try { history.replaceState(history.state, '', here(progress.saved - 1)); } catch { /* 위와 같다 */ } }
  }, [progress.saved]); // eslint-disable-line react-hooks/exhaustive-deps

  // 화살표 키: ← 이전 · → 다음 (입력 칸에서는 그 칸이 쓴다)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight' && !pdf) { e.preventDefault(); go(i + 1); }
      if (e.key === 'ArrowLeft' && !pdf) { e.preventDefault(); go(i - 1); }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [go, i, pdf]);

  const last = i === total - 1;
  return (
    <main className="lf-build" aria-label={t('Build mode')} data-step={i + 1} data-revision={d.sel.id}>
      <header className="lf-build__bar">
        <Link href={exit} className="lf-build__icon" aria-label={t('Exit build mode')}><X size={22} aria-hidden /></Link>
        <div className="lf-build__title">
          <b>{d.p.title}</b>
          <span className="lf-caption">v{d.sel.number}{d.sel.isCurrent ? ` · ${t('current')}` : ''} · {t('Step {n} of {total}', { n: i + 1, total })}</span>
        </div>
        <FeedbackButton />
        {d.pdf && (
          <button type="button" className="lf-build__pill" aria-pressed={pdf} onClick={() => setPdf(!pdf)}>
            {pdf ? <ListOrdered size={18} aria-hidden /> : <FileText size={18} aria-hidden />}<span>{pdf ? t('Steps') : 'PDF'}</span>
          </button>
        )}
      </header>
      <div className="lf-build__progress" role="progressbar" aria-label={t('Your progress')} aria-valuemin={1} aria-valuemax={total} aria-valuenow={i + 1} aria-valuetext={t('Step {n} of {total}', { n: i + 1, total })}>
        <span style={{ width: `${((i + 1) / total) * 100}%` }} />
      </div>

      {pdf && d.pdf ? (
        <section className="lf-build__pdf" aria-label={t('Instructions PDF')}>
          <iframe src={d.pdf.url} title={t('Instructions PDF')} />
          <a className="lf-build__open" href={d.pdf.url} target="_blank" rel="noreferrer">{t('Open the PDF in a new tab')}</a>
        </section>
      ) : (
        <div className="lf-build__body">
          <section className="lf-build__stage" aria-label={t('Step {n}', { n: i + 1 })}>
            <StepStage revisionId={d.sel.id} projectId={d.p.id} stepIndex={s.index} stepNo={i + 1} image={d.images[s.index]} has3d={d.has3d} hotIds={hot} edges={d.p.edges} fill />
          </section>
          <section className="lf-build__parts" aria-label={t('Parts in this step')}>
            <StepParts step={s} onHot={setHot} />
          </section>
        </div>
      )}

      <nav className="lf-build__nav" aria-label={t('Steps')}>
        <button type="button" className="lf-build__btn" onClick={() => go(i - 1)} disabled={i === 0}><ArrowLeft size={20} aria-hidden /><span>{t('Previous')}</span></button>
        <label className="lf-build__jump">
          <span className="lf-visually-hidden">{t('Jump to step')}</span>
          <select value={i} aria-label={t('Jump to step')} onChange={(e) => go(Number(e.target.value))}>
            {d.steps.map((_, n) => <option key={n} value={n}>{t('Step {n}', { n: n + 1 })} / {total}</option>)}
          </select>
        </label>
        {last
          ? <Link href={exit} className="lf-build__btn" data-primary><Check size={20} aria-hidden /><span>{t('Finish')}</span></Link>
          : <button type="button" className="lf-build__btn" data-primary onClick={() => go(i + 1)}><span>{t('Next')}</span><ArrowRight size={20} aria-hidden /></button>}
      </nav>
    </main>
  );
}
