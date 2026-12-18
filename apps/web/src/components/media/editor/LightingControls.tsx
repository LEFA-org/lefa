// Scene 패널 Look의 Lighting 줄 (D4 MLE01 "Lighting: Studio 3-point", ML-018): 프리셋 · 밝기 · 방향 · 초기화.
// 값은 장면의 environment.lighting — 미리보기 · Quick · 내보내기가 evaluate()의 같은 빛 목록(media-scene lighting)으로 그린다. 슬라이더를 끄는 동안은 되돌리기 한 단계
import { RotateCcw } from 'lucide-react';
import { Button, NativeSelect } from '@/ui';
import { DEFAULT_LIGHTING, IMAGE_LIGHTING_LIMITS, LIGHTING_LIMITS, LIGHTING_PRESETS, isDefaultLighting, wrapAzimuth, type Environment, type LightingPreset, type Scene } from '@api/lib/media-scene';
import { useT } from '@/lib/i18n';
import '@/styles/media-w1a.css';

export const LIGHTING_LABEL: Record<LightingPreset, string> = { 'studio-3-point': 'Studio 3-point', soft: 'Soft', top: 'Top light', dramatic: 'Dramatic', flat: 'Flat' };
type Update = (patch: { environment: Environment }, key?: string) => unknown;
type Props = { id: string; scene: Scene; update: Update };
/** layout 'stacked' = 이미지 모드 Details (F-L1): 이름 · 값 한 줄 → 슬라이더 → 끝값 한 줄, 밝기는 0%~300%. 기본 'row'는 영상 Scene 패널 그대로 */
type RowsProps = Props & { layout?: 'row' | 'stacked' };

const setLighting = (sc: Scene, update: Update, patch: Partial<Environment['lighting']>, key?: string) =>
  update({ environment: { ...sc.environment, lighting: { ...sc.environment.lighting, ...patch } } }, key);

export function LightingSelect({ id, scene: sc, update }: Props) {
  const t = useT();
  return (
    <NativeSelect id={id} value={sc.environment.lighting.preset} onChange={(e) => setLighting(sc, update, { preset: e.currentTarget.value as LightingPreset })} data-testid="scene-lighting">
      {LIGHTING_PRESETS.map((p) => <option key={p} value={p}>{t(LIGHTING_LABEL[p])}</option>)}
    </NativeSelect>
  );
}

export function LightingRows({ id, scene: sc, update, layout = 'row' }: RowsProps) {
  const t = useT();
  const l = sc.environment.lighting;
  const stacked = layout === 'stacked';
  const pct = Math.round(l.intensity * 100);
  const deg = Math.round(wrapAzimuth(l.azimuthDeg));
  const { intensity: I, azimuthDeg: A } = stacked ? IMAGE_LIGHTING_LIMITS : LIGHTING_LIMITS;
  const reset = <Button size="sm" variant="ghost" leadingIcon={<RotateCcw size={14} />} disabled={isDefaultLighting(l)} onClick={() => setLighting(sc, update, DEFAULT_LIGHTING)} data-testid="scene-light-reset">{t('Reset lighting')}</Button>;
  const brightness = () => (
    <input id={`${id}-b`} type="range" min={I.min} max={I.max} step={0.05} value={Math.max(I.min, Math.min(I.max, l.intensity))} aria-valuetext={`${pct}%`} data-testid="scene-light-brightness"
      onChange={(e) => setLighting(sc, update, { intensity: Number(e.currentTarget.value) }, `light-b:${sc.id}`)} />
  );
  const direction = () => (
    <input id={`${id}-d`} type="range" min={A.min} max={A.max} step={5} value={deg} aria-describedby={`${id}-d-help`} aria-valuetext={t('{n}° from the camera', { n: deg })} data-testid="scene-light-direction"
      onChange={(e) => setLighting(sc, update, { azimuthDeg: Number(e.currentTarget.value) }, `light-d:${sc.id}`)} />
  );
  if (stacked) return <>
    <div className="lf-mi-row"><label htmlFor={id}>{t('Lighting')}</label><LightingSelect id={id} scene={sc} update={update} /></div>
    <div className="lf-mi-light" data-testid="mi-light">
      <div className="lf-mi-light__row">
        <span className="lf-mi-light__head"><label htmlFor={`${id}-b`}>{t('Brightness')}</label><output htmlFor={`${id}-b`} data-testid="mi-light-brightness-value">{pct}%</output></span>
        {brightness()}
        <span className="lf-mi-light__ends" aria-hidden><span>{Math.round(I.min * 100)}%</span><span>{Math.round(I.max * 100)}%</span></span>
      </div>
      <div className="lf-mi-light__row">
        <span className="lf-mi-light__head"><label htmlFor={`${id}-d`}>{t('Light direction')}</label><output htmlFor={`${id}-d`} data-testid="mi-light-direction-value">{deg}°</output></span>
        {direction()}
        <span className="lf-mi-light__ends" aria-hidden><span>{A.min}°</span><span>{A.max}°</span></span>
      </div>
      <p id={`${id}-d-help`} className="lf-caption lf-mle-scn-note">{t('0° lights the model from the camera. The light turns with the camera, so the model always gets light from the same direction.')}</p>
      <span className="lf-mi-light__reset">{reset}</span>
    </div>
  </>;
  return <>
    <div className="lf-mle-scn-row"><label htmlFor={id}>{t('Lighting')}</label><LightingSelect id={id} scene={sc} update={update} /></div>
    <div className="lf-mlw-light">
      <div className="lf-mle-scn-row"><label htmlFor={`${id}-b`}>{t('Brightness')}</label>
        <span className="lf-mlw-light__range">
          {brightness()}
          <output htmlFor={`${id}-b`}>{pct}%</output>
        </span>
      </div>
      <div className="lf-mle-scn-row"><label htmlFor={`${id}-d`}>{t('Light direction')}</label>
        <span className="lf-mlw-light__range">
          {direction()}
          <output htmlFor={`${id}-d`}>{deg}°</output>
        </span>
      </div>
      <p id={`${id}-d-help`} className="lf-caption lf-mle-scn-note">{t('0° lights the model from the camera. The light turns with the camera, so the model stays lit the same way.')}</p>
      {reset}
    </div>
  </>;
}
