// 프로젝트 개요의 "Files in this project" (D4 MLS04 · ML-004 · API-04): 모델 · 사진 · 영상 · 로고 목록, "Add files"(사진 · 영상), "Add a logo",
// 파일마다 빼기(영상에서 쓰는 중이면 서버가 거절하고 이유를 알린다) · 로고로 쓰기. 작품에서 가져온 사진은 빼도 작품에 그대로 남는다
import { Box, Image as ImageIcon, Stamp, Trash2, Video } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog, IconButton, Tag, Tooltip, useToast } from 'ultima-ds';
import { removeMediaProjectAsset, setMediaProjectLogo } from '@/actions/media-projects';
import { assetName } from '@/components/media/MyMedia';
import { AssetUploadButton } from '@/components/media/AssetUpload';
import { useT, type T } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { ASSETS_PER_PROJECT, PHOTOS_MAX, UPLOAD_RULES } from '@api/lib/media-project-config';
import type { ProjectAsset, ProjectDetail } from '@api/lib/media-projects';
import '@/styles/media-w1b.css';

const size = (n: number | null) => (n ? `${(n / 1024 / 1024).toFixed(1)} MB` : null);
const fileTag = (t: T, s: 'pending' | 'ready' | 'failed') => s === 'ready' ? <Tag color="success" dot>{t('Ready')}</Tag> : s === 'pending' ? <Tag color="info" dot>{t('Preparing')}</Tag> : <Tag color="danger" dot>{t('Failed')}</Tag>;

export function ProjectFiles({ project: p }: { project: Pick<ProjectDetail, 'id' | 'model' | 'assets'> }) {
  const t = useT(); const { toast } = useToast(); const router = useRouter();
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
          <AssetUploadButton projectId={p.id} label={t('Add files')} testId="project-add-files" />
          <AssetUploadButton projectId={p.id} label={t('Add a logo')} logo variant="ghost" icon={<Stamp size={14} />} testId="project-add-logo" />
        </span>
      </div>
      <span className="lf-caption">{t('Photos up to {photo} MB and videos up to {video} MB, {n} at a time. Up to {photos} photos and {videos} videos in a project.',
        { photo: UPLOAD_RULES.image.maxMB, video: UPLOAD_RULES.video.maxMB, n: PHOTOS_MAX, photos: ASSETS_PER_PROJECT.image, videos: ASSETS_PER_PROJECT.video })}</span>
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
              <span className="lf-mproj__ficon" aria-hidden>{a.role === 'logo' ? <Stamp size={16} /> : a.kind === 'video' ? <Video size={16} /> : <ImageIcon size={16} />}</span>
              <span className="lf-stack" style={{ gap: 2, minWidth: 0, flex: 1 }}><b className="lf-clamp1">{name}</b>
                <span className="lf-caption">{a.status === 'failed' ? t(a.error ?? 'Something went wrong.') : [a.role === 'logo' ? t('Logo') : a.kind === 'video' ? t('Video') : t('Photo'), a.fromWork ? t('from the work') : null, size(a.bytes)].filter(Boolean).join(' · ')}</span></span>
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
      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} size="sm" title={t('Remove “{name}” from the project?', { name: removing?.name ?? '' })}
        description={removing?.asset.fromWork ? t('It stays in your work. Only this project stops using it.') : t('The uploaded file is deleted unless another project uses it.')}
        footer={<><Button variant="ghost" onClick={() => setRemoving(null)}>{t('Cancel')}</Button><Button variant="danger" loading={pending} onClick={remove} data-testid="project-file-remove-confirm">{t('Remove')}</Button></>} />
    </section>
  );
}
