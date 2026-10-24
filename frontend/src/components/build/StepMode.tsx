import { Alert, Button, EmptyState } from '@lefa/ui';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Loading } from '@/components/Loading';
import { useApi } from '@/lib/api';
import type { StepGraph } from '@/lib/types';
import './build.css';

const StepViewer = lazy(() => import('./StepViewer'));

const storageKey = (sessionId: string) => `lefa:build-step:${sessionId}`;
function readStep(sessionId: string): number {
  try { return Number(localStorage.getItem(storageKey(sessionId))) || 1; } catch { return 1; }
}
function writeStep(sessionId: string, n: number) {
  try { localStorage.setItem(storageKey(sessionId), String(n)); } catch { /* private mode: position just isn't remembered */ }
}

/**
 * 3D step mode inside Build Mode (ECO-05). Only mounted when the server reports a validated step graph.
 * The step position is remembered on this device; page progress (cross-device) stays with the PDF.
 */
export function StepMode({ sessionId, url, onFallback }: { sessionId: string; url: string; onFallback: (reason: string) => void }) {
  const r = useApi<StepGraph>(url.replace(/^\/api\/v1/, ''));
  const [step, setStep] = useState(() => readStep(sessionId));
  const [viewerError, setViewerError] = useState<string | null>(null);
  const onError = useCallback((m: string) => setViewerError(m), []);
  const total = r?.ok ? r.data.steps.length : 0;
  const go = useCallback((n: number) => {
    const next = Math.max(1, Math.min(total, n));
    setStep(next);
    writeStep(sessionId, next);
  }, [total, sessionId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
      if (e.key === 'ArrowRight') go(step + 1);
      if (e.key === 'ArrowLeft') go(step - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, step]);

  if (!r) return <Loading />;
  if (!r.ok) return <EmptyState title="3D 단계를 열 수 없어요" action={<Button variant="secondary" onClick={() => onFallback(r.error.message)}>설명서로 보기</Button>}>{r.error.message}</EmptyState>;
  const g = r.data;
  const current = g.steps[Math.min(step, total) - 1]!;
  const warnings = g.warnings.filter((w) => w.step === undefined || w.step === current.index);

  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-3)' }}>
      {viewerError || !g.modelUrl ? (
        <Alert tone="warning">
          {viewerError ?? '이 서버에는 3D 부품 라이브러리가 없어 모양을 그릴 수 없어요.'} 아래 단계별 부품 목록은 그대로 쓸 수 있어요.{' '}
          <button type="button" className="linklike" onClick={() => onFallback(viewerError ?? '3D 화면 없음')}>설명서로 보기</button>
        </Alert>
      ) : (
        <Suspense fallback={<div className="bld-viewer"><div className="bld-viewer__overlay">3D 화면 준비 중…</div></div>}>
          <StepViewer url={g.modelUrl} refs={g.steps.map((s) => s.refs)} step={current.index} onError={onError} />
        </Suspense>
      )}
      <div className="bm__bar">
        <Button variant="secondary" onClick={() => go(step - 1)} disabled={current.index <= 1} aria-label="이전 단계">이전 단계</Button>
        <span className="bm__count">{current.index} / {total}단계</span>
        <Button onClick={() => go(step + 1)} disabled={current.index >= total} aria-label="다음 단계">다음 단계</Button>
      </div>
      <section aria-live="polite" className="step-card">
        <h2 style={{ fontSize: 'var(--lefa-text-md)', margin: 0 }}>{current.index}단계{current.name && ` · ${current.name}`}</h2>
        {current.note && <p className="plain-text" style={{ margin: 0 }}>{current.note}</p>}
        <ul className="step-parts" aria-label="이번 단계에 넣는 부품">
          {current.parts.map((p) => (
            <li key={`${p.partId}-${p.colorId}`}>
              <span className="step-swatch" style={{ background: p.colorRgb ? `#${p.colorRgb.replace(/^#/, '')}` : 'transparent' }} aria-hidden />
              <span><strong>{p.quantity}×</strong> {p.partName ?? p.partId} <span className="lefa-muted mono">{p.partId}</span></span>
              <span className="lefa-muted">{p.colorName ?? `색 ${p.colorId}`}</span>
            </li>
          ))}
        </ul>
        {warnings.map((w, i) => (
          <p key={i} className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>
            ⚠ {w.message} <span style={{ fontSize: 'var(--lefa-text-xs)' }}>({w.source === 'litor' ? 'Litor 분석' : 'LEFA 자동 점검'} · {w.limit})</span>
          </p>
        ))}
      </section>
      <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-xs)' }}>
        3D 단계는 창작자가 Litor에서 보낸 단계 데이터가 이 버전의 모델 파일과 정확히 맞는지 확인한 뒤에만 보여요. 3D 단계 위치는 이 기기에만 기억돼요.
      </p>
    </div>
  );
}
