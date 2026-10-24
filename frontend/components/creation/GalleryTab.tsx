import { EmptyState } from '@lefa/ui';
import type { CreationDetail } from '@/lib/types';

/** Every gallery image at full width with its caption. */
export function GalleryTab({ detail }: { detail: CreationDetail }) {
  const { media, creation: c } = detail;
  if (media.length === 0) return <EmptyState title="사진이 없어요">창작자가 올린 사진이 이곳에 모여요.</EmptyState>;
  return (
    <div className="gallery-list">
      {media.map((m, i) => (
        <figure key={m.id}>
          <img src={m.url} alt={m.altText || `${c.title} 사진 ${i + 1}`} loading={i === 0 ? 'eager' : 'lazy'} width={1600} height={1200} />
          {m.caption && <figcaption>{m.caption}</figcaption>}
        </figure>
      ))}
    </div>
  );
}
