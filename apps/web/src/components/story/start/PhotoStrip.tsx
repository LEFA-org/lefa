// 시작 흐름의 사진 줄: 고르기(눌림) · 표시(지점 수 또는 체크) · 새로 올리기
import { Plus } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { useT } from '@/lib/i18n';
import type { StoryFiles } from '@api/lib/story';

export function PhotoStrip({ photos, files, label, pressed, onPick, badge, name, upload, uploading, onUploaded }: {
  photos: string[]; files: StoryFiles; label: string; pressed: (id: string) => boolean; onPick: (id: string) => void;
  badge: (id: string) => ReactNode; name: (id: string, i: number) => string;
  upload: (f: File) => Promise<string | null>; uploading: boolean; onUploaded: (id: string) => void;
}) {
  const t = useT(); const input = useRef<HTMLInputElement>(null);
  return (
    <div className="lf-start__strip" role="group" aria-label={label}>
      {photos.map((id, i) => {
        const mark = badge(id);
        return (
          <button key={id} type="button" className="lf-start__thumb" aria-pressed={pressed(id)} aria-label={name(id, i)} onClick={() => onPick(id)}>
            <img src={files[id]?.url} alt="" loading="lazy" />
            {mark !== null && <span className="lf-start__badge" aria-hidden>{mark}</span>}
          </button>
        );
      })}
      <button type="button" className="lf-start__thumb lf-start__add" aria-label={t('Upload photo')} disabled={uploading} aria-busy={uploading} onClick={() => input.current?.click()}><Plus size={20} aria-hidden /></button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden data-testid="story-start-upload" onChange={async (e) => {
        const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
        const id = await upload(file); if (id) onUploaded(id);
      }} />
    </div>
  );
}
