// Look의 "배경 사진": 모델 뒤에 사용자의 사진을 깐다 (장면 환경의 선택 필드 environment.backgroundImage — 프로젝트 전체에 한 번, 배경 프리셋과 같은 범위).
// 기본 화면 = 올리기 · (올린 뒤) 맞춤 + 어둡게. 확대 · 위치 · 밝기 · 채도 · 대비 · 흐림은 접어 두고 "사진 설정 더 보기"로 편다. 숫자는 모두 media-bgphoto-config (TBD).
// 슬라이더 값은 사진에만 적용된다 — 모델을 비추는 빛(Lighting)은 따로다 (사진 밝기를 바꿔도 모델 빛은 그대로)
import { ChevronDown, ImagePlus, RotateCcw, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Button, SegmentedControl } from '@/ui';
import { useAssetUpload } from '@/components/media/AssetUpload';
import { uploadAccept } from '@api/lib/media-project-config';
import { BACKGROUND_PHOTO_CONFIG, type BackgroundPhotoFit } from '@api/lib/media-bgphoto-config';
import { backgroundImageOf, defaultBackgroundImage, setProjectBackgroundImage, type BackgroundImage } from '@api/lib/media-scene/background-image';
import { hasModelScene } from './template-parts';
import type { Shell } from './useShell';

type Num = 'scale' | 'brightness' | 'saturation' | 'contrast' | 'blur' | 'dim';
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function BackgroundPhotoRows({ sh }: { sh: Shell }) {
  const { t, s, p, files, edit } = sh;
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const bg = backgroundImageOf(s);
  const K = BACKGROUND_PHOTO_CONFIG;
  const { busy, upload } = useAssetUpload(p.id, { only: 'image', onAdded: (added) => { const a = added[0]; if (a) edit((x) => setProjectBackgroundImage(x, { assetId: a.id })); } });
  const patch = (v: Partial<Omit<BackgroundImage, 'assetId'>>, key?: string) => { if (bg) edit((x) => setProjectBackgroundImage(x, { assetId: bg.assetId, ...v }), key); };
  const url = bg ? files[bg.assetId]?.url ?? null : null;
  const label = (id: string, text: string, value: string) => <span className="lf-mi-light__head"><label htmlFor={id}>{text}</label><output htmlFor={id}>{value}</output></span>;
  const slider = (field: Num, text: string, value: string, testId: string) => {
    const r = K[field]; const id = `${uid}-${field}`;
    return (
      <div className="lf-mi-light__row">
        {label(id, text, value)}
        <input id={id} type="range" min={r.min} max={r.max} step={r.step} value={bg![field]} aria-valuetext={value} data-testid={testId}
          onChange={(e) => patch({ [field]: Number(e.currentTarget.value) }, `bgphoto:${field}`)} />
      </div>
    );
  };
  const offsetSlider = (axis: 0 | 1, text: string, testId: string) => {
    const r = K.offset; const id = `${uid}-off${axis}`; const v = bg!.offset[axis];
    return (
      <div className="lf-mi-light__row">
        {label(id, text, `${Math.round(v * 100)}`)}
        <input id={id} type="range" min={r.min} max={r.max} step={r.step} value={v} aria-valuetext={`${Math.round(v * 100)}`} data-testid={testId}
          onChange={(e) => { const o: [number, number] = [bg!.offset[0], bg!.offset[1]]; o[axis] = Number(e.currentTarget.value); patch({ offset: o }, `bgphoto:offset${axis}`); }} />
      </div>
    );
  };
  return (
    <div className="lf-mi-bgphoto" data-testid="mi-bgphoto">
      <span className="lf-mi-rowhead" id={`${uid}-head`}><span className="lf-mi-label">{t('Background photo')}</span></span>
      <input ref={input} type="file" accept={uploadAccept(['image'])} hidden aria-labelledby={`${uid}-head`} data-testid="mi-bgphoto-file"
        onChange={(e) => { const f = Array.from(e.currentTarget.files ?? []).slice(0, 1); e.currentTarget.value = ''; void upload(f); }} />
      {!bg ? (
        <>
          {/* 이미지에는 카메라가 돌지 않는다 — 사진 작업은 사진 뒤에, 3D 모델 이미지는 모델 뒤에 */}
          <p className="lf-caption">{!sh.image ? t('Put your own photo behind the model. It stays flat and doesn’t turn with the camera.') : hasModelScene(s) ? t('Put your own photo behind the model.') : t('You can put a background photo behind your photo.')}</p>
          <Button size="md" variant="secondary" leadingIcon={<ImagePlus size={16} />} disabled={busy} onClick={() => input.current?.click()} data-testid="mi-bgphoto-add">{t('Add a photo')}</Button>
        </>
      ) : (
        <div className="lf-mi-light" data-testid="mi-bgphoto-body">
          <div className="lf-mi-bgphoto__bar">
            {url && <img className="lf-mi-bgphoto__thumb" src={url} alt={t('Background photo for this project')} width={44} height={44} />}
            <Button size="md" variant="secondary" disabled={busy} onClick={() => input.current?.click()} data-testid="mi-bgphoto-change">{t('Change photo')}</Button>
            <Button size="md" variant="ghost" leadingIcon={<Trash2 size={16} />} onClick={() => edit((x) => setProjectBackgroundImage(x, null))} data-testid="mi-bgphoto-remove">{t('Remove photo')}</Button>
          </div>
          <SegmentedControl<BackgroundPhotoFit> aria-label={t('Photo fit')} size="md" fullWidth value={bg.fit}
            options={[{ value: 'cover', label: t('Fill the frame') }, { value: 'contain', label: t('Show the whole photo') }]}
            onValueChange={(v) => patch({ fit: v })} />
          {slider('dim', t('Darken photo'), pct(bg.dim), 'mi-bgphoto-dim')}
          <Button size="md" variant="ghost" trailingIcon={<ChevronDown size={16} style={{ transform: open ? 'rotate(180deg)' : undefined }} />} aria-expanded={open} aria-controls={`${uid}-more`} onClick={() => setOpen(!open)} data-testid="mi-bgphoto-more">
            {open ? t('Fewer photo settings') : t('More photo settings')}
          </Button>
          {open && (
            <div className="lf-mi-light" id={`${uid}-more`} data-testid="mi-bgphoto-more-body">
              {slider('scale', t('Photo zoom'), `${bg.scale.toFixed(2)}×`, 'mi-bgphoto-scale')}
              {offsetSlider(0, t('Photo position, left to right'), 'mi-bgphoto-offx')}
              {offsetSlider(1, t('Photo position, top to bottom'), 'mi-bgphoto-offy')}
              {slider('brightness', t('Photo brightness'), pct(bg.brightness), 'mi-bgphoto-brightness')}
              {slider('saturation', t('Photo saturation'), pct(bg.saturation), 'mi-bgphoto-saturation')}
              {slider('contrast', t('Photo contrast'), pct(bg.contrast), 'mi-bgphoto-contrast')}
              {slider('blur', t('Photo blur'), pct(bg.blur), 'mi-bgphoto-blur')}
              <p className="lf-caption">{t('These only change the photo. The light on the model stays the same.')}</p>
              <span className="lf-mi-light__reset"><Button size="sm" variant="ghost" leadingIcon={<RotateCcw size={14} />} onClick={() => edit((x) => setProjectBackgroundImage(x, { ...defaultBackgroundImage(bg.assetId), fit: bg.fit, dim: bg.dim }))} data-testid="mi-bgphoto-reset">{t('Reset photo settings')}</Button></span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
