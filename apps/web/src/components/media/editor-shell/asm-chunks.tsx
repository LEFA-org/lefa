// "조립 덩어리 나누기" 화면 (Media Lab · 조립 템플릿 — MEDIA_ASSEMBLY_V1, 시안 D39 A1 · A2 · AM1 · AM2): 모델을 덩어리별 색으로 보이고, 순서 · 각도 · 속도를 덩어리마다 정한다.
//   - 조립이 기본인 프로젝트를 처음 열 때 한 번만 저절로 열린다 (adopt — 모델 투어 등에서 조립으로 바꿀 때는 뜨지 않고, 저장해 둔 덩어리 · 속도가 그대로 적용된다). "추천대로 만들기"는 아무것도 저장하지 않는다 (groups 없음 = 지금의 자동 순서).
//     고치면 "이대로 만들기"와 "추천으로 되돌리기"가 나온다. 조립 패널의 "덩어리 나누기" 단추로 다시 연다 (asm-section).
//   - 편집은 엔진의 순수 함수 그대로 (assembly-sequence/groups: updateGroup · mergeGroups · splitGroup · moveParts · moveGroup · groupWarnings). 화면은 사본(draft)을 만지고, 단추를 누를 때 한 번만 적용한다 (되돌리기 한 단계).
//   - 부품 하나를 누르면 다른 덩어리로 옮기는 팝업, "나누기"는 부품 고르기 상태(여러 개 누르기 → 새 덩어리로). 받침보다 먼저 놓이는 덩어리는 경고만 한다 (막지 않는다).
//   - 덩어리 카드를 고르면 그 덩어리만 불투명하고 나머지는 옅게 비친다 (뷰어 ghostLook 'faint' — 맨 앞 겹만, 외곽선 없음; 정도는 CHUNKS_UI_CONFIG.ghostOpacity). 고른 카드를 다시 누르면 전체 보기. 덩어리를 고른 동안에는 누르기가 고른 덩어리의 부품만 잡는다 (뷰어 pickOnly — 앞을 가린 비친 부품은 지나쳐서 안쪽 부품이 눌린다). 다른 덩어리의 부품을 옮겨 오려면 카드를 다시 눌러 전체 보기로 (또는 그 덩어리 카드를 골라) 누른다.
//   - 각도: 자동 · 지금 각도로 고정 (이 화면에서 돌려 둔 방위 · 높이를 저장한다 — 안 보이는 부품이 있어도 카메라는 돌리지 않는다). 속도: 느리게 · 보통 · 빠르게.
// 3D는 편집기 미리보기와 같은 뷰어(loadModel)이고 번호표는 뷰어의 핀(pins · onFrame)으로 부품에 붙는다. 미리보기와 내보내기는 같은 evaluate()를 쓰므로 이 화면은 장면을 그리지 않는다 (덩어리만 정한다).
import { ArrowDown, ArrowLeft, ArrowUp, Blocks, Camera, Check, Gauge, Info, Layers, Lock, Maximize, Merge, MousePointerClick, RotateCcw, Split, TriangleAlert, WandSparkles, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as RKeyboardEvent } from 'react';
import { Alert, Button, IconButton, Progress, SegmentedControl } from '@/ui';
import type { ModelViewer, Pin, ScreenPin } from '@lefa/viewer';
import { loadModel } from '@/lib/media/model';
import type { T } from '@/lib/i18n';
import { ASSEMBLY_GROUPS_CONFIG as G } from '@api/lib/media-assembly-groups-config';
import { CHUNKS_UI_CONFIG as C, cameraFromAngles, chunkTint, ghostStates, groupIndexOfPart, labelPartOf, partTotal, foldIntoLast, sameAsRecommended, spreadBadges, viewAnglesOf, withoutEmpty } from '@api/lib/media-assembly-chunks-config';
import { asmGroupsOf } from '@api/lib/media-scene/assembly';
import { groupWarnings, mergeGroups, moveGroup, moveParts, recommendGroups, splitGroup, updateGroup, type AssemblyGroup } from '@api/lib/media-scene/assembly-sequence';
import type { ModelInfo } from '@api/lib/media-scene';
import { useShellContext, type Shell } from './useShell';
import '@/styles/media-asm-chunks.css';

/** 속도 선택지 → 이름 (ASSEMBLY_GROUPS_CONFIG.speeds는 느리게 · 보통 · 빠르게 순) */
const SPEED_NAME = (t: T, v: number) => (v < 1 ? t('Slower') : v > 1 ? t('Faster') : t('Normal'));
const nameOf = (t: T, g: AssemblyGroup, i: number) => g.name ?? t('Chunk {n}', { n: i + 1 });
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [role="radio"][tabindex="0"], [tabindex="0"]';

/** 셸에 연 화면이 있을 때만 그린다 */
export function AsmChunks() {
  const sh = useShellContext();
  if (!sh.chunks || !sh.modelInfo || !sh.p.model || sh.p.model.state !== 'ready') return null;
  return <ChunksScreen sh={sh} kind={sh.chunks.kind} model={sh.modelInfo} revisionId={sh.p.model.revisionId!} />;
}

type Popup = { partId: string; x: number; y: number };

function ChunksScreen({ sh, kind, model, revisionId }: { sh: Shell; kind: 'reopen' | 'adopt'; model: ModelInfo; revisionId: string }) {
  const { t, s, p, phone } = sh;
  const recommended = useMemo(() => recommendGroups(model), [model]);
  // 저장된 덩어리: 모델이 바뀐 뒤라면 사라진 부품은 빼고, 어느 덩어리에도 없는 새 부품은 마지막 덩어리에 넣어 보인다 (엔진이 영상을 만들 때와 같다)
  const stored = useMemo(() => (kind === 'reopen' ? foldIntoLast(asmGroupsOf(s), recommended) : null), []); // eslint-disable-line react-hooks/exhaustive-deps — 연 때의 저장값
  const [groups, setGroups] = useState<AssemblyGroup[]>(() => stored ?? recommended);
  const [selId, setSelId] = useState<string | null>(() => (stored ?? recommended)[0]?.id ?? null);
  // 덩어리를 골랐는가 — 켜지면 고른 덩어리만 불투명하고 나머지는 비친다. 처음엔 꺼져 있다 (모두 색으로 불투명). 고른 덩어리를 다시 누르면 꺼진다
  const [focused, setFocused] = useState(false);
  const [mode, setMode] = useState<'browse' | 'split'>('browse');
  const [picks, setPicks] = useState<string[]>([]);
  const [popup, setPopup] = useState<Popup | null>(null);
  const [viewer, setViewer] = useState<ModelViewer | null>(null);
  const [loading, setLoading] = useState(true); const [pct, setPct] = useState(0); const [failed, setFailed] = useState(false);
  const root = useRef<HTMLDivElement>(null); const host = useRef<HTMLDivElement>(null); const stage = useRef<HTMLDivElement>(null);
  const badges = useRef(new Map<number, HTMLSpanElement>()); const selNo = useRef<number | null>(null);
  // 편집기는 늘 어둡지만(<html data-theme="dark">로 고정) 이 화면은 사이트 테마를 따른다 — 시안이 라이트도 있다. 고른 값은 <html data-theme-pref>에 남아 있다
  const [theme] = useState<'light' | 'dark'>(() => {
    if (typeof document === 'undefined') return 'dark';
    const pref = document.documentElement.dataset.themePref;
    return pref === 'light' || (pref === 'system' && matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
  });
  const opener = useRef<Element | null>(typeof document !== 'undefined' ? document.activeElement : null);

  const edited = !sameAsRecommended(groups, recommended);
  const warnings = useMemo(() => groupWarnings(model, groups), [model, groups]);
  const total = partTotal(groups);
  const selIndex = groups.findIndex((g) => g.id === selId); const sel = selIndex >= 0 ? groups[selIndex]! : null;
  selNo.current = selIndex >= 0 ? selIndex + 1 : null;
  const ghosting = focused && !!sel;
  const instIndex = useMemo(() => new Map(model.instances.map((i) => [i.id, i])), [model]);
  const labelParts = useMemo(() => groups.map((g) => labelPartOf(g, (id) => { const tr = instIndex.get(id)?.transform; return tr && tr.length >= 15 ? [tr[12]!, tr[13]!, tr[14]!] : null; })), [groups, instIndex]);

  // ── 3D: 읽기 · 색 · 번호표 · 누르기
  useEffect(() => {
    if (!host.current) return;
    const ac = new AbortController(); let gone = false; let v: ModelViewer | null = null;
    setLoading(true); setFailed(false);
    loadModel(host.current, revisionId, { signal: ac.signal, onProgress: (f) => !gone && setPct(Math.round(f * 100)) }).then((m) => {
      if (gone) { m.viewer.dispose(); return; }
      v = m.viewer; if (phone) v.zoomBy(C.phoneZoom, 0); setViewer(v); setLoading(false);
    }, () => { if (!gone) { setFailed(true); setLoading(false); } });
    return () => { gone = true; ac.abort(); if (v) { v.onFrame = null; v.pins = []; v.dispose(); } setViewer(null); };
  }, [revisionId]);
  // 덩어리마다 색 (고른 부품은 하얗게) · 덩어리를 고르면 나머지는 비치게 (안쪽이 보인다). 고르지 않았어도 부품 팝업 · 나누기 중이면 나머지는 어둡게
  // 덩어리를 고른 동안 누르기는 고른 덩어리의 부품만 잡는다 (pickOnly) — 나누기에서도 같다
  useEffect(() => {
    if (!viewer) return;
    const tints = new Map<string, string>();
    groups.forEach((g, i) => { for (const id of g.parts) tints.set(id, chunkTint(i)); });
    for (const id of picks) tints.set(id, '#ffffff');
    viewer.setTints(tints);
    const dimmed = !ghosting && (popup || mode === 'split');
    viewer.ghostLook = 'faint'; // 비친 부품은 맨 앞 겹만 옅게 (겹겹이 쌓여 뿌옇지 않게) · 모델 전체를 두르는 외곽선 없이
    viewer.setInstanceStates(ghosting && sel ? ghostStates(model.instances.map((i) => i.id), sel.parts) : null, dimmed && sel ? { ids: sel.parts, dimOthers: C.dimOthers, amount: 1 } : null);
    // 덩어리를 골랐으면 고른 덩어리의 부품만 잡는다 — 앞을 가린 (비친) 다른 덩어리 부품은 지나쳐서 안쪽 부품이 눌린다. 다른 덩어리의 부품은 카드를 다시 누르거나 그 덩어리 카드를 골라 전체 보기에서 잡는다
    viewer.ghostPick = false;
    viewer.pickOnly = ghosting && sel ? new Set(sel.parts) : null;
    viewer.select(popup?.partId ?? null);
  }, [viewer, groups, picks, popup, mode, sel, ghosting, model]);
  // 번호표: 덩어리의 대표 부품에 핀으로 붙여 3D에서 따라다닌다 (DOM을 직접 옮긴다 — 매 프레임 React를 다시 그리지 않는다)
  useEffect(() => {
    if (!viewer) return;
    const pins: Pin[] = []; groups.forEach((_, i) => { const id = labelParts[i]; if (id) pins.push({ number: i + 1, partId: id, localPoint: [0, 0, 0], status: 'open' }); });
    viewer.pins = pins;
    viewer.onFrame = (list: ScreenPin[]) => {
      const shown = list.filter((pin) => badges.current.has(pin.number) && pin.visible);
      const d = (phone ? C.badge.phone : C.badge.desktop) + C.badge.gap;
      const at = spreadBadges(shown.map((pin) => ({ x: pin.x, y: pin.y })), d, shown.findIndex((pin) => pin.number === selNo.current));
      for (const pin of list) {
        const el = badges.current.get(pin.number); if (!el) continue;
        const k = shown.indexOf(pin); const x = k >= 0 ? at[k]!.x : pin.x, y = k >= 0 ? at[k]!.y : pin.y;
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
        el.dataset.shown = pin.visible ? '1' : '0'; el.dataset.behind = pin.behind ? '1' : '0';
      }
    };
  }, [viewer, groups, labelParts, phone, selId]);
  // 누르기 (끌지 않고 누른 곳의 부품)
  const pickRef = useRef<(id: string | null, x: number, y: number) => void>(() => {});
  pickRef.current = (id, x, y) => {
    if (!id) { setPopup(null); return; }
    if (mode === 'split') {
      if (!sel || !sel.parts.includes(id)) return; // 나눌 덩어리의 부품만
      setPicks((c) => (c.includes(id) ? c.filter((x2) => x2 !== id) : [...c, id])); return;
    }
    const at = groupIndexOfPart(groups, id); if (at >= 0) setSelId(groups[at]!.id);
    setPopup({ partId: id, x, y });
  };
  useEffect(() => {
    const el = host.current; if (!el || !viewer) return;
    let down: [number, number] | null = null;
    const pd = (e: PointerEvent) => { down = [e.clientX, e.clientY]; };
    const pu = (e: PointerEvent) => {
      const d = down; down = null; if (!d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 5) return;
      const r = viewer.renderer.domElement.getBoundingClientRect(); const x = e.clientX - r.left; const y = e.clientY - r.top;
      pickRef.current(viewer.pick(x, y)?.id ?? null, x, y);
    };
    el.addEventListener('pointerdown', pd); el.addEventListener('pointerup', pu);
    return () => { el.removeEventListener('pointerdown', pd); el.removeEventListener('pointerup', pu); };
  }, [viewer]);
  // 각도를 고정한 덩어리를 고르면 화면이 그 각도로 간다
  const lastSel = useRef<string | null>(null);
  useEffect(() => {
    if (!viewer || !sel || lastSel.current === sel.id) { lastSel.current = sel?.id ?? null; return; }
    lastSel.current = sel.id;
    if (sel.view !== 'auto') viewer.setCamera(cameraFromAngles(viewer.getCamera(), sel.view.yawDeg, sel.view.elevationDeg), 450);
  }, [viewer, sel]);

  // ── 편집 (엔진 함수 그대로 — 덩어리 목록 사본만 바꾼다)
  const patch = (id: string, v: Parameters<typeof updateGroup>[2]) => setGroups((x) => updateGroup(x, id, v));
  const pinAngle = (id: string) => { const a = viewer ? viewAnglesOf(viewer.getCamera()) : null; if (a) patch(id, { view: a }); };
  const speedOf = (g: AssemblyGroup) => String(g.speed);
  const shift = (id: string, by: number) => setGroups((x) => { const at = x.findIndex((g) => g.id === id); return at < 0 ? x : moveGroup(x, id, at + by); });
  const mergeDown = (id: string) => setGroups((x) => { const at = x.findIndex((g) => g.id === id); return at < 0 || at + 1 >= x.length ? x : mergeGroups(x, [id, x[at + 1]!.id]); });
  const atCap = groups.length >= G.maxGroups;
  const startSplit = () => { if (atCap) return; setPopup(null); setPicks([]); setMode('split'); };
  const stopSplit = () => { setMode('browse'); setPicks([]); };
  const splitOff = () => {
    if (atCap || !sel || !picks.length || picks.length >= sel.parts.length) return;
    const before = new Set(groups.map((g) => g.id)); const next = splitGroup(groups, sel.id, picks);
    setGroups(next); setSelId(next.find((g) => !before.has(g.id))?.id ?? sel.id); stopSplit();
  };
  const moveTo = (partId: string, toId: string) => { setGroups((x) => withoutEmpty(moveParts(x, [partId], toId))); setSelId(toId); setPopup(null); };
  const reset = () => { setGroups(recommended); setSelId(recommended[0]?.id ?? null); setFocused(false); setPopup(null); stopSplit(); };
  const done = () => {
    // 고치지 않았거나 저장된 것과 같으면 새로 적용하지 않는다 (reopen) — 추천 그대로 만들면 저장하지 않는다 (groups 없음)
    if (kind === 'adopt' && !edited) { sh.closeChunks(); return; }
    if (kind === 'reopen') { const same = stored ? sameAsRecommended(groups, stored) : !edited; if (same) { sh.closeChunks(); return; } }
    sh.chunkApply(edited ? groups : null);
  };

  // ── 키보드 · 초점: Esc는 팝업 → 부품 고르기 → 화면 순서로 닫는다. Tab은 화면 안에서만 돈다
  const onKeyDown = (e: RKeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (popup) setPopup(null); else if (mode === 'split') stopSplit(); else sh.closeChunks(); return; }
    if (e.key !== 'Tab' || !root.current) return;
    const all = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
    if (!all.length) return;
    const first = all[0]!; const last = all[all.length - 1]!;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('[data-first]')?.focus();
    const back = opener.current;
    return () => { if (back instanceof HTMLElement && back.isConnected) back.focus(); };
  }, []);

  const parts = t.plural(total, 'part'); const chunks = t.plural(groups.length, 'chunk');
  const summary = edited ? t('{chunks} · {parts} · edited', { chunks, parts }) : t('{n} recommended · {parts}', { n: groups.length, parts });
  const lockedSel = sel && sel.view !== 'auto' ? sel : null;
  const warnCount = warnings.length;
  const title = t('Split assembly into chunks');

  return (
    <div className="lf-chk" data-theme={theme} role="dialog" aria-modal="true" aria-labelledby="chk-title" ref={root} onKeyDown={onKeyDown} data-testid="chunks-screen" data-kind={kind} data-phone={phone || undefined} data-focus={ghosting ? sel!.id : undefined} style={{ '--chk-badge-faded': C.ghostBadgeOpacity } as CSSProperties}>
      <header className="lf-chk__bar">
        <button type="button" className="lf-chk__back" onClick={sh.closeChunks} data-first data-testid="chunks-back" aria-label={t('Back')}><ArrowLeft size={20} aria-hidden /></button>
        {!phone && <span className="lf-chk__crumb"><span>{t('Media Lab')} /</span> <b className="lf-clamp1">{p.title} · {t('Assembly')}</b></span>}
        <h2 id="chk-title" className="lf-chk__title">{!phone && <Blocks size={18} aria-hidden />}{title}</h2>
        {phone && edited && <IconButton className="lf-chk__bar-reset" variant="ghost" icon={<RotateCcw size={18} />} aria-label={t('Reset to recommended')} onClick={reset} data-testid="chunks-reset" />}
      </header>
      <div className="lf-chk__body">
        <div className="lf-chk__stage" ref={stage} aria-label={t('3D view')}>
          <div ref={host} className="lf-chk__canvas" data-testid="chunks-canvas" />
          <div className="lf-chk__badges" aria-hidden>
            {groups.map((g, i) => (labelParts[i] ? <span key={g.id} ref={(el) => { if (el) badges.current.set(i + 1, el); else badges.current.delete(i + 1); }} className="lf-chk__badge" data-sel={g.id === selId || undefined} data-faded={(ghosting && g.id !== selId) || undefined} data-shown="0" style={{ '--tint': chunkTint(i) } as CSSProperties} data-testid={`chunks-badge-${i + 1}`}>{i + 1}</span> : null))}
          </div>
          {!loading && !failed && (
            <span className="lf-chk__chip" data-tone={lockedSel ? 'lock' : undefined} data-testid="chunks-chip">
              {lockedSel ? <><Lock size={14} aria-hidden />{t('{name} · angle fixed', { name: nameOf(t, lockedSel, selIndex) })}</>
                : phone || edited ? <><Layers size={16} aria-hidden />{summary}</> : <><Layers size={16} aria-hidden />{t('The {chunks} we recommend, shown in color', { chunks })}</>}
            </span>
          )}
          {!loading && !failed && viewer && (
            <div className="lf-chk__zoom" role="group" aria-label={t('3D view')}>
              <IconButton variant="secondary" aria-label={t('Zoom in')} icon={<ZoomIn size={18} />} onClick={() => viewer.zoomBy(0.8)} data-testid="chunks-zoom-in" />
              <IconButton variant="secondary" aria-label={t('Zoom out')} icon={<ZoomOut size={18} />} onClick={() => viewer.zoomBy(1.25)} data-testid="chunks-zoom-out" />
              <IconButton variant="secondary" aria-label={t('Reset view')} icon={<Maximize size={18} />} onClick={() => viewer.resetCamera()} data-testid="chunks-zoom-fit" />
            </div>
          )}
          {!loading && !failed && mode === 'split' && <p className="lf-chk__banner" role="status" data-testid="chunks-split-banner"><MousePointerClick size={16} aria-hidden />{t('Tap the parts to split off · {n} selected', { n: picks.length })}</p>}
          {!loading && !failed && mode === 'browse' && !popup && !phone && <p className="lf-chk__hint"><MousePointerClick size={16} aria-hidden />{t('Tap a part to move it to another chunk')}</p>}
          {loading && !failed && <div className="lf-chk__load"><Progress value={pct} label={t('Loading the 3D model')} /></div>}
          {failed && <p className="lf-chk__fail" role="alert">{t('Couldn’t load the 3D model. Check your connection and try again.')}</p>}
          {popup && <PartPopup t={t} popup={popup} groups={groups} model={model} instIndex={instIndex} stage={stage} onMove={moveTo} onClose={() => setPopup(null)} />}
        </div>
        <aside className="lf-chk__panel" aria-label={t('Assembly chunks')}>
          <div className="lf-chk__head">
            <h3 className="lf-chk__h">{t('Assembly chunks')}</h3>
            <p className="lf-chk__sub">{t('These are the parts built one at a time. Skip this and we’ll build it the recommended way.')}</p>
            <div className="lf-chk__sum">
              <span data-testid="chunks-summary">{summary}</span>
              {edited && !phone && <Button size="sm" variant="ghost" leadingIcon={<RotateCcw size={14} />} onClick={reset} data-testid="chunks-reset">{t('Reset to recommended')}</Button>}
            </div>
          </div>
          <ol className="lf-chk__list" data-testid="chunks-list">
            {groups.map((g, i) => {
              const on = g.id === selId; const warn = warnings.find((w) => w.groupId === g.id);
              const sub = g.view === 'auto' ? t('Auto · {speed}', { speed: SPEED_NAME(t, g.speed) }) : t('Fixed · {speed}', { speed: SPEED_NAME(t, g.speed) });
              return (
                <li key={g.id} className="lf-chk-card" data-on={on || undefined} data-testid={`chunks-card-${i + 1}`}>
                  <button type="button" className="lf-chk-card__head" aria-expanded={on} aria-controls={`chk-ctl-${g.id}`} onClick={() => { if (mode === 'split' && !on) stopSplit(); setPopup(null); if (on && focused) setFocused(false); else { setSelId(g.id); setFocused(true); } }} data-testid={`chunks-select-${i + 1}`}>
                    <span className="lf-chk-card__n">{i + 1}</span>
                    <span className="lf-chk-card__dot" style={{ background: chunkTint(i) }} aria-hidden />
                    <span className="lf-chk-card__name"><b className="lf-clamp1">{nameOf(t, g, i)}</b><span className="lf-chk-card__sub">{g.view !== 'auto' && <Lock size={12} aria-hidden />}{sub}</span></span>
                    {warn && <TriangleAlert size={18} className="lf-chk-card__warn" aria-label={t('Has a warning')} role="img" />}
                    <span className="lf-chk-card__count">{t.plural(g.parts.length, 'piece')}</span>
                  </button>
                  {on && (
                    <div className="lf-chk-card__ctl" id={`chk-ctl-${g.id}`}>
                      <div className="lf-chk-row">
                        <span className="lf-chk-row__lbl"><Camera size={14} aria-hidden />{t('Angle')}</span>
                        <SegmentedControl<'auto' | 'fixed'> aria-label={`${t('Angle')} · ${nameOf(t, g, i)}`} size="md" fullWidth value={g.view === 'auto' ? 'auto' : 'fixed'} data-testid="chunks-angle"
                          options={[{ value: 'auto', label: t('Auto') }, { value: 'fixed', label: t('Lock the current angle') }]}
                          onValueChange={(v) => { if (v === 'auto') patch(g.id, { view: 'auto' }); else pinAngle(g.id); }} />
                      </div>
                      {g.view !== 'auto' && <>
                        <p className="lf-chk-note" data-testid="chunks-angle-note"><Info size={16} aria-hidden />{t('The camera holds the angle you see now. Even if some parts can’t be seen from it, it won’t turn to show them.')}</p>
                        <Button size="sm" variant="ghost" onClick={() => pinAngle(g.id)} disabled={!viewer} data-testid="chunks-angle-again">{t('Fix it at this angle again')}</Button>
                      </>}
                      <div className="lf-chk-row">
                        <span className="lf-chk-row__lbl"><Gauge size={14} aria-hidden />{t('Speed')}</span>
                        <SegmentedControl<string> aria-label={`${t('Speed')} · ${nameOf(t, g, i)}`} size="md" fullWidth value={speedOf(g)} data-testid="chunks-speed"
                          options={G.speeds.map((v) => ({ value: String(v), label: SPEED_NAME(t, v) }))} onValueChange={(v) => patch(g.id, { speed: Number(v) })} />
                      </div>
                      {mode === 'browse' ? (
                        <div className="lf-chk-acts">
                          <IconButton variant="secondary" aria-label={t('Build earlier')} icon={<ArrowUp size={18} />} disabled={i === 0} onClick={() => shift(g.id, -1)} data-testid="chunks-up" />
                          <IconButton variant="secondary" aria-label={t('Build later')} icon={<ArrowDown size={18} />} disabled={i === groups.length - 1} onClick={() => shift(g.id, 1)} data-testid="chunks-down" />
                          <span className="lf-chk-acts__gap" />
                          <Button variant="secondary" leadingIcon={<Merge size={16} />} disabled={i === groups.length - 1} onClick={() => mergeDown(g.id)} data-testid="chunks-merge">{t('Merge down')}</Button>
                          <Button variant="secondary" leadingIcon={<Split size={16} />} disabled={g.parts.length < 2 || atCap} onClick={startSplit} data-testid="chunks-split">{t('Split up')}</Button>
                        </div>
                      ) : (
                        <div className="lf-chk-acts lf-chk-acts--split">
                          <Button variant="primary" disabled={!picks.length || picks.length >= g.parts.length} onClick={splitOff} data-testid="chunks-split-go">{t('Make a new chunk')}</Button>
                          <Button variant="secondary" onClick={stopSplit} data-testid="chunks-split-cancel">{t('Cancel')}</Button>
                          {picks.length > 0 && picks.length >= g.parts.length && <p className="lf-chk-note">{t('Leave at least one part behind.')}</p>}
                        </div>
                      )}
                      {mode === 'browse' && atCap && g.parts.length > 1 && <p className="lf-chk-note" data-testid="chunks-cap-note"><Info size={16} aria-hidden />{t('You can have up to {n} chunks.', { n: G.maxGroups })}</p>}
                      {warn && <Alert tone="warning" className="lf-chk-warn" title={t('It’s built before its support, so it may look like it starts in mid-air. Move it lower in the list.')} data-testid="chunks-warn" />}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="lf-chk__foot">
            <Button variant="primary" size="lg" fullWidth leadingIcon={edited ? <Check size={18} /> : <WandSparkles size={18} />} onClick={done} disabled={!groups.length || loading} data-testid="chunks-build">
              {edited ? t('Build this way') : t('Build with the recommendation')}
            </Button>
            <p className="lf-chk__foot-note" data-testid="chunks-foot-note">
              {!edited ? t('You can split again later from the Assembly panel.')
                : warnCount === 1 ? t('There’s a warning. You can still build it this way.') : warnCount > 1 ? t('There are {n} warnings. You can still build it this way.', { n: warnCount }) : t('Your changes are used for the video.')}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** 부품 하나를 눌렀을 때: 어느 부품인지와 옮길 덩어리 목록 (시안 A2). 지금 든 덩어리는 "지금 여기" */
function PartPopup({ t, popup, groups, model, instIndex, stage, onMove, onClose }: {
  t: T; popup: Popup; groups: AssemblyGroup[]; model: ModelInfo; instIndex: Map<string, ModelInfo['instances'][number]>; stage: React.RefObject<HTMLDivElement | null>;
  onMove: (partId: string, toId: string) => void; onClose: () => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: popup.x + 16, top: popup.y - 20 });
  const at = groupIndexOfPart(groups, popup.partId);
  const inst = instIndex.get(popup.partId); const def = inst?.part != null ? model.parts?.[inst.part] : undefined;
  const partName = def?.name ?? def?.designation ?? popup.partId;
  // 무대 안에 들어오게 (오른쪽이 모자라면 왼쪽으로, 아래가 모자라면 위로)
  useLayoutEffect(() => {
    const box = stage.current?.getBoundingClientRect(); const me = el.current; if (!box || !me) return;
    const w = me.offsetWidth; const h = me.offsetHeight; const pad = 8;
    const left = popup.x + 16 + w + pad > box.width ? Math.max(pad, popup.x - 16 - w) : popup.x + 16;
    const top = Math.max(pad, Math.min(popup.y - 20, box.height - h - pad));
    setPos({ left, top });
  }, [popup.x, popup.y, groups.length, stage]);
  useEffect(() => { el.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus(); }, []);
  return (
    <div className="lf-chk-pop" ref={el} role="dialog" aria-modal="false" aria-labelledby="chk-pop-t" style={{ left: pos.left, top: pos.top }} data-testid="chunks-popup">
      <b id="chk-pop-t" className="lf-chk-pop__t">{t('{parts} selected', { parts: t.plural(1, 'part') })}</b>
      <span className="lf-chk-pop__d">{t('{part} in {chunk}', { part: partName, chunk: at >= 0 ? nameOf(t, groups[at]!, at) : '–' })}</span>
      <span className="lf-chk-pop__l">{t('Move to chunk')}</span>
      <ul className="lf-chk-pop__list">
        {groups.map((g, i) => (
          <li key={g.id}>
            <button type="button" className="lf-chk-pop__row" disabled={i === at} onClick={() => onMove(popup.partId, g.id)} data-testid={`chunks-move-${i + 1}`}>
              <span className="lf-chk-pop__n">{i + 1}</span><span className="lf-chk-card__dot" style={{ background: chunkTint(i) }} aria-hidden />
              <b className="lf-clamp1">{nameOf(t, g, i)}</b><span className="lf-chk-pop__c">{i === at ? t('Already here') : t.plural(g.parts.length, 'piece')}</span>
            </button>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="ghost" onClick={onClose} data-testid="chunks-popup-cancel">{t('Cancel')}</Button>
    </div>
  );
}
