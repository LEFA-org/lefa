// 편집기 위 내보내기 패널 (D5 ED09 고르기 · ED09b 만드는 중 · ED10 다 됨 · EDM05 휴대폰 시트). 편집기 셸이 ?export=1일 때 붙인다:
// <ExportPanelHost projectId open onClose />. 데이터는 스스로 받는다 (내보내기 · 작업 로더를 그대로 — 고르기는 ExportConfigure, 작업은 ExportJob, 페이지와 같은 것).
// - 오른쪽 420px 패널 (640px 아래는 아래 시트): 대화상자처럼 초점을 가두고 Esc · 바깥(어둡게 덮은 편집기) 누르기 · 닫기로 닫는다. 닫으면 연 단추로 초점을 돌린다
// - 몸만 스크롤하고 Start · Cancel export · Make another size는 아래에 붙는다. 움직임 줄이기면 미끄러지지 않는다
// - 작업을 시작하면 주소에 &job=<id>를 둔다 (history.replaceState): 새로 고치면 셸이 패널을 다시 열고 그 작업의 "This one stopped" · Try again이 보인다
// - 셸 주소의 kind · frame · aspect(예전 /export 주소의 것)를 내보내기 로더에 그대로 넘긴다
import { Loader2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { Alert, Button, IconButton } from '@/ui';
import { loadUrl, unwrap, type Loaded } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { runOf } from '@/lib/media/runner';
import { useSearchParams } from '@/lib/navigation';
import { decode, type Envelope, type LoadFn } from '@api/wire';
import type { JobPhase } from '@api/lib/media-export';
import { ExportConfigure, type ExportData } from './ExportConfigure';
import { ExportJob, type JobData } from './ExportJob';
import '@/styles/media-export.css';
import '@/styles/media-d5-exportpanel.css';

/** 편집기에서 내보내기 패널을 여는 주소 (예전 /export 주소는 셸이 여기로 돌린다) */
export const exportPanelHref = (projectId: string) => `/studio/media/projects/${projectId}/edit?export=1`;

/** 이 탭에서 패널이 시작한 작업 (프로젝트마다): 패널을 닫았다 다시 열어도 만드는 중이면 그 작업을 보인다 */
const lastJob = new Map<string, string>();
/** 시트를 이만큼 끌어 내리면 닫는다 (px) */
const DRAG_CLOSE = 96;
const RUNNING: JobPhase[] = ['queued', 'loading', 'rendering', 'encoding'];

async function fetchLoad<F extends LoadFn>(name: string, path: string, params: Record<string, string>): Promise<Loaded<F>> {
  const res = await fetch(loadUrl(name, new URL(path, location.origin), params), { credentials: 'same-origin' });
  return unwrap(decode<Envelope<Loaded<F>>>(await res.text()));
}
const visible = (el: HTMLElement) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), video[controls], [tabindex]:not([tabindex="-1"])';

export function ExportPanelHost({ projectId, open, onClose }: { projectId: string; open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <ExportPanel key={projectId} projectId={projectId} onClose={onClose} />;
}

function ExportPanel({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const t = useT(); const sp = useSearchParams();
  const [jobId, setJobIdState] = useState<string | null>(() => {
    const fromUrl = sp.get('job'); if (fromUrl && /^[0-9a-f-]{36}$/.test(fromUrl)) return fromUrl;
    const mine = lastJob.get(projectId); return mine && runOf(mine) ? mine : null;
  });
  const [conf, setConf] = useState<ExportData | null>(null);
  const [job, setJob] = useState<JobData | null>(null);
  const [error, setError] = useState(false);
  const [round, setRound] = useState(0); // 고르기를 다시 받는다 (Make another size · 다시 시도)
  const [phase, setPhase] = useState<JobPhase | null>(null);
  const root = useRef<HTMLDivElement>(null); const closeBtn = useRef<HTMLButtonElement>(null);
  const want = useRef(jobId); want.current = jobId;
  const query = ['kind', 'frame', 'aspect'].map((k) => [k, sp.get(k)] as const).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&');

  /** 작업을 바꾼다 (null = 고르기로). 주소의 job도 같이 — 새로 고침 뒤 되살리기 */
  const setJobId = useCallback((id: string | null) => {
    setJobIdState(id); setJob(null); setPhase(null); setError(false);
    if (id) lastJob.set(projectId, id); else lastJob.delete(projectId);
    const u = new URL(location.href);
    if (id) u.searchParams.set('job', id); else u.searchParams.delete('job');
    history.replaceState(history.state, '', u);
  }, [projectId]);

  // 고르기 데이터 (작업이 없을 때)
  useEffect(() => {
    if (jobId) return;
    let live = true; setConf(null); setError(false);
    fetchLoad<typeof import('@api/loaders/studio-media-project-export').load>('studio-media-project-export', `/studio/media/projects/${projectId}/export${query ? `?${query}` : ''}`, { id: projectId })
      .then((d) => { if (live) setConf(d); }, () => { if (live) setError(true); });
    return () => { live = false; };
  }, [jobId, projectId, round]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 작업 데이터 (다시 읽기도 같은 것 — 받는 동안 지금 것을 그대로 보인다) */
  const refreshJob = useCallback(() => {
    const id = want.current; if (!id) return;
    fetchLoad<typeof import('@api/loaders/studio-media-project-job').load>('studio-media-project-job', `/studio/media/projects/${projectId}/exports/${id}`, { id: projectId, jobId: id })
      .then((d) => { if (want.current === id) setJob(d); }, () => {
        // 없는 작업(지워짐 · 남의 것 · 잘못된 주소)이면 고르기로, 연결이 끊겼으면 알린다
        if (want.current !== id) return;
        if (!navigator.onLine) setError(true); else setJobId(null);
      });
  }, [projectId, setJobId]);
  useEffect(() => { if (jobId) refreshJob(); }, [jobId, refreshJob]);

  // 열 때: 닫기 단추로 초점, 닫을 때: 연 곳(없으면 위 막대의 Export)으로 돌린다
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    closeBtn.current?.focus();
    // 뒤 페이지는 스크롤하지 않는다 (스크롤 막대 자리도 비운다 — 패널이 화면 오른쪽 끝에 붙는다)
    // (globals.css의 scrollbar-gutter: stable이 남기는 빈 띠도 — 편집기는 스크롤하지 않는다)
    const html = document.documentElement; const was = [html.style.overflow, html.style.scrollbarGutter] as const;
    html.style.overflow = 'hidden'; html.style.scrollbarGutter = 'auto';
    return () => {
      [html.style.overflow, html.style.scrollbarGutter] = was;
      const back = opener?.isConnected && visible(opener) ? opener : [...document.querySelectorAll<HTMLElement>('[data-export-trigger]')].find(visible);
      back?.focus();
    };
  }, []);
  // 초점 가두기 · Esc (패널 안에서만 — 확인 대화상자가 위에 뜨면 그쪽이 처리한다)
  const onKeyDown = (e: RKeyboardEvent) => {
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab' || !root.current) return;
    const all = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
    if (!all.length) return;
    const first = all[0]!; const last = all[all.length - 1]!;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  // 휴대폰 시트: 손잡이를 끌어 내리면 닫는다 (손잡이는 누르면 닫히는 단추이기도 하다 — 끌기만 되는 조작은 없다)
  const drag = useRef<{ y: number; dy: number } | null>(null);
  const onDown = (e: RPointerEvent<HTMLButtonElement>) => { drag.current = { y: e.clientY, dy: 0 }; e.currentTarget.setPointerCapture(e.pointerId); };
  const onMove = (e: RPointerEvent<HTMLButtonElement>) => {
    const d = drag.current; if (!d || !root.current) return;
    d.dy = Math.max(0, e.clientY - d.y); root.current.style.transform = d.dy ? `translateY(${d.dy}px)` : '';
  };
  const onUp = () => {
    const d = drag.current; drag.current = null; if (!d || !root.current) return;
    root.current.style.transform = '';
    if (d.dy > DRAG_CLOSE) onClose();
  };
  const onHandleClick = () => { if (!drag.current) onClose(); };

  const running = !!jobId && (phase === null || RUNNING.includes(phase));
  const title = running && phase ? t('Exporting') : t.ctx('Export', 'media');
  return (
    <div className="lf-xp" data-testid="export-panel">
      <div className="lf-xp__scrim" aria-hidden onClick={onClose} />
      <div ref={root} className="lf-xp__panel" role="dialog" aria-modal="true" aria-labelledby="xp-title" onKeyDown={onKeyDown} data-job={jobId ?? undefined} data-phase={phase ?? undefined}>
        <button type="button" className="lf-xp__handle" aria-label={t('Close')} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onClick={onHandleClick}><span aria-hidden /></button>
        <div className="lf-xp__head">
          <h2 id="xp-title" className="lf-xp__title">{title}</h2>
          <IconButton ref={closeBtn} variant="ghost" size="md" aria-label={t('Close')} icon={<X size={20} />} onClick={onClose} data-testid="export-panel-close" />
        </div>
        {error ? (
          <div className="lf-mx__body">
            <Alert tone="danger" title={t('Couldn’t open Export. Check your connection and try again.')}>
              <Button variant="secondary" onClick={() => { setError(false); if (jobId) refreshJob(); else setRound((r) => r + 1); }}>{t('Try again')}</Button>
            </Alert>
          </div>
        ) : jobId && job ? (
          <ExportJob key={job.job.id} data={job} variant="panel" refresh={refreshJob} onJob={setJobId} onPhase={setPhase} onClose={onClose}
            onSettings={() => { setJobId(null); setRound((r) => r + 1); }} />
        ) : !jobId && conf ? (
          <ExportConfigure key={round} d={conf} variant="panel" onStarted={setJobId} onEdit={onClose} />
        ) : (
          <div className="lf-mx__body"><p className="lf-xp__loading" role="status"><Loader2 size={20} className="lf-spin" aria-hidden />{t('Loading…')}</p></div>
        )}
      </div>
    </div>
  );
}
