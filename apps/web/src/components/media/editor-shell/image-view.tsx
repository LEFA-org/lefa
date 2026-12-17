// 이미지 모드 Details의 "View"(시점) — 3D 모델 소스일 때만: 카메라 각도 칩 3개(하나만 눌림 — FrontPicker와 같은 aria-pressed 묶음) + 모델 크기 슬라이더 하나.
// 값은 장면 cameraTrack.options(elevationDeg · fill)이고 편집은 다른 편집과 같은 edit(op, key) — 되돌리기 · 자동 저장이 그대로 따라온다.
// 숫자는 모두 media-image-camera-config (TBD). 크기 슬라이더는 Retouch 세기와 같이 끄는 동안 rAF로 묶어 한 번의 되돌리기 단계가 된다
import { useEffect, useId, useRef, useState } from 'react';
import { Chip } from '@/ui';
import { IMAGE_CAMERA_CONFIG } from '@api/lib/media-image-camera-config';
import { STILL_ANGLES, nearestStillAngle, setStillView, stillFillFromPercent, stillFillPercent, stillViewOf } from '@api/lib/media-scene';
import type { Shell } from './useShell';
import '@/styles/media-image-camera.css';

export function ImageView({ sh }: { sh: Shell }) {
  const { t, s, edit } = sh;
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const view = stillViewOf(s);
  const stored = view ? stillFillPercent(view.fill) : 0;

  // 슬라이더: 끄는 동안은 손에 잡힌 값을 보이고, 편집은 rAF로 묶는다 (프레임마다 한 번). 손을 떼면(키보드는 키를 떼면) 바로 마지막 값을 넣는다
  const [drag, setDrag] = useState<number | null>(null);
  const want = useRef<number | null>(null); const raf = useRef(0);
  const commit = () => {
    raf.current = 0; const v = want.current; if (v === null) return;
    edit((x) => ({ ok: true, snapshot: setStillView(x, { fill: stillFillFromPercent(v) }) }), 'still-view-fill');
  };
  const flush = () => { if (raf.current) { cancelAnimationFrame(raf.current); commit(); } want.current = null; setDrag(null); };
  useEffect(() => () => { if (raf.current) { cancelAnimationFrame(raf.current); commit(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 저장된 값이 바뀌었는데(되돌리기 · 다시 실행) 끄는 중이 아니면 화면은 그 값을 따른다
  useEffect(() => { if (!raf.current) setDrag(null); }, [stored]);
  if (!view) return null;
  const now = nearestStillAngle(view.elevationDeg);
  const pct = drag ?? stored;
  const { minPct, maxPct, stepPct } = IMAGE_CAMERA_CONFIG.fill;

  return (
    <div className="lf-mi-view" data-testid="mi-view" data-elevation={view.elevationDeg} data-fill={view.fill}>
      <h3 className="lf-mi-label lf-mi-sub">{t.ctx('View', 'camera')}</h3>
      <span className="lf-mi-view__label" id={`${uid}-angle`}>{t('Angle')}</span>
      <div className="lf-mq-chips lf-mi-view__chips" role="group" aria-labelledby={`${uid}-angle`} data-testid="mi-view-angles" data-angle={now}>
        {STILL_ANGLES.map((a) => (
          <Chip key={a.id} selected={now === a.id} aria-pressed={now === a.id} data-angle={a.id} data-testid="mi-view-angle"
            onClick={() => { if (now !== a.id) edit((x) => ({ ok: true, snapshot: setStillView(x, { elevationDeg: a.elevationDeg }) })); }}>{t.ctx(a.name, 'camera angle')}</Chip>
        ))}
      </div>
      <div className="lf-mi-view__size">
        <span className="lf-mi-rowhead">
          <label className="lf-mi-view__label" htmlFor={`${uid}-size`}>{t('Size in frame')}</label>
          <output htmlFor={`${uid}-size`} data-testid="mi-view-value">{pct}%</output>
        </span>
        <input id={`${uid}-size`} type="range" min={minPct} max={maxPct} step={stepPct} value={pct} aria-valuetext={`${pct}%`} data-testid="mi-view-size"
          onChange={(e) => { const v = Number(e.currentTarget.value); setDrag(v); want.current = v; if (!raf.current) raf.current = requestAnimationFrame(commit); }}
          onPointerUp={flush} onPointerCancel={flush} onKeyUp={flush} onBlur={flush} />
      </div>
    </div>
  );
}
