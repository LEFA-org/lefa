'use client';
import { useState } from 'react';
import { Alert, Badge, Button, Input, UploadWidget } from '@lefa/ui';
import { apiFetch, errorText } from '@/lib/client';
import type { MediaItem } from '@/lib/types';

/**
 * Gallery editor (COM-01): upload, caption/alt text, reorder (buttons or drag), delete.
 * The first image is the cover; the server refuses to remove the last image of a published work.
 */
export function GalleryManager({ creationId, title, initial, disabled }: { creationId: string; title: string; initial: MediaItem[]; disabled?: boolean }) {
  const [media, setMedia] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  const reorder = (next: MediaItem[]) => run(async () => {
    const r = await apiFetch<{ items: MediaItem[] }>(`/creations/${creationId}/media/order`, { method: 'PUT', body: { mediaIds: next.map((m) => m.id) } });
    setMedia(r.items);
  });
  const move = (from: number, to: number) => {
    if (to < 0 || to >= media.length || from === to) return;
    const next = [...media];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m!);
    void reorder(next);
  };
  const edit = (m: MediaItem, patch: { caption?: string; altText?: string }) => run(async () => {
    const u = await apiFetch<MediaItem>(`/creations/${creationId}/media/${m.id}`, { method: 'PATCH', body: patch });
    setMedia((prev) => prev.map((x) => (x.id === m.id ? u : x)));
  });

  return (
    <div className="lefa-stack">
      {error && <Alert tone="danger">{error}</Alert>}
      {media.length === 0 ? (
        <p className="lefa-muted">아직 사진이 없어요. 발행하려면 한 장 이상 필요해요.</p>
      ) : (
        <ol className="media-list" aria-label="갤러리 순서">
          {media.map((m, i) => (
            <li key={m.id} className="media-list__item" draggable={!disabled}
              onDragStart={() => setDragFrom(i)} onDragOver={(e) => e.preventDefault()}
              onDrop={() => { if (dragFrom !== null) move(dragFrom, i); setDragFrom(null); }}>
              <img src={m.thumbUrl} alt={m.altText || `${title} 사진 ${i + 1}`} width={96} height={72} />
              <div className="media-list__meta">
                <span>{i === 0 ? <Badge tone="info">대표 이미지</Badge> : <span className="lefa-muted">{i + 1}번째</span>}</span>
                <Input aria-label={`사진 ${i + 1} 설명`} placeholder="사진 설명 (화면에 표시)" defaultValue={m.caption} maxLength={300} disabled={disabled}
                  onBlur={(e) => { if (e.target.value !== m.caption) void edit(m, { caption: e.target.value }); }} />
                <Input aria-label={`사진 ${i + 1} 대체 텍스트`} placeholder="대체 텍스트 (화면 낭독기용)" defaultValue={m.altText} maxLength={300} disabled={disabled}
                  onBlur={(e) => { if (e.target.value !== m.altText) void edit(m, { altText: e.target.value }); }} />
              </div>
              <div className="media-list__actions">
                <Button size="sm" variant="ghost" disabled={busy || disabled || i === 0} onClick={() => move(i, 0)} aria-label={`사진 ${i + 1}을 대표로`}>대표로</Button>
                <Button size="sm" variant="ghost" disabled={busy || disabled || i === 0} onClick={() => move(i, i - 1)} aria-label={`사진 ${i + 1} 앞으로`}>↑</Button>
                <Button size="sm" variant="ghost" disabled={busy || disabled || i === media.length - 1} onClick={() => move(i, i + 1)} aria-label={`사진 ${i + 1} 뒤로`}>↓</Button>
                <Button size="sm" variant="ghost" disabled={busy || disabled}
                  onClick={() => run(async () => {
                    await apiFetch(`/creations/${creationId}/media/${m.id}`, { method: 'DELETE' });
                    setMedia((prev) => prev.filter((x) => x.id !== m.id));
                  })} aria-label={`사진 ${i + 1} 삭제`}>삭제</Button>
              </div>
            </li>
          ))}
        </ol>
      )}
      {!disabled && (
        <UploadWidget purpose="gallery" label="사진 추가" onUploaded={(a) => void run(async () => {
          const m = await apiFetch<MediaItem>(`/creations/${creationId}/media`, { body: { assetId: a.id, altText: `${title} 사진` } });
          setMedia((prev) => [...prev, m]);
        })} />
      )}
      <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)', margin: 0 }}>
        사진은 업로드 시 회전 보정과 위치정보(EXIF) 제거를 거쳐 저장돼요. 작품이 비공개·보관·제한 상태가 되면 사진도 함께 가려져요.
      </p>
    </div>
  );
}
