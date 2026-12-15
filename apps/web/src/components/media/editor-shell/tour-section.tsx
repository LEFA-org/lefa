// 모델 투어의 Tour 묶음 (템플릿 통합 B · 설계 D11 TPL03 · TPL03b · TPL06 · TPLM02): Make it yours 맨 위 (폰은 Template 화면의 "Tour" 줄이 여는 시트).
// Layout(Auto · Compact · Walk) → Where to look closely(Close-ups 스테퍼 1~3 · 칸 목록 · Start with a close-up · Reset to auto). 칸의 Change = 고르기 창
// (데스크톱은 오른쪽 칸 옆, 폰은 바닥 시트 — 썸네일 격자, 이미 다른 칸이 쓴 것은 흐리게 "In close-up 1"). 예전 Details의 "Detail spots" 줄이 여기로 왔다.
// 편집은 모두 껍데기의 edit 하나 (되돌리기 한 단계 · 자동 저장) — 장면은 같은 템플릿 엔진이 만든다 (media-scene/tour). 바꾸면 미리보기를 그 장면으로 + 되돌리기 토스트
import { Info, Minus, Pencil, Plus, RotateCcw, Sparkles } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { Button, Dialog, IconButton, SegmentedControl, Spinner, Switch, useToast } from '@/ui';
import type { T } from '@/lib/i18n';
import { renderSceneThumb } from '@/lib/media/thumbs';
import { submodelChoices, type ProjectSnapshot, type TourLayout } from '@api/lib/media-scene';
import { autoCloseUp, closeUpProbe, isTour, pickCloseUp, probeId, resetTour, setCloseFirst, setCloseUps, setTourLayout, tourState, type TourResult } from '@api/lib/media-scene/tour';
import { useShellContext, type Shell } from './useShell';
import '@/styles/media-tour2.css';

const LAYOUT_NAME: Record<TourLayout, string> = { compact: 'Compact', walk: 'Walk' };
const layoutName = (t: T, l: TourLayout) => t.ctx(LAYOUT_NAME[l], 'tour layout');
const spotName = (t: T, name: string | null, i: number) => name ?? t('Detail {n}', { n: i + 1 });
/** 모델 장면이 있는가 (사진만인 투어는 고를 것이 없다 — TPL06 "Photos only") */
const hasModelScene = (s: ProjectSnapshot) => s.scenes.some((x) => x.kind === 'model');

/** Tour 묶음을 보일지: 모델 투어 (옛 Detail Shorts · Gallery Walk 프로젝트도) */
export const hasTourGroup = (sh: Pick<Shell, 's'>) => isTour(sh.s);

/** 닫힌 머리글 한 줄: "Walk · 2 close-ups" · 사진만이면 null */
export function tourSummary({ t, s, facts }: Pick<Shell, 't' | 's' | 'facts'>): string | null {
  if (!hasModelScene(s)) return null;
  const st = tourState(s, facts);
  const n = st.closeUps ? (st.closeUps === 1 ? t('1 close-up') : t('{n} close-ups', { n: st.closeUps })) : t('Whole model only');
  return `${layoutName(t, st.layout)} · ${n}`;
}

// ── 후보 그림 (thumbs renderSceneThumb — 미리보기 · 내보내기와 같은 그리기): 후보마다 그 묶음을 보는 클로즈업 한 장면 (closeUpProbe). 보일 것부터 차례로
function useCloseUpThumbs(sh: Shell, keys: string[], on: boolean): Record<string, string> {
  const { s, facts, files, t } = sh;
  const [out, setOut] = useState<Record<string, string>>({});
  // 그림을 바꾸는 것만 본다 (모델 자산 · 첫 모델 장면의 배경 · 조명 · 정면 · 비율 · 모델 정보) — 글자 · 길이를 고칠 때마다 다시 그리지 않게
  const first = s.scenes.find((x) => x.kind === 'model' && x.assetRefs[0]);
  const sig0 = JSON.stringify([first?.assetRefs[0] ?? null, first?.environment ?? null, s.direction?.frontYawDeg ?? null, s.fps]);
  const probe = useMemo(() => (facts ? closeUpProbe(s, facts) : null), [sig0, facts]); // eslint-disable-line react-hooks/exhaustive-deps
  const sig = keys.join('|');
  useEffect(() => {
    if (!on || !probe || !facts || !keys.length) return;
    let gone = false;
    const tm = setTimeout(() => {
      void (async () => {
        const assets = Object.entries(files).map(([id, f]) => ({ id, kind: f.kind, url: f.url, revisionId: f.revisionId }));
        for (const k of keys) {
          if (gone) return;
          try {
            const url = await renderSceneThumb(probe, probeId(k, facts), { width: 160, height: 160 }, { assets, locale: t.locale });
            if (!gone) setOut((o) => (o[k] === url ? o : { ...o, [k]: url }));
          } catch { /* 그리지 못하면 자리 표시 */ }
        }
      })();
    }, 300);
    return () => { clearTimeout(tm); gone = true; };
  }, [probe, sig, on, files, t.locale]); // eslint-disable-line react-hooks/exhaustive-deps
  return out;
}

function Thumb({ url, size }: { url: string | undefined; size: 'row' | 'card' }) {
  return <span className={`lf-tr-thumb lf-tr-thumb--${size}`} aria-hidden>{url ? <img src={url} alt="" /> : null}</span>;
}

/** 배지: Auto(반짝) · Set by you(연필) */
function Mark({ t, set, n }: { t: T; set: boolean; n?: number }) {
  return set
    ? <span className="lf-tr-mark" data-set="true"><Pencil size={12} aria-hidden />{n === undefined ? t('Set by you') : t('{n} set by you', { n })}</span>
    : <span className="lf-tr-mark"><Sparkles size={12} aria-hidden />{t.ctx('Auto', 'tour layout')}</span>;
}

/**
 * Tour 묶음 내용. onChange를 주면 칸의 Change가 그것을 부른다 (폰: 시트를 닫고 고르기 시트를 연다 — 시트 위에 시트를 겹치지 않게),
 * 없으면 여기서 고르기 창을 연다 (데스크톱)
 */
export function TourBody({ onChange }: { onChange?: (spot: number) => void }) {
  const sh = useShellContext(); const { t, s, p, facts, modelInfo, modelLoading, edit, play } = sh;
  const { toast } = useToast();
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const [picking, setPicking] = useState<number | null>(null);
  const st = tourState(s, facts);
  const thumbs = useCloseUpThumbs(sh, st.slots.map((x) => x.chosen.targetIds.join(',')), !!facts);
  if (!hasModelScene(s)) {
    return (
      <div className="lf-tr" data-testid="tour-body">
        <p className="lf-tr-info" data-testid="tour-photos"><Info size={16} aria-hidden />{t('Close-ups need a 3D model. This video uses photos, so there is nothing to look at closely. Add a model in Fine-tune to use them.')}</p>
      </div>
    );
  }
  const reading = modelLoading || p.model?.state === 'converting' || !facts;
  const c = { model: modelInfo, hasBuildSteps: !!p.model?.steps };
  const undo = { label: t('Undo'), onClick: () => sh.ed.undo() };
  /** 편집 하나 + 미리보기를 고친 곳으로 + 되돌리기 토스트 */
  const run = (op: (x: ProjectSnapshot) => TourResult, title: string, seekTo?: (x: ProjectSnapshot) => number) => {
    let after: ProjectSnapshot | null = null; let reset = false;
    edit((x) => { const r = op(x); if (r.ok) { after = r.snapshot; reset = !!r.cameraReset; } return r; });
    // 다시 만들면서 사람이 고친 카메라 시점이 Auto로 돌아갔으면 말한다 (컷 구조가 바뀌었다)
    if (after) { play.seek(seekTo ? seekTo(after) : 0); toast({ title, ...(reset ? { description: t('Your camera views went back to Auto.') } : {}), tone: 'success', action: undo }); }
  };
  const firstCloseUp = (x: ProjectSnapshot) => { const sc = tourState(x, facts).slots[0]; return x.scenes.find((y) => y.id === sc?.sceneId)?.startFrame ?? 0; };
  const layoutValue = st.layoutSet ? st.layout : 'auto';
  const layoutCaption = st.layoutStale ? (st.layout === 'walk' ? t('Made as Walk. Auto now picks Compact.') : t('Made as Compact. Auto now picks Walk.'))
    : st.layoutSet
    ? (st.layout === 'walk' ? t('Walk: front, size, far side and a wide shot. Good for buildings and big scenes.') : t('Compact: whole model, close-ups, other side. Good for small models.'))
    : (st.layout === 'walk' ? t('Auto chose Walk for a wide, detailed model. Compact suits small models.') : t('Auto chose Compact for a model this size. Walk suits buildings and big scenes.'));
  const none = !!facts && !facts.groups.length;
  const secs = Math.round((st.slots.map((x) => s.scenes.find((y) => y.id === x.sceneId)?.durationFrames ?? 0).reduce((a, b) => a + b, 0) / Math.max(1, st.slots.length)) / s.fps) || 3;
  const change = (spot: number) => (onChange ? onChange(spot) : setPicking(spot));
  return (
    <div className="lf-tr" data-testid="tour-body" data-ready={reading ? 'false' : 'true'}>
      <div className="lf-tr-sec" aria-disabled={reading || undefined}>
        <span className="lf-mi-rowhead">
          <span className="lf-mi-label" id={`${uid}-layout`}>{t('Layout')}</span>
          <Mark t={t} set={st.layoutSet} />
        </span>
        <div data-testid="tour-layout"><SegmentedControl<'auto' | TourLayout> aria-label={t('Layout')} size="md" fullWidth value={layoutValue}
          options={(['auto', 'compact', 'walk'] as const).map((v) => ({ value: v, label: v === 'auto' ? t.ctx('Auto', 'tour layout') : layoutName(t, v), disabled: reading }))}
          onValueChange={(v) => { if (v === layoutValue) return; run((x) => setTourLayout(x, v === 'auto' ? null : v, facts, c), t('Tour layout: {name}', { name: v === 'auto' ? t.ctx('Auto', 'tour layout') : layoutName(t, v) })); }} /></div>
        <p className="lf-tr-cap" data-testid="tour-layout-why">{st.layoutSet || st.layoutStale ? <Info size={14} aria-hidden /> : <Sparkles size={14} aria-hidden />}{layoutCaption}</p>
      </div>
      <hr className="lf-tr-hr" />
      <div className="lf-tr-sec" data-testid="tour-spots">
        <span className="lf-mi-rowhead">
          <span className="lf-mi-label">{t('Where to look closely')}</span>
          {!reading && !none && <Mark t={t} set={st.setByYou > 0} n={st.setByYou} />}
        </span>
        {reading ? <TourLoading t={t} /> : none ? (
          <div className="lf-tr-none" data-testid="tour-none">
            <p className="lf-tr-info"><Info size={16} aria-hidden />{t('This model has no submodels or build steps to pick, so the tour shows the whole model only.')}</p>
            <p className="lf-caption">{t('Add submodels or build steps in your 3D file to unlock close-ups.')}</p>
          </div>
        ) : <>
          <div className="lf-mi-row">
            <span id={`${uid}-n`}>{t('Close-ups')}</span>
            <span className="lf-tr-step" role="group" aria-labelledby={`${uid}-n`}>
              <IconButton size="md" variant="secondary" icon={<Minus size={16} />} aria-label={t('Fewer close-ups')} disabled={st.closeUps <= 1} data-testid="tour-fewer"
                onClick={() => run((x) => setCloseUps(x, st.closeUps - 1, facts, c), t('Close-ups: {n}', { n: st.closeUps - 1 }), firstCloseUp)} />
              <output className="lf-tr-step__n" aria-live="polite" data-testid="tour-count">{st.closeUps}</output>
              <IconButton size="md" variant="secondary" icon={<Plus size={16} />} aria-label={t('More close-ups')} disabled={st.closeUps >= st.max} data-testid="tour-more"
                onClick={() => run((x) => setCloseUps(x, st.closeUps + 1, facts, c), t('Close-ups: {n}', { n: st.closeUps + 1 }), firstCloseUp)} />
            </span>
          </div>
          <ol className="lf-tr-slots" aria-label={t('Where to look closely')}>
            {st.slots.map((x, i) => {
              const name = spotName(t, x.chosen.name, i);
              return (
                <li key={x.spot} className="lf-tr-slot" data-spot={x.spot} data-scene={x.sceneId} data-group={x.chosen.targetIds.join(',')} data-auto={x.auto ? 'true' : 'false'}>
                  <span className="lf-tr-num" aria-hidden>{i + 1}</span>
                  <Thumb url={thumbs[x.chosen.targetIds.join(',')]} size="row" />
                  <span className="lf-tr-slot__text">
                    <b className="lf-clamp1">{name}</b>
                    <span className="lf-caption">{[x.group ? t.plural(x.group.count, 'part') : null, x.auto ? t.ctx('auto', 'close-up pick') : t.ctx('yours', 'close-up pick')].filter(Boolean).join(' · ')}</span>
                  </span>
                  <Button size="sm" variant="ghost" disabled={(facts?.groups.length ?? 0) <= 1} aria-label={t('Change close-up {n}: {name}', { n: i + 1, name })}
                    data-testid="tour-change" onClick={() => change(x.spot)}>{t('Change')}</Button>
                </li>
              );
            })}
          </ol>
          <p className="lf-caption" data-testid="tour-note">
            {(facts?.groups.length ?? 0) <= 1 ? t('This model has just one close-up spot, so the tour shows one.')
              : t('One scene each, about {n} s, in this order. Press Change to pick another submodel.', { n: secs })}
            {st.shortVideo && st.closeUps >= st.max ? ` ${t('Longer videos fit more close-ups.')}` : ''}
          </p>
          <div className="lf-mi-row lf-tr-first">
            <Switch label={t('Start with a close-up')} checked={st.closeFirst} aria-describedby={`${uid}-first`} data-testid="tour-first"
              onChange={(e) => { const on = e.currentTarget.checked; run((x) => setCloseFirst(x, on, facts, c), on ? t('The tour starts with a close-up') : t('The tour starts with the whole model')); }} />
          </div>
          <span className="lf-caption lf-tr-first__why" id={`${uid}-first`}>{t('Opens on the first close-up, then shows the whole model.')}</span>
        </>}
        {!reading && (
          <div>
            <Button size="sm" variant="secondary" leadingIcon={<RotateCcw size={14} />} disabled={st.isAuto} data-testid="tour-reset"
              onClick={() => run((x) => resetTour(x, facts, c), t('Tour reset to auto'))}>{t('Reset to auto')}</Button>
          </div>
        )}
      </div>
      {picking !== null && <TourPicker spot={picking} onClose={() => setPicking(null)} />}
    </div>
  );
}

function TourLoading({ t }: { t: T }) {
  return (
    <div className="lf-tr-loading" data-testid="tour-loading">
      <p className="lf-tr-info"><Spinner size="sm" />{t('Reading submodels from your 3D file…')}</p>
      <span className="lf-tr-skel" aria-hidden /><span className="lf-tr-skel" aria-hidden />
    </div>
  );
}

/**
 * 고르기 창 (TPL03 팝오버 · TPLM02 폰 시트): 후보(점수 순) 썸네일 격자. 지금 칸 것은 번호 배지 · 테두리, 다른 칸이 쓴 것은 흐리게 "In close-up n"(누를 수 없다).
 * 위의 "Use the auto pick"은 이 칸을 Auto 고르기의 같은 순번으로. 고르면 닫고 미리보기를 그 장면으로
 */
export function TourPicker({ spot, onClose }: { spot: number; onClose: () => void }) {
  const sh = useShellContext(); const { t, s, facts, modelInfo, edit, play } = sh;
  const { toast } = useToast();
  const st = tourState(s, facts);
  const row = st.slots.findIndex((x) => x.spot === spot); const me = st.slots[row];
  const groups = facts?.groups ?? [];
  const thumbs = useCloseUpThumbs(sh, groups.map((g) => g.key), !!facts);
  if (!me || !facts) return null;
  const mine = me.chosen.targetIds.join(',');
  const usedBy = new Map(st.slots.flatMap((x, i) => (x.spot === spot ? [] : [[x.chosen.targetIds.join(','), i + 1] as const])));
  const total = facts.source === 'submodel' && modelInfo ? submodelChoices(modelInfo).length : 0;
  const done = (r: ReturnType<typeof pickCloseUp>) => {
    edit(() => r);
    if (r.ok) {
      const sc = r.snapshot.scenes.find((x) => x.id === me.sceneId); if (sc) play.seek(sc.startFrame);
      toast({ title: t('Close-up {n} is now {name}', { n: row + 1, name: spotName(t, r.snapshot.direction?.poi?.[spot]?.name ?? null, row) }), tone: 'success', action: { label: t('Undo'), onClick: () => sh.ed.undo() } });
    }
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('Close-up {n}', { n: row + 1 })} closeLabel={t('Close')} className="lf-mq-sheet lf-tr-pick"
      description={t('Pick the part of your model to look at. Best candidates first.')}>
      <div className="lf-tr-pick__body" data-testid="tour-picker">
        <Button size="md" variant="ghost" leadingIcon={<Sparkles size={16} />} data-testid="tour-auto-pick" disabled={me.auto}
          onClick={() => done(autoCloseUp(s, spot, facts))}>{t('Use the auto pick')}</Button>
        <ul className="lf-tr-grid" aria-label={t('Close-ups to choose from')}>
          {groups.map((g, i) => {
            const on = g.key === mine; const other = usedBy.get(g.key);
            return (
              <li key={g.key}>
                <button type="button" className="lf-tr-card" aria-pressed={on} disabled={!!other} data-group={g.key} data-testid="tour-candidate"
                  onClick={() => (on ? onClose() : done(pickCloseUp(s, spot, g.key, facts)))}>
                  <Thumb url={thumbs[g.key]} size="card" />
                  {(on || other) && <span className="lf-tr-num lf-tr-card__num" aria-hidden>{on ? row + 1 : other}</span>}
                  <b className="lf-clamp1">{spotName(t, g.name, i)}</b>
                  <span className="lf-caption">{other ? t.ctx('In close-up {n}', 'badge', { n: other }) : t.plural(g.count, 'part')}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {total > groups.length && <p className="lf-caption">{t('Showing {n} of {total} submodels. Small or hidden groups are left out.', { n: groups.length, total })}</p>}
      </div>
    </Dialog>
  );
}

