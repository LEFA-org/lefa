import { ArrowLeft, Check, EyeOff, TrendingDown, TrendingUp, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent } from 'react';
import { Progress, SegmentedControl } from '@/ui';
import type { Manifest, PartsFile } from '@lefa/model-package';
import type { InstanceState, ModelViewer, CameraState } from '@lefa/viewer';
import { Button } from '@/ui';
import { useT } from '@/lib/i18n';
import type { Proposal } from '@api/lib/parts/savings';
import { changeOf, explainOf, Impact, titleOf, type SavingsActions } from './Savings';

// 3D에서 확인 (D38 S3-A2 · PRD S3): 바뀌는 부품만 강조하고 나머지는 반투명으로, 원본과 변경 후를 같은 카메라에서 바꿔 본다.
// 적용 · 원본 유지 · 실행 취소 · 원본 조건으로 돌아가기는 여기서도 한다. 닫으면 열었던 버튼으로 초점이 돌아오고 스크롤 위치는 그대로다 (화면 위에 덮은 것이라 주소가 바뀌지 않는다).
// 3D를 못 읽거나 바뀌는 부품을 알 수 없으면 목록만 보여 주고, 색 · 금형을 바꾸는 일괄 적용은 막는다 (모양이 어떻게 보이는지 확인하지 못한 채 바꾸지 않는다).

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
/** 닫았다 다시 열면 이전 카메라로 (같은 화면에서 이어 본다) */
const lastCamera = new Map<string, CameraState>();
const SEE_THROUGH = 0.1;

export function SavingsCheck({ p, revisionId, rgb, fmt, a, hasApplied, onClose, returnTo, listId }: {
  p: Proposal; revisionId: string | null; rgb: Record<number, string>; fmt: (n: number) => string; a: SavingsActions; hasApplied: boolean; onClose: () => void; returnTo: { current: HTMLElement | null }; listId: string;
}) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null); const host = useRef<HTMLDivElement>(null); const viewer = useRef<ModelViewer | null>(null);
  const close = useRef(onClose); close.current = onClose;
  const [progress, setProgress] = useState(0); const [ready, setReady] = useState(false); const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<'before' | 'after'>('after');
  const [ids, setIds] = useState<string[]>([]);
  const canShow = !!revisionId && p.instances.length > 0 && !failed;
  const tint = p.kind === 'colour' && p.to.color !== null ? rgb[p.to.color] : undefined;

  // 열면 초점이 안으로, 닫으면 연 버튼으로. 뒤 화면은 굴리지 않는다 (스크롤 위치는 그대로 남는다)
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
    const back = returnTo.current; const html = document.documentElement; const was = html.style.overflow; html.style.overflow = 'hidden';
    return () => { html.style.overflow = was; back?.focus({ preventScroll: true }); };
  }, [returnTo]);
  const onKeyDown = (e: RKeyboardEvent) => {
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); close.current(); return; }
    if (e.key !== 'Tab' || !root.current) return;
    const all = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
    if (!all.length) return;
    const first = all[0]!; const last = all[all.length - 1]!;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  // 모델 읽기: 이 버전의 3D 패키지 (계획을 만들 때의 버전 — 바뀌는 부품 번호가 그 버전의 것이다)
  useEffect(() => {
    if (!revisionId || !p.instances.length) return;
    let cancelled = false; let v: ModelViewer | null = null; const base = `/api/revisions/${revisionId}`;
    setReady(false); setFailed(false);
    (async () => {
      try {
        const get = async (f: string) => { const r = await fetch(`${base}/${f}`); if (!r.ok) throw new Error(); return r.json(); };
        const [manifest, parts] = await Promise.all([get('manifest.json') as Promise<Manifest>, get('parts.json') as Promise<PartsFile>]);
        if (cancelled || !host.current) return;
        const { ModelViewer } = await import('@lefa/viewer');
        v = new ModelViewer(host.current); viewer.current = v;
        await v.load(`${base}/model.glb`, manifest, parts, null, (f) => !cancelled && setProgress(f));
        if (cancelled) return;
        const saved = lastCamera.get(listId); if (saved) v.setCamera(saved);
        setIds(parts.instances.map((i) => i.id)); setReady(true);
      } catch { if (!cancelled) setFailed(true); }
    })();
    return () => { cancelled = true; if (v) { lastCamera.set(listId, v.getCamera()); v.dispose(); } viewer.current = null; };
  }, [revisionId, p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 바뀌는 부품만 또렷하게, 나머지는 반투명으로. 변경 후는 새 색을 입혀서 (색을 바꾸는 제안만)
  useEffect(() => {
    const v = viewer.current; if (!v || !ready) return;
    const keep = new Set(p.instances);
    const states: Record<string, InstanceState> = {};
    for (const id of ids) if (!keep.has(id)) states[id] = { offset: [0, 0, 0], rotation: [0, 0, 0, 1], visible: true, opacity: SEE_THROUGH };
    v.setInstanceStates(states, { ids: p.instances, dimOthers: 0, amount: 1 });
    v.setTints(mode === 'after' && tint ? new Map(p.instances.map((id) => [id, tint])) : new Map());
  }, [ready, mode, p.id, ids, tint]); // eslint-disable-line react-hooks/exhaustive-deps

  const title = t('Check in 3D · {change}, {pieces}', { change: changeOf(t, p), pieces: t.plural(p.qty, 'piece') });
  const applied = p.status === 'applied'; const pending = (k: string) => a.busy === `${k}:${p.id}`; const lock = a.busy !== null;
  // 3D로 확인하지 못하면 색을 바꾸는 일괄 적용은 막는다 (모양이 어떻게 보이는지 모른 채 바꾸지 않는다). 모양이 같은 제안(중고 · 번호만 바뀜)은 목록만으로 적용할 수 있다
  const blocked = !canShow && p.kind === 'colour';
  const sw = (c: number | null) => <span className="lf-swatch lf-swatch--sm" style={{ background: c !== null ? rgb[c] ?? 'transparent' : 'transparent' }} aria-hidden />;
  return (
    <div className="lf-svc" role="dialog" aria-modal="true" aria-labelledby="svc-t" ref={root} onKeyDown={onKeyDown} data-testid="sv-check-view">
      <header className="lf-svc__head">
        <button type="button" className="lf-svc__back" onClick={onClose} data-first data-testid="sv-back"><ArrowLeft size={16} aria-hidden />{t('Back to my plan')}</button>
        <h2 id="svc-t" className="lf-svc__title">{title}</h2>
        <button type="button" className="lf-svc__x" onClick={onClose} aria-label={t('Close')}><X size={20} aria-hidden /></button>
      </header>
      <div className="lf-svc__body">
        <div className="lf-svc__main">
          <div className="lf-svc__stage" aria-label={t('3D view')}>
            <div ref={host} className="lf-svc__canvas" data-testid="sv-canvas" />
            {canShow && <div className="lf-svc__toggle"><SegmentedControl aria-label={t.ctx('Compare', 'savings')} size="sm" value={mode} onValueChange={(v) => setMode(v as 'before' | 'after')} options={[{ value: 'before', label: t.ctx('Original', 'savings') }, { value: 'after', label: t.ctx('After change', 'savings') }]} /></div>}
            {canShow && ready && <span className="lf-svc__chip"><EyeOff size={14} aria-hidden />{t('Other parts are shown see-through')}</span>}
            {canShow && !ready && <div className="lf-svc__load"><Progress value={Math.round(progress * 100)} label={t('Loading the 3D model')} /></div>}
            {!canShow && (
              <div className="lf-svc__list" data-testid="sv-nolist">
                <p className="lf-svc__none">{failed ? t('Couldn’t load the 3D model. Check your connection and try again.') : t('This list isn’t linked to a 3D model, so there is nothing to show here.')}</p>
                <dl><div><dt>{t('Part')}</dt><dd>{p.name} · {p.from.itemId}</dd></div><div><dt>{t.ctx('Quantity', 'savings')}</dt><dd>{t.plural(p.qty, 'piece')}</dd></div></dl>
              </div>
            )}
          </div>
          <p className="lf-svc__foot">{t('Closing this brings back the earlier camera and scroll position.')}</p>
        </div>
        <aside className="lf-svc__panel" aria-label={t.ctx('What changes', 'savings')}>
          <span className="lf-svc__lbl">{t.ctx('What changes', 'savings')}</span>
          <h3 className="lf-svc__h">{titleOf(t, p)}</h3>
          <p className="lf-svc__swap">
            {p.kind === 'colour' ? <>{sw(p.from.color)}<span aria-hidden>→</span>{sw(p.to.color)}<span>{p.name} · {p.to.itemId}</span></>
              : <><span>{changeOf(t, p)}</span><span className="lf-svc__sep" aria-hidden>·</span><span>{p.name}</span></>}
          </p>
          {p.saving !== null && p.saving < 0 && <p className="lf-svc__sav" data-testid="sv-check-saving" data-more>{<TrendingUp size={20} aria-hidden />}<span>{`+${fmt(-p.saving)} `}{t('Extra cost')}</span></p>}
          {p.saving !== null && p.saving > 0 && <p className="lf-svc__sav" data-testid="sv-check-saving"><TrendingDown size={20} aria-hidden /><span>{p.scope === 'partial' ? t('Saves about {amount} on the {kinds} that can be compared', { amount: fmt(p.saving), kinds: t.plural(p.kinds, 'kind') }) : t('Saves about {amount}', { amount: fmt(p.saving) })}</span></p>}
          <Impact p={p} />
          <p className="lf-sv__cap">{explainOf(t, p)}</p>
          <hr className="lf-svc__hr" />
          {applied
            ? <p className="lf-sv__state" role="status"><Check size={14} aria-hidden />{t('Applied to my purchase list')}</p>
            : <>
              <Button variant="primary" size="lg" loading={pending('apply')} disabled={lock || blocked || a.stale} onClick={async () => { if (await a.apply(p.id)) close.current(); }} data-testid="sv-check-apply">{t('Apply this change')}</Button>
              <Button variant="secondary" size="lg" loading={pending('keep')} disabled={lock} onClick={async () => { if (await a.keep(p.id)) close.current(); }} data-testid="sv-check-keep">{t('Keep original')}</Button>
            </>}
          <div className="lf-svc__undo">
            <div className="lf-svc__undorow">
              <Button variant="ghost" size="sm" disabled={!applied || lock} loading={pending('undo')} onClick={() => void a.undo(p.id)} data-testid="sv-check-undo">{t.ctx('Undo', 'savings')}</Button>
              <Button variant="ghost" size="sm" disabled={!hasApplied || lock} loading={a.busy === 'reset'} onClick={() => void a.reset()} data-testid="sv-check-reset">{t('Back to the original conditions')}</Button>
            </div>
            {!applied && <p className="lf-sv__cap">{t('Available after you apply it.')}</p>}
            {!applied && a.stale && <p className="lf-sv__cap" data-testid="sv-check-stale">{t('Based on an earlier plan. Plan again, then apply.')}</p>}
          </div>
          <p className="lf-sv__cap">{t('If 3D can’t be shown, only the list of parts to change is shown and bulk colour or mould changes are blocked.')}</p>
        </aside>
      </div>
    </div>
  );
}
