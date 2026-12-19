// Photo Mode S2 · 촬영 설정 패널 (환경 · 카메라 · 브릭 표현 · 출력). 설정 규칙은 @api/lib/photo의 순수 함수가 정본이다 — 여기는 그리고 onChange만 부른다.
// 숫자(범위 · 크기)는 PHOTO_CONFIG에서 읽는다. 바꾸면 즉시 onChange (뷰어에 바로 반영). 한 번에 한 구역만 펼친다
import { useId, type ReactNode } from 'react';
import { AlignHorizontalSpaceAround, Box, Camera, Check, ChevronDown, Crosshair, Crop, Maximize, RotateCcw, Sun, TriangleAlert, X } from 'lucide-react';
import { Switch } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import {
  PHOTO_BACKGROUND_PAINT, PHOTO_CONFIG, PHOTO_ENVIRONMENTS, PHOTO_LENSES, PHOTO_MATERIALS, PHOTO_SOLIDS,
  SETTING_SECTIONS, enabledQualities, photoOutputSize, resetSection, sectionChanged, setEnvironment, setTransparent, shadowLocked, sizeLabel,
  type PhotoAspect, type PhotoEnvironment, type PhotoLens, type PhotoMaterial, type PhotoPaint, type PhotoQuality, type PhotoSettings, type PhotoSolid, type SettingSection,
} from '@api/lib/photo';
import '@/styles/photo-settings.css';

export type PhotoSettingsPanelProps = {
  settings: PhotoSettings;
  /** 바꾸면 즉시 부른다 (뷰어에 바로 반영) */
  onChange: (next: PhotoSettings) => void;
  onClose: () => void;
  /** 한 구역만 펼친다 (처음 'environment') */
  open: SettingSection | null;
  onOpenChange: (s: SettingSection | null) => void;
  /** 뷰어 장면 영역의 가로 / 세로 — '현재 화면' 출력 크기 계산 */
  hostRatio: number;
  /** 직교 카메라면 렌즈 3종을 숨기고 안내 문장 */
  ortho: boolean;
  onLevelHorizon: () => void;
  onFrameAll: () => void;
  onFocusSelect: () => void;
  /** 브릭 표현 구역의 노트 (변환 중 인쇄/부품이 빠졌을 때). null이면 없다 */
  printNote: { kind: 'prints' | 'parts'; count: number } | null;
  /** 현재 모델 썸네일 (data URL). null이면 회색 자리 */
  materialThumbs: { realistic: string | null; clean: string | null };
  /** 데스크톱 오른쪽 패널(side) / 모바일 아래 시트(sheet) */
  variant?: 'side' | 'sheet';
  /** 고를 수 있는 화면비 (Media Lab 출발은 이미지 네 가지). 없으면 전부 */
  aspects?: readonly PhotoAspect[];
};

/** 상단 바의 화면비 드롭다운과 패널이 같은 순서 · 이름을 쓴다 (16:9가 새 대표 후보의 기본 비율이라 현재 화면 다음에 먼저) */
export const ASPECT_ORDER: readonly PhotoAspect[] = ['current', '16:9', '1:1', '4:5', '9:16'];
export const aspectLabel = (t: T, a: PhotoAspect): string => (a === 'current' ? t.ctx('Current view', 'photo') : a);

const ENV_LABEL: Record<PhotoEnvironment, string> = { bright_studio: 'Bright studio', dark_studio: 'Dark studio', soft_daylight: 'Soft daylight', solid: 'Solid color' };
const SOLID_LABEL: Record<PhotoSolid, string> = { warm_paper: 'Warm paper', sunny: 'Sunny', brick_red: 'Brick red' };
const LENS_LABEL = (t: T, l: PhotoLens) => (l === 'wide' ? t.ctx('Wide', 'photo') : l === 'tele' ? t('Telephoto') : t.ctx('Standard', 'photo'));
const MATERIAL_LABEL = (t: T, m: PhotoMaterial) => (m === 'realistic' ? t.ctx('Realistic', 'photo') : t.ctx('Clean', 'photo'));
const QUALITY_LABEL = (t: T, q: PhotoQuality) => (q === 'light' ? t.ctx('Light', 'photo') : t.ctx('Default', 'photo'));
const SECTION_ICON: Record<SettingSection, ReactNode> = { environment: <Sun size={18} />, camera: <Camera size={18} />, material: <Box size={18} />, output: <Crop size={18} /> };

/** 배경 칠하기(뷰어가 PNG에 칠하는 것과 같은 PHOTO_BACKGROUND_PAINT)를 견본 CSS로 */
function paintCss(p: PhotoPaint): string {
  switch (p.type) {
    case 'solid': return p.color;
    case 'linear': return `linear-gradient(to bottom, ${p.top}, ${p.bottom})`;
    case 'radial': return `radial-gradient(circle at 50% 42%, ${p.inner}, ${p.outer})`;
    default: return 'transparent';
  }
}
const solidSwatch = (solid: PhotoSolid | null): string => paintCss(PHOTO_BACKGROUND_PAINT[solid ?? PHOTO_CONFIG.defaultSolid]);
const envSwatch = (e: PhotoEnvironment, solid: PhotoSolid | null): string => {
  const bg = PHOTO_CONFIG.environments[e].background;
  return bg ? paintCss(PHOTO_BACKGROUND_PAINT[bg]) : solidSwatch(solid);
};

export function PhotoSettingsPanel(p: PhotoSettingsPanelProps) {
  const t = useT();
  const uid = useId();
  const s = p.settings;
  const sheet = p.variant === 'sheet';
  const { intensity: I, azimuthDeg: A } = PHOTO_CONFIG.lighting;
  const locked = shadowLocked(s);
  const pct = Math.round(s.look.brightness * 100);
  const deg = Math.round(s.look.azimuthDeg);
  const size = photoOutputSize(s.aspect, s.quality, p.hostRatio);

  const set = (next: PhotoSettings) => p.onChange(next);
  const setLook = (patch: Partial<PhotoSettings['look']>) => set({ ...s, look: { ...s.look, ...patch } });

  const summary: Record<SettingSection, string> = {
    environment: t(ENV_LABEL[s.look.environment]),
    camera: p.ortho ? t('Orthographic') : LENS_LABEL(t, s.lens),
    material: MATERIAL_LABEL(t, s.material),
    output: `${aspectLabel(t, s.aspect)} · ${t.num(PHOTO_CONFIG.qualities[s.quality].longSide)}px`,
  };
  const names: Record<SettingSection, string> = { environment: t.ctx('Environment', 'photo'), camera: t('Camera'), material: t('Brick look'), output: t.ctx('Output', 'photo') };

  const reset = (section: SettingSection) => (
    <button type="button" className="lf-phs-btn lf-phs-btn--ghost" disabled={!sectionChanged(s, section)} onClick={() => set(resetSection(s, section))} data-testid={`photo-reset-${section}`}>
      <RotateCcw size={16} aria-hidden="true" />{t('Reset this section')}
    </button>
  );

  const body: Record<SettingSection, ReactNode> = {
    environment: <>
      <div className="lf-phs-cards" role="group" aria-label={names.environment}>
        {PHOTO_ENVIRONMENTS.map((e) => (
          <button key={e} type="button" className="lf-phs-card" aria-pressed={s.look.environment === e} onClick={() => set(setEnvironment(s, e))} data-testid={`photo-env-${e}`}>
            <span className="lf-phs-card__swatch" style={{ background: envSwatch(e, s.look.solid) }} aria-hidden="true" />
            <span className="lf-phs-card__name">{t(ENV_LABEL[e])}</span>
            {s.look.environment === e && <Check size={14} className="lf-phs-card__check" aria-hidden="true" />}
          </button>
        ))}
      </div>
      {s.look.environment === 'solid' && (
        <div className="lf-phs-field" role="group" aria-label={t('Background color')}>
          <span className="lf-phs-label">{t('Background color')}</span>
          <div className="lf-phs-solids">
            {PHOTO_SOLIDS.map((c) => (
              <button key={c} type="button" className="lf-phs-solid" aria-pressed={s.look.solid === c} onClick={() => setLook({ solid: c })} data-testid={`photo-solid-${c}`}>
                <span className="lf-phs-solid__chip" style={{ background: solidSwatch(c) }} aria-hidden="true" />
                <span>{t(SOLID_LABEL[c])}</span>
                {s.look.solid === c && <Check size={14} aria-hidden="true" />}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="lf-phs-field">
        <label className="lf-phs-label" htmlFor={`${uid}-bright`}>{t('Brightness')}</label>
        <span className="lf-phs-range">
          <input id={`${uid}-bright`} type="range" min={I.min} max={I.max} step={0.05} value={Math.min(I.max, Math.max(I.min, s.look.brightness))} aria-valuetext={`${pct}%`}
            onChange={(e) => setLook({ brightness: Number(e.currentTarget.value) })} data-testid="photo-brightness" />
          <output htmlFor={`${uid}-bright`}>{pct}%</output>
        </span>
      </div>
      <div className="lf-phs-field">
        <label className="lf-phs-label" htmlFor={`${uid}-dir`}>{t('Light direction')}</label>
        <span className="lf-phs-range">
          <input id={`${uid}-dir`} type="range" min={A.min} max={A.max} step={5} value={Math.min(A.max, Math.max(A.min, deg))} aria-valuetext={t('{n}° from the camera', { n: deg })}
            onChange={(e) => setLook({ azimuthDeg: Number(e.currentTarget.value) })} data-testid="photo-direction" />
          <output htmlFor={`${uid}-dir`}>{deg}°</output>
        </span>
      </div>
      <div className="lf-phs-field">
        <label className="lf-phs-row" data-locked={locked || undefined}>
          <span className="lf-phs-row__text"><span className="lf-phs-label">{t('Floor shadow')}</span>
            {locked && <span className="lf-phs-hint">{t('Locked by the transparent background. It comes back when you turn that off.')}</span>}</span>
          <Switch checked={!locked && s.look.shadow} disabled={locked} aria-label={t('Floor shadow')} onChange={(e) => setLook({ shadow: e.currentTarget.checked })} data-testid="photo-shadow" />
        </label>
      </div>
      {reset('environment')}
    </>,

    camera: <>
      {p.ortho
        ? <p className="lf-phs-hint lf-phs-hint--box">{t('This view uses an orthographic camera, so you cannot choose a lens.')}</p>
        : <>
          <div className="lf-phs-seg" role="group" aria-label={t('Lens')}>
            {PHOTO_LENSES.map((l) => (
              <button key={l} type="button" className="lf-phs-seg__btn" aria-pressed={s.lens === l} onClick={() => set({ ...s, lens: l })} data-testid={`photo-lens-${l}`}>{LENS_LABEL(t, l)}</button>
            ))}
          </div>
          <p className="lf-phs-hint">{t('Changing the lens keeps the model about the same size on screen and adjusts the distance.')}</p>
        </>}
      <div className="lf-phs-actions">
        <button type="button" className="lf-phs-btn" onClick={p.onLevelHorizon} data-testid="photo-level"><AlignHorizontalSpaceAround size={16} aria-hidden="true" />{t('Level horizon')}</button>
        <button type="button" className="lf-phs-btn" onClick={p.onFrameAll} data-testid="photo-frameall"><Maximize size={16} aria-hidden="true" />{t('Frame all')}</button>
        <button type="button" className="lf-phs-btn" onClick={p.onFocusSelect} data-testid="photo-focus-select"><Crosshair size={16} aria-hidden="true" />{t('Select focus')}</button>
      </div>
      {reset('camera')}
    </>,

    material: <>
      <div className="lf-phs-mats" role="group" aria-label={t('Brick look')}>
        {PHOTO_MATERIALS.map((m) => {
          const src = p.materialThumbs[m];
          return (
            <button key={m} type="button" className="lf-phs-mat" aria-pressed={s.material === m} onClick={() => set({ ...s, material: m })} data-testid={`photo-material-${m}`}>
              <span className="lf-phs-mat__thumb" aria-hidden="true">{src ? <img src={src} alt="" draggable={false} /> : null}{s.material === m && <Check size={14} className="lf-phs-mat__check" />}</span>
              <span className="lf-phs-mat__name">{MATERIAL_LABEL(t, m)}</span>
              <span className="lf-phs-mat__desc">{m === 'realistic' ? t('Plastic shine and contact shadows') : t('Clear colors and build edges')}</span>
            </button>
          );
        })}
      </div>
      {p.printNote && (
        <p className="lf-phs-note" role="note" data-testid="photo-print-note">
          <TriangleAlert size={16} aria-hidden="true" />
          <span>{p.printNote.kind === 'prints'
            ? t('The conversion left out {count}. It may not show in the photo.', { count: t.plural(p.printNote.count, 'printed detail') })
            : t('The conversion left out {count}.', { count: t.plural(p.printNote.count, 'part') })}</span>
        </p>
      )}
      {reset('material')}
    </>,

    output: <>
      <div className="lf-phs-field" role="group" aria-label={t('Aspect ratio')}>
        <span className="lf-phs-label">{t('Aspect ratio')}</span>
        <div className="lf-phs-list">
          {(p.aspects ?? ASPECT_ORDER).map((a) => (
            <button key={a} type="button" className="lf-phs-opt" aria-pressed={s.aspect === a} onClick={() => set({ ...s, aspect: a })} data-testid={`photo-aspect-${a}`}>
              <span className="lf-phs-opt__name">{aspectLabel(t, a)}</span>
              <span className="lf-phs-opt__size">{sizeLabel(photoOutputSize(a, s.quality, p.hostRatio))}</span>
              {s.aspect === a ? <Check size={14} aria-hidden="true" /> : <span className="lf-phs-opt__gap" aria-hidden="true" />}
            </button>
          ))}
        </div>
      </div>
      <div className="lf-phs-field" role="group" aria-label={t.ctx('Quality', 'photo')}>
        <span className="lf-phs-label">{t.ctx('Quality', 'photo')}</span>
        <div className="lf-phs-seg">
          {enabledQualities().map((q) => (
            <button key={q} type="button" className="lf-phs-seg__btn" aria-pressed={s.quality === q} onClick={() => set({ ...s, quality: q })} data-testid={`photo-quality-${q}`}>
              {QUALITY_LABEL(t, q)} <span className="lf-phs-seg__sub">{t.num(PHOTO_CONFIG.qualities[q].longSide)}px</span>
            </button>
          ))}
        </div>
      </div>
      <div className="lf-phs-field">
        <label className="lf-phs-row">
          <span className="lf-phs-row__text"><span className="lf-phs-label">{t('Transparent background')}</span><span className="lf-phs-hint">{t('The floor and shadow come out too.')}</span></span>
          <Switch checked={s.look.transparent} aria-label={t('Transparent background')} onChange={(e) => set(setTransparent(s, e.currentTarget.checked))} data-testid="photo-transparent" />
        </label>
      </div>
      <p className="lf-phs-size">PNG · {sizeLabel(size)}</p>
      {reset('output')}
    </>,
  };

  return (
    <aside className="lf-phs" data-variant={sheet ? 'sheet' : 'side'} aria-label={t('Shooting settings')} data-testid="photo-settings">
      {sheet && <span className="lf-phs__grab" aria-hidden="true" />}
      <header className="lf-phs__head">
        <div className="lf-phs__title">
          <h2>{t('Shooting settings')}</h2>
          <p>{t('Changes show in the viewer right away.')}</p>
        </div>
        <button type="button" className="lf-phs-x" onClick={p.onClose} aria-label={t('Close shooting settings')} data-testid="photo-settings-close"><X size={18} aria-hidden="true" /></button>
      </header>
      {SETTING_SECTIONS.map((sec) => {
        const isOpen = p.open === sec;
        return (
          <section key={sec} className="lf-phs-sec" data-open={isOpen || undefined}>
            <h3 className="lf-phs-sec__h">
              <button type="button" className="lf-phs-sec__btn" id={`${uid}-h-${sec}`} aria-expanded={isOpen} aria-controls={`${uid}-b-${sec}`} onClick={() => p.onOpenChange(isOpen ? null : sec)} data-testid={`photo-sec-${sec}`}>
                <span className="lf-phs-sec__icon" aria-hidden="true">{SECTION_ICON[sec]}</span>
                <span className="lf-phs-sec__text"><span className="lf-phs-sec__name">{names[sec]}</span><span className="lf-phs-sec__val">{summary[sec]}</span></span>
                <ChevronDown size={18} className="lf-phs-sec__chev" aria-hidden="true" />
              </button>
            </h3>
            <div className="lf-phs-sec__body" id={`${uid}-b-${sec}`} role="region" aria-labelledby={`${uid}-h-${sec}`} hidden={!isOpen}>{body[sec]}</div>
          </section>
        );
      })}
    </aside>
  );
}
