// 프로젝트 개요의 "Files in this project" (D4 MLS04 · ML-004 · API-04): 모델 · 사진 · 영상 · 음원 · 로고 목록, "Add files"(사진 · 영상 · 음원), "Add a logo",
// 모델이 없으면 "Add a 3D model" (새 프로젝트의 Upload a model과 같은 확인 · 한도 — 있는 모델을 바꾸지는 않는다: 장면 · 카메라 · 부품 강조가 그 모델을 가리키므로 새 프로젝트로 만든다),
// 파일마다 빼기(영상에서 쓰는 중이면 서버가 거절하고 이유를 알린다) · 로고로 쓰기. 작품에서 가져온 사진은 빼도 작품에 그대로 남는다
import { Box, Image as ImageIcon, Music, Plus, Stamp, Trash2, Video } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button, Dialog, IconButton, Tag, Tooltip, useToast } from 'ultima-ds';
import { addMediaProjectModel, removeMediaProjectAsset, setMediaProjectLogo } from '@/actions/media-projects';
import { assetName } from '@/components/media/MyMedia';
import { AssetUploadButton } from '@/components/media/AssetUpload';
import { useT, type T } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { ASSETS_PER_PROJECT, AUDIO_MAX_MB, AUDIO_NOTE, AUDIO_PER_PROJECT, MODEL_EXTENSIONS, PHOTOS_MAX, PROJECTS_MAX, UPLOAD_RULES, modelContentError, modelFileError, type UploadKind } from '@api/lib/media-project-config';
import type { ProjectAsset, ProjectDetail } from '@api/lib/media-projects';
import '@/styles/media-w1b.css';

const size = (n: number | null) => (n ? `${(n / 1024 / 1024).toFixed(1)} MB` : null);
const mmss = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : null);
/** 개요의 Add files가 받는 것: 사진 · 영상 · 음원 */
const ALL_KINDS: readonly UploadKind[] = ['image', 'video', 'audio'];
const fileTag = (t: T, s: 'pending' | 'ready' | 'failed') => s === 'ready' ? <Tag color="success" dot>{t('Ready')}</Tag> : s === 'pending' ? <Tag color="info" dot>{t('Preparing')}</Tag> : <Tag color="danger" dot>{t('Failed')}</Tag>;

export function ProjectFiles({ project: p }: { project: Pick<ProjectDetail, 'id' | 'model' | 'assets' | 'revision'> }) {
  const t = useT(); const { toast } = useToast(); const router = useRouter();
  const [addingModel, setAddingModel] = useState(false); const modelInput = useRef<HTMLInputElement>(null);
  // 모델 파일 더하기: 고르자마자 이름 · 크기 · 파일 머리를 보고, 올린 뒤에는 파일 확인(변환 상태)으로 간다
  const addModel = async (f: File | undefined) => {
    if (!f || addingModel) return;
    const bad = modelFileError(f) ?? modelContentError(f.name, new Uint8Array(await f.slice(0, 64 * 1024).arrayBuffer()));
    if (bad) { toast({ title: t(bad), tone: 'danger' }); return; }
    setAddingModel(true);
    try {
      const form = new FormData(); form.append('model', f);
      const r = await addMediaProjectModel(p.id, p.revision, form);
      if ('error' in r) { toast({ title: t(r.error, { n: PROJECTS_MAX }), tone: 'danger' }); if (r.code === 'REVISION_CONFLICT') router.refresh(); return; }
      router.push(`/studio/media/projects/${p.id}/check`);
    } finally { setAddingModel(false); }
  };
  const [removing, setRemoving] = useState<{ asset: ProjectAsset; name: string } | null>(null); const [pending, setPending] = useState(false);
  const remove = async () => {
    if (!removing || pending) return;
    setPending(true);
    try {
      const r = await removeMediaProjectAsset(p.id, removing.asset.id);
      if ('error' in r) { toast({ title: t(r.error), tone: r.code === 'IN_USE' ? 'info' : 'danger' }); return; }
      toast({ title: t('Removed from the project'), tone: 'success' }); setRemoving(null); router.refresh();
    } finally { setPending(false); }
  };
  const logo = async (a: ProjectAsset | null) => {
    const r = await setMediaProjectLogo(p.id, a?.id ?? null);
    if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); return; }
    toast({ title: a ? t('Set as the logo') : t('No longer the logo'), tone: 'success' }); router.refresh();
  };
  return (
    <section className="lf-panel lf-stack" aria-labelledby="mp-files" data-testid="project-files">
      <div className="lf-row lf-row--between lf-row--wrap">
        <b id="mp-files">{t('Files in this project')}</b>
        <span className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          <AssetUploadButton projectId={p.id} label={t('Add files')} only={ALL_KINDS} testId="project-add-files" />
          <AssetUploadButton projectId={p.id} label={t('Add a logo')} logo variant="ghost" icon={<Stamp size={14} />} testId="project-add-logo" />
        </span>
      </div>
      <span className="lf-caption">{t('Photos up to {photo} MB and videos up to {video} MB, {n} at a time. Up to {photos} photos and {videos} videos in a project.',
        { photo: UPLOAD_RULES.image.maxMB, video: UPLOAD_RULES.video.maxMB, n: PHOTOS_MAX, photos: ASSETS_PER_PROJECT.image, videos: ASSETS_PER_PROJECT.video })} {t(AUDIO_NOTE, { mb: AUDIO_MAX_MB, n: AUDIO_PER_PROJECT })}</span>
      <ul className="lf-mproj__files">
        {p.model && (
          <li><span className="lf-mproj__ficon" aria-hidden><Box size={16} /></span>
            <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{p.model.version ? `${p.model.title} v${p.model.version}` : p.model.title}</b>
              <span className="lf-caption">{[t('3D model'), p.model.parts ? t('{n} parts', { n: t.num(p.model.parts) }) : null, t('read-only copy')].filter(Boolean).join(' · ')}</span></span>
            {fileTag(t, p.model.state === 'ready' ? 'ready' : p.model.state === 'converting' ? 'pending' : 'failed')}</li>
        )}
        {p.assets.map((a, i) => {
          const name = assetName(t, a, i);
          return (
            <li key={a.id} data-testid="project-file" data-kind={a.kind}>
              <span className="lf-mproj__ficon" aria-hidden>{a.role === 'logo' ? <Stamp size={16} /> : a.kind === 'video' ? <Video size={16} /> : a.kind === 'audio' ? <Music size={16} /> : <ImageIcon size={16} />}</span>
              <span className="lf-stack" style={{ gap: 2, minWidth: 0, flex: 1 }}><b className="lf-clamp1">{name}</b>
                <span className="lf-caption">{a.status === 'failed' ? t(a.error ?? 'Something went wrong.') : [a.role === 'logo' ? t('Logo') : a.kind === 'video' ? t('Video') : a.kind === 'audio' ? t('Music') : t('Photo'), a.fromWork ? t('from the work') : null, a.kind === 'audio' ? mmss(a.durationS) : null, size(a.bytes)].filter(Boolean).join(' · ')}</span></span>
              {fileTag(t, a.status)}
              {a.kind === 'image' && a.status === 'ready' && (a.role === 'logo'
                ? <Button size="sm" variant="ghost" onClick={() => void logo(null)}>{t('Not the logo')}</Button>
                : <Button size="sm" variant="ghost" onClick={() => void logo(a)}>{t('Use as logo')}</Button>)}
              {a.kind !== 'model' && <Tooltip content={t('Remove from the project')}><IconButton size="sm" variant="ghost" icon={<Trash2 size={14} />} aria-label={t('Remove {name} from the project', { name })} onClick={() => setRemoving({ asset: a, name })} data-testid="project-file-remove" /></Tooltip>}
            </li>
          );
        })}
        {!p.model && !p.assets.length && <li className="lf-caption">{t('No files.')}</li>}
      </ul>
      {!p.model && (
        <div className="lf-stack" style={{ gap: 6 }}>
          <div><Button size="sm" leadingIcon={<Plus size={14} />} loading={addingModel} onClick={() => modelInput.current?.click()}>{t('Add a 3D model')}</Button></div>
          <input ref={modelInput} type="file" accept={MODEL_EXTENSIONS.join(',')} className="lf-visually-hidden" tabIndex={-1} aria-hidden data-testid="mp-model-input"
            onChange={(e) => { void addModel(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
          <span className="lf-caption">{t('BrickLink Studio (.io) or LDraw (.ldr, .mpd), up to 64 MB.')}</span>
        </div>
      )}
      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} size="sm" title={t('Remove “{name}” from the project?', { name: removing?.name ?? '' })}
        description={removing?.asset.fromWork ? t('It stays in your work. Only this project stops using it.') : t('The uploaded file is deleted unless another project uses it.')}
        footer={<><Button variant="ghost" onClick={() => setRemoving(null)}>{t('Cancel')}</Button><Button variant="danger" loading={pending} onClick={remove} data-testid="project-file-remove-confirm">{t('Remove')}</Button></>} />
    </section>
  );
}
