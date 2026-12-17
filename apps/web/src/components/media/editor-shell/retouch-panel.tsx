// 이미지 모드의 "Retouch"(보정) 묶음 (FT-MI-R0~R4b · RM1): 프리셋 타일 8개(2열, 폰은 가로 스크롤) + 세기 슬라이더 하나.
// 타일은 사용자의 지금 그림으로 앱에서 만든다 (lib/media/retouch-tiles — 사진이 바뀔 때만 다시). 편집은 다른 편집과 같은 edit(op, key) — 되돌리기 · 자동 저장이 그대로 따라온다.
// Original = 필드를 지운다 (그래서 "원본으로" 단추는 없다). 세기는 Original일 때 꺼져 있고, 끄는 동안은 rAF로 묶어 한 번의 되돌리기 단계가 된다
import { Check, Info } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { RETOUCH_CONFIG } from '@api/lib/media-retouch-config';
import { RETOUCH_PRESET_IDS, RETOUCH_PRESET_NAMES, retouchAmountFromPercent, retouchLabel, retouchPercent, selectedRetouchPreset, setRetouchAmount, setRetouchPreset } from '@api/lib/media-scene';
import { currentRetouchBase, renderRetouchTiles, subscribeRetouchBase } from '@/lib/media/retouch-tiles';
import type { Shell } from './useShell';
import '@/styles/media-retouch.css';

/** 닫힌 머리글의 한 줄: "Warm · 60%" · Original(보정 없음)은 "Original" */
export function retouchSummary(t: Shell['t'], r: Shell['s']['retouch']): string {
  const l = retouchLabel(r);
  return !l ? t('Original') : `${l.name ? `${t(l.name)} · ` : ''}${l.pct}%`;
}

/** 보정 전 그림(바탕)이 바뀌면 다시 읽는다 — 패널이 열려 있는 동안만 미리보기가 바탕을 넘긴다 */
function useRetouchTiles() {
  const base = useSyncExternalStore(subscribeRetouchBase, currentRetouchBase, () => null);
  return useMemo(() => (base ? renderRetouchTiles(base) : null), [base]);
}

export function RetouchBody({ sh }: { sh: Shell }) {
  const { t, s, edit } = sh;
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const tiles = useRetouchTiles();
  const r = s.retouch;
  const selected = selectedRetouchPreset(r);
  const pct = retouchPercent(r);

  // 슬라이더: 끄는 동안은 손에 잡힌 값을 보이고, 편집은 rAF로 묶는다 (프레임마다 한 번). 손을 떼면(키보드는 키를 떼면) 바로 마지막 값을 넣는다
  const [drag, setDrag] = useState<number | null>(null);
  const want = useRef<number | null>(null); const raf = useRef(0);
  const commit = () => {
    raf.current = 0; const v = want.current; if (v === null) return;
    edit((x) => ({ ok: true, snapshot: setRetouchAmount(x, retouchAmountFromPercent(v)) }), 'retouch-amount');
  };
  const flush = () => { if (raf.current) { cancelAnimationFrame(raf.current); commit(); } want.current = null; setDrag(null); };
  useEffect(() => () => { if (raf.current) { cancelAnimationFrame(raf.current); commit(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 저장된 값이 바뀌었는데(되돌리기 · 다시 실행 · 타일 선택) 끄는 중이 아니면 화면은 그 값을 따른다 — 손에 잡은 값이 남아 있지 않게
  useEffect(() => { if (!raf.current) setDrag(null); }, [pct, r]);
  const onSlide = (v: number) => { setDrag(v); want.current = v; if (!raf.current) raf.current = requestAnimationFrame(commit); };

  return (
    <div className="lf-mi-retouch" data-testid="mi-retouch">
      <div className="lf-mi-retouch__tiles" role="group" aria-label={t('Retouch presets')} data-testid="mi-retouch-tiles">
        {RETOUCH_PRESET_IDS.map((id) => (
          <button key={id} type="button" className="lf-mi-retouch__tile" aria-pressed={selected === id} data-preset={id} data-testid="mi-retouch-tile"
            onClick={() => edit((x) => ({ ok: true, snapshot: setRetouchPreset(x, id) }))}>
            {tiles ? <img src={tiles[id]} alt="" draggable={false} /> : <span className="lf-mi-retouch__wait" aria-hidden />}
            <span className="lf-mi-retouch__name">{t(RETOUCH_PRESET_NAMES[id])}</span>
            {selected === id && <span className="lf-mi-retouch__check" aria-hidden><Check size={14} strokeWidth={3} /></span>}
          </button>
        ))}
      </div>
      <div className="lf-mi-retouch__amount">
        <span className="lf-mi-rowhead">
          <label className="lf-mi-retouch__label" htmlFor={`${uid}-amount`}>{t('Strength')}</label>
          <output htmlFor={`${uid}-amount`} data-testid="mi-retouch-value">{r ? `${drag ?? pct}%` : '–'}</output>
        </span>
        <input id={`${uid}-amount`} type="range" min={0} max={100} step={RETOUCH_CONFIG.ui.amountStepPct} value={r ? drag ?? pct : 100} disabled={!r}
          aria-valuetext={r ? `${drag ?? pct}%` : undefined} data-testid="mi-retouch-amount"
          onChange={(e) => onSlide(Number(e.currentTarget.value))}
          onPointerUp={flush} onPointerCancel={flush} onKeyUp={flush} onBlur={flush} />
      </div>
      <p className="lf-caption lf-mi-note" data-testid="mi-retouch-note"><Info size={16} aria-hidden />{r ? t('Applies the same to the preview and the file you download.') : t('Pick a preset to set its strength.')}</p>
    </div>
  );
}
