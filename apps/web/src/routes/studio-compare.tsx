import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Switch } from 'ultima-ds';
import type { ModelViewer } from '@lefa/viewer';
import Link from '@/components/Link';
import { CompareStage } from '@/components/studio/CompareStage';
import { EdgesControl, useEdgeChoice } from '@/components/EdgesControl';
import { apiClientLoader } from '@/lib/api';
import { useViewerQuality } from '@/lib/viewer-quality';
import { studioTitle } from '@/lib/meta';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import { NativeSelect, Tag } from '@/ui';
import type { load } from '@api/loaders/studio-compare';

export const clientLoader = apiClientLoader<typeof load>('studio-compare');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Compare versions');

// 바뀐 부품의 색: 더해짐 · 빠짐 · 바뀜 (3D 칸과 목록 태그가 같은 색)
const TINT = { added: '#30a46c', removed: '#e5484d', changed: '#f5a524' } as const;
const KIND: Record<string, [string, 'success' | 'danger' | 'warning']> = { added: ['Added', 'success'], removed: ['Removed', 'danger'], changed: ['Changed', 'warning'] };
const CHANGE: Record<string, string> = { moved: 'moved', recolored: 'colour', replaced: 'different part' };
const WHY: Record<string, string> = { removed: 'Removed — needs a new part', replaced: 'Replaced', moved: 'Moved', recolored: 'Changed colour', no_stable_id: 'Part not matched' };

export default function CompareVersions() {
  const { p, versions, a, b, result, error } = useLoaderData<typeof clientLoader>();
  const sp = useSearchParams(); const path = usePathname(); const router = useRouter(); const t = useT();
  const go = (k: 'a' | 'b', v: string) => { const q = new URLSearchParams(sp); q.set(k, v); router.replace(`${path}?${q}`, { scroll: false }); };
  const va = useRef<ModelViewer | null>(null); const vb = useRef<ModelViewer | null>(null);
  const [sync, setSync] = useState(true); const [loaded, setLoaded] = useState(0);
  // 테두리 (VE07): 단추 하나가 두 뷰어에 같이 — 같은 조건으로 비교한다. 이 기기에 기억한다
  const edges = useEdgeChoice();
  // 품질도 두 칸이 같이: 어느 한쪽이 큰 모델이면 자동은 둘 다 Standard
  const quality = useViewerQuality();
  const [picked, setPicked] = useState<number | null>(null);
  const tints = useMemo(() => {
    const A = new Map<string, string>(); const B = new Map<string, string>();
    for (const c of result?.changes ?? []) { for (const id of c.idsA) A.set(id, TINT[c.kind]); for (const id of c.idsB) B.set(id, TINT[c.kind]); }
    return { A, B };
  }, [result]);
  // 카메라 맞추기: 한쪽을 돌리면 다른 쪽도 (되먹임을 막는 깃발)
  useEffect(() => {
    const x = va.current; const y = vb.current; if (!sync || !x || !y) return;
    let busy = false;
    const link = (from: ModelViewer, to: ModelViewer) => () => { if (busy) return; busy = true; to.setCamera(from.getCamera()); busy = false; };
    const ab = link(x, y); const ba = link(y, x);
    x.controls.addEventListener('change', ab); y.controls.addEventListener('change', ba);
    y.setCamera(x.getCamera());
    return () => { x.controls.removeEventListener('change', ab); y.controls.removeEventListener('change', ba); };
  }, [sync, loaded]);
  useEffect(() => { quality.setHeavy(!!(va.current?.heavy || vb.current?.heavy)); }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const focus = (i: number) => {
    const c = result?.changes[i]; if (!c) return; setPicked(i);
    const one = (v: ModelViewer | null, ids: string[]) => { if (!v) return; v.select(ids[0] ?? null); if (ids[0]) v.focus(ids[0]); };
    one(va.current, c.idsA); if (!sync || !c.idsA.length) one(vb.current, c.idsB); else vb.current?.select(c.idsB[0] ?? null);
  };
  const opts = versions.map((v) => [String(v.number), `v${v.number}${v.isCurrent ? ` · ${t('current')}` : ''}${v.label ? ` · ${v.label}` : ''}`] as [string, string]);
  const label = (n: number) => { const v = versions.find((x) => x.number === n); return `v${n}${v?.isCurrent ? ` · ${t('current')}` : ''}`; };
  return (
    <div className="lf-stack lf-cmp" style={{ gap: 16 }}>
      <div className="lf-row lf-row--between lf-row--wrap">
        <div className="lf-row" style={{ gap: 10 }}>
          <Link href={`/studio/projects/${p.id}/versions`} aria-label={t('Back to model versions')} className="lf-row"><ArrowLeft size={18} /></Link>
          <h1 className="lf-title">{t('Compare versions')}</h1>
          <span className="lf-caption">{p.title}</span>
        </div>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          {result && <EdgesControl look="labelled" placement="down" value={edges.mode} onChange={edges.choose} note="Applies to both versions, so you compare like with like."
            quality={{ choice: quality.choice, effective: quality.effective, onChange: quality.choose }} />}
          <NativeSelect aria-label={t.ctx('First version', 'compare')} value={String(a)} onChange={(e) => go('a', e.currentTarget.value)}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect>
          <ArrowRight size={14} aria-hidden />
          <NativeSelect aria-label={t('Second version')} value={String(b)} onChange={(e) => go('b', e.currentTarget.value)}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect>
          <label className="lf-row" style={{ gap: 8 }}><Switch checked={sync} onChange={(e) => setSync(e.currentTarget.checked)} aria-label={t('Sync camera')} /><span style={{ fontSize: 14 }}>{t('Sync camera')}</span></label>
        </div>
      </div>
      {error && <Alert tone="info" title={error} />}
      {result && <>
        <div className="lf-row lf-row--wrap" style={{ gap: 6 }}>
          <Tag color="success" dot>{t('+{n} added', { n: result.summary.added })}</Tag><Tag color="danger" dot>{t('−{n} removed', { n: result.summary.removed })}</Tag><Tag color="warning" dot>{t('{n} changed', { n: result.summary.changed })}</Tag>
          <Tag color="neutral">{t('{bricks} in v{v}', { bricks: t.plural(result.summary.parts, 'brick'), v: result.b.number })}</Tag>
        </div>
        <div className="lf-cmp__pair">
          <CompareStage revisionId={result.a.id} label={label(result.a.number)} tints={tints.A} edges={edges.mode} quality={quality.effective} onViewer={(v) => { va.current = v; setLoaded((n) => n + 1); }} />
          <CompareStage revisionId={result.b.id} label={label(result.b.number)} tints={tints.B} edges={edges.mode} quality={quality.effective} onViewer={(v) => { vb.current = v; setLoaded((n) => n + 1); }} />
        </div>
        <section className="lf-panel lf-stack" aria-label={t('Changes')} style={{ gap: 10 }}>
          <div><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Changes')}</h2><span className="lf-caption">{t('Click a row to focus both viewers on it.')}</span></div>
          {result.changes.length === 0 ? <p className="lf-caption">{t('These versions have the same bricks in the same places.')}</p> : (
            <ul className="lf-cmp__list">
              {result.changes.slice(0, 200).map((c, i) => (
                <li key={i}><button type="button" className="lf-cmp__row" aria-current={picked === i || undefined} onClick={() => focus(i)}>
                  <Tag color={KIND[c.kind]![1]} dot>{t(KIND[c.kind]![0])}</Tag>
                  <span className="lf-grow lf-clamp1">{c.name} · {c.color}</span>
                  {c.change && <span className="lf-caption">{CHANGE[c.change] && t(CHANGE[c.change]!)}</span>}
                  <b className="lf-cmp__n">{c.kind === 'removed' ? '−' : c.kind === 'added' ? '+' : '×'} {c.count}</b>
                </button></li>
              ))}
            </ul>
          )}
          {result.changes.length > 200 && <p className="lf-caption">{t('Showing the first 200 groups.')}</p>}
        </section>
        {result.pins.from === result.a.number && result.pins.total > 0 && (
          <section className="lf-panel lf-stack" aria-label={t('3D comments')} style={{ gap: 10 }}>
            <div className="lf-row lf-row--between"><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('3D comments if v{v} becomes current', { v: result.b.number })}</h2><span className="lf-caption">{t('From the pins on v{v}', { v: result.a.number })}</span></div>
            <div className="lf-row lf-row--wrap" style={{ gap: 6 }}>
              <Tag color="success" dot>{t('{n} move over', { n: result.pins.stay })}</Tag>
              {result.pins.move > 0 && <Tag color="warning" dot>{t('{n} need a look', { n: result.pins.move })}</Tag>}
              {result.pins.orphaned > 0 && <Tag color="danger" dot>{t('{n} lose their part', { n: result.pins.orphaned })}</Tag>}
            </div>
            {result.pins.list.slice(0, 20).map((x) => (
              <div key={x.number} className="lf-row" style={{ gap: 10 }}><b>#{x.number}</b><span className="lf-grow lf-clamp1">{x.body}</span><Tag color={x.outcome === 'orphaned' ? 'danger' : 'warning'}>{t(WHY[x.reason ?? ''] ?? 'Needs a look')}</Tag></div>
            ))}
            <p className="lf-caption">{t('Nothing changes until you make v{v} current. Pin authors are told which ones need a look.', { v: result.b.number })}</p>
          </section>
        )}
      </>}
    </div>
  );
}
