// 이미지 모드 편집기의 자리들 (FT-MI-B1 · AM1): 왼쪽 Layers · 사진 바꾸기 · 크기 한 줄. 이미지는 시간이 없어서 장면 줄 · 타임라인 · 재생 줄 · 템플릿 갤러리가 없다.
// 편집은 영상과 같은 연산 (setShown · setWork · setBackground · setAspect …)이고 같은 되돌리기 이력 · 자동 저장을 쓴다 — 글자는 useEditor의 normalize(stillNormalize)가 프레임 0에서 보이게 맞춘다
import { Image as ImageIcon, Layers as LayersIcon, Stamp, Type } from 'lucide-react';
import { AssetUploadButton } from '@/components/media/AssetUpload';
import { textName } from '@/components/media/editor/TextPanel';
import { BACKGROUNDS } from '@/lib/media/labels';
import { outputSize } from '@api/lib/media-layout';
import { setSceneSource } from '@api/lib/media-quick';
import { addPhotoAssets, backgroundScope, type Clip, type Track } from '@api/lib/media-scene';
import { useShellContext, type Shell } from './useShell';

/** 이미지 크기 한 줄: "4:5 · 1080 × 1350 px" — 비율마다 MEDIA_CONFIG.image.size (내보내기와 같은 값) */
export function imageSizeLine(t: Shell['t'], aspect: Shell['s']['aspect']): string {
  const { width, height } = outputSize('image', aspect);
  return t('{ratio} · {w} × {h} px', { ratio: aspect, w: width, h: height });
}

/** 왼쪽: 이미지를 이루는 것들 (글자 · 로고 · 사진 · 배경). 글자 · 로고를 누르면 미리보기에서 그것을 고른다 */
export function ImageLayers({ sh }: { sh: Shell }) {
  const { t, s, ed, bounds } = sh;
  const scene = s.scenes[0]!;
  const rows = s.tracks.filter((tr) => tr.type === 'text' || tr.type === 'overlay').flatMap((tr: Track) => tr.clips.map((c: Clip) => ({ tr, c })));
  const bg = backgroundScope(s).project ?? backgroundScope(s).base ?? scene.environment.background;
  const sel = ed.selection;
  return (
    <aside className="lf-ed5-col lf-ed5-col--left lf-mq-side lf-mimg-layers" aria-label={t('Layers')} data-testid="image-layers">
      <div className="lf-c5-head">
        <h2 className="lf-mq-h">{t('Layers')}</h2>
        <span className="lf-caption">{t('Pick a layer to edit it in the preview.')}</span>
      </div>
      <ul className="lf-mimg-layers__list">
        {rows.map(({ tr, c }) => (
          <li key={c.id}>
            <button type="button" className="lf-mimg-layer" aria-pressed={sel?.kind === 'clip' && sel.id === c.id} data-testid="image-layer" data-kind={tr.type} data-layer-clip={c.id}
              onClick={() => ed.select({ kind: 'clip', id: c.id, trackId: tr.id })}>
              {tr.type === 'text' ? <Type size={18} aria-hidden /> : <Stamp size={18} aria-hidden />}
              <span className="lf-clamp1">{tr.type === 'text' ? textName(t, s, c, bounds) : t(tr.name || 'Element')}</span>
            </button>
          </li>
        ))}
        <li>
          <button type="button" className="lf-mimg-layer" aria-pressed={sel?.kind === 'scene'} data-testid="image-layer" data-kind="photo" onClick={() => ed.select({ kind: 'scene', id: scene.id })}>
            <ImageIcon size={18} aria-hidden /><span className="lf-clamp1">{t('Photo')}</span>
          </button>
        </li>
        <li>
          <span className="lf-mimg-layer lf-mimg-layer--static" data-testid="image-layer" data-kind="background">
            <span className="lf-mimg-swatch" style={{ background: BACKGROUNDS[bg].swatch }} aria-hidden /><span className="lf-clamp1">{t('Background')}</span>
          </span>
        </li>
      </ul>
      {rows.length === 0 && <p className="lf-caption" data-testid="image-layers-empty"><LayersIcon size={14} aria-hidden /> {t('No text yet. Turn it on under Words.')}</p>}
    </aside>
  );
}

/** Details의 사진 칸: 지금 사진과 "Replace photo" — 이미지는 사진이 한 장이라 더하지 않고 바꾼다 (새 장면이 생기지 않는다) */
export function ImagePhoto() {
  const { t, s, p, files, edit } = useShellContext();
  const scene = s.scenes[0]!; const cur = scene.assetRefs[0] ?? null; const f = cur ? files[cur] : undefined;
  return (
    <div className="lf-mimg-photo" data-testid="image-photo">
      <span className="lf-mi-label">{t('Photo')}</span>
      <div className="lf-mimg-photo__row">
        {f?.url ? <img src={f.url} alt={f.name || t('Photo')} className="lf-mimg-photo__thumb" /> : <span className="lf-mimg-photo__thumb" aria-hidden><ImageIcon size={18} /></span>}
        <AssetUploadButton projectId={p.id} label={t('Replace photo')} only="image" icon={<ImageIcon size={14} />} testId="image-replace-photo"
          onAdded={(added) => {
            const a = added.find((x) => x.kind === 'image'); if (!a) return;
            edit((x) => { const r = addPhotoAssets(x, [{ id: a.id }]); return r.ok ? setSceneSource(r.snapshot, x.scenes[0]!.id, a.id) : r; });
          }} />
      </div>
    </div>
  );
}
