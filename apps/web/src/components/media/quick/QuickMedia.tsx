// Quick Create "Content · Photos and videos" (D4 MLQ01 · N4.4d): 프로젝트의 사진 · 영상 줄 + 끝의 "+" (올리기).
// 올린 것은 비어 있는 사진 · 영상 장면을 먼저 채우고, 남으면 끝에 3초 장면으로 (placeNewMedia — 전체 길이 한도 안에서). 되돌리기 한 단계
import { Play } from 'lucide-react';
import { useToast } from 'ultima-ds';
import { AssetUploadButton } from '@/components/media/AssetUpload';
import { useT } from '@/lib/i18n';
import { placeNewMedia } from '@api/lib/media-editor-scene';
import type { QuickFile } from './QuickPreview';
import type { OpResult, ProjectSnapshot } from '@api/lib/media-scene';
import '@/styles/media-w1b.css';

export function QuickMedia({ projectId, files, q }: { projectId: string; files: Record<string, QuickFile>; q: { apply: (op: (s: ProjectSnapshot) => OpResult) => OpResult } }) {
  const t = useT(); const { toast } = useToast();
  const list = Object.entries(files).filter(([, f]) => (f.kind === 'image' || f.kind === 'video') && f.url);
  return <>
    <h2 className="lf-mq-h">{t('Photos and videos')}</h2>
    <ul className="lf-mq-photos lf-mw1b-qphotos" data-testid="quick-media">
      {list.map(([id, f]) => (
        <li key={id} data-kind={f.kind}>
          {f.kind === 'video' ? (f.poster ? <img src={f.poster} alt={f.name || t('Video')} /> : <span className="lf-mw1b-qvid" role="img" aria-label={f.name || t('Video')}><Play size={16} aria-hidden /></span>)
            : <img src={f.url!} alt={f.name || t('Photo')} />}
          {f.kind === 'video' && f.poster && <span className="lf-mw1b-qbadge" aria-hidden><Play size={10} /></span>}
        </li>
      ))}
      <li>
        <AssetUploadButton projectId={projectId} label={t('Add photos or videos')} compactPlus testId="quick-add-media"
          onAdded={(all) => {
            let placed = 0; const added = all.flatMap((a) => (a.kind === 'audio' ? [] : [{ ...a, kind: a.kind }])); // 이 단추는 사진 · 영상만 받는다
            q.apply((x) => { const r = placeNewMedia(x, added); placed = r.placed; return { ok: true, snapshot: r.snapshot }; });
            if (placed < added.length) toast({ title: t('Some files were added to the project but not to the video. It’s at its length limit.'), tone: 'info' });
          }} />
      </li>
    </ul>
  </>;
}
