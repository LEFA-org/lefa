// '표지와 작가 정보' 블록의 편집 칸 (S03): 대표 이미지를 작품 사진 중에서 바로 바꾼다.
// 작업실의 사진 탭과 같은 액션을 쓴다 — 고치는 쪽에만 쓰고, 게시한 작품은 게시 확인을 해야 방문자에게 바뀐다
import { Crop, Image as ImageIcon, Upload } from 'lucide-react';
import { useRef, useState, useTransition, type KeyboardEvent } from 'react';
import { Button, useToast } from 'ultima-ds';
import { addProjectPhotos, setCover } from '@/actions/studio';
import { QuickEdit } from '@/components/studio/QuickEdit';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import type { StoryEdit } from '@api/lib/story-edit';
import '@/styles/story-edit.css';

export function CoverPanel({ workId, cover, edit }: { workId: string; cover: string | null; edit: StoryEdit }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const [pending, start] = useTransition();
  const [touching, setTouching] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null); const framing = useRef<HTMLDivElement>(null);
  const at = edit.photos.findIndex((p) => p.id === edit.coverId);
  const current = edit.photos[at] ?? null;
  const touched = edit.photos.find((p) => p.id === touching) ?? null;
  const run = (fn: () => Promise<{ error?: string } | undefined>) => start(async () => {
    try {
      const r = await fn();
      if (r?.error) toast({ title: t(r.error), tone: 'danger' });
    } catch { toast({ title: t('Couldn’t upload. Check your connection and try again.'), tone: 'danger' }); }
    router.refresh();
  });
  const closeTouch = () => { setTouching(null); router.refresh(); setTimeout(() => framing.current?.querySelector<HTMLElement>('[data-framing]')?.focus(), 0); };
  // 다듬기 화면이 떠 있는 동안 Tab은 그 안에서 돈다 (휴대폰 시트는 QuickEdit이 스스로 가둔다)
  const trap = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || e.defaultPrevented) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"], [role=slider]')].filter((el) => el.offsetParent);
    const first = all[0]; const last = all[all.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  };
  const upload = (file: File) => run(() => { const f = new FormData(); f.set('cover', 'on'); f.append('photos', file); return addProjectPhotos(workId, f); });
  return (
    <section className="lf-stack" style={{ gap: 12 }} aria-label={t('Featured image')}>
      <h2 className="lf-h2">{t('Featured image')}</h2>
      {cover ? <img className="lf-se-cover__now" src={cover} alt={t('Featured image')} /> : <span className="lf-se-cover__now"><ImageIcon size={24} aria-hidden /></span>}
      {edit.photos.length ? (
        <>
          <span className="lf-caption">{t('This work’s photos · choose one to change it')}</span>
          <div className="lf-se-cover__grid" role="group" aria-label={t('This work’s photos')}>
            {edit.photos.map((p, i) => (
              <button key={p.id} type="button" aria-pressed={p.id === edit.coverId} aria-label={t('Photo {n}', { n: i + 1 })} disabled={pending}
                onClick={() => { if (p.id !== edit.coverId) run(() => setCover(workId, p.id, edit.coverId)); }}>
                <img src={p.url} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        </>
      ) : <span className="lf-caption">{t('No photos yet. Upload one.')}</span>}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden data-testid="cover-upload" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} />
      <div ref={framing} className="lf-se-cover__actions">
        <Button variant="secondary" leadingIcon={<Upload size={16} />} loading={pending} onClick={() => input.current?.click()}>{t('Upload photo')}</Button>
        <Button variant="secondary" leadingIcon={<Crop size={16} />} data-framing disabled={!current || pending} onClick={() => setTouching(current!.id)}>{t('Adjust framing')}</Button>
      </div>
      <p className="lf-caption">{t('The gallery and search cards use this photo too. Visitors see it after you check and publish.')}</p>
      {touched && (
        <div className="lf-se-cover__touch" onKeyDown={trap}>
          <QuickEdit key={touched.id} projectId={workId} photo={touched} name={t('Featured image')} index={at < 0 ? 0 : at} total={edit.photos.length} onClose={closeTouch} />
        </div>
      )}
    </section>
  );
}
