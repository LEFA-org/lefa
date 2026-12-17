// 영상 완료 화면의 "Caption" 카드 (FT-MI-O3 · O3b · O3c · OM1b): 고쳐 쓸 수 있는 글상자(저장하지 않는다) + 복사 단추. 주소 줄은 공개한 작품일 때만 — 없으면 그 줄을 빼고 이유를 한 줄로 알린다.
// 브라우저에서만 만들어 클립보드로 간다 (서버에 보내지 않는다)
import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Textarea, useToast } from '@/ui';
import { useT } from '@/lib/i18n';
import { captionOf } from '@api/lib/media-outro-caption';

/** 복사했다는 표시가 머무는 시간 (ms). TBD */
const COPIED_MS = 2000;

export function CaptionCard({ title, link, panel }: { title: string; link: string | null; panel: boolean }) {
  const t = useT(); const { toast } = useToast();
  const [text, setText] = useState(() => captionOf(t, { title, link }));
  const [copied, setCopied] = useState(false); const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch {
      // 클립보드 권한이 없으면 글상자를 선택해 둔다 (직접 복사)
      document.querySelector<HTMLTextAreaElement>('[data-testid=caption-text]')?.select(); return;
    }
    setCopied(true); clearTimeout(timer.current); timer.current = setTimeout(() => setCopied(false), COPIED_MS);
    toast({ title: t('Caption copied'), tone: 'success' });
  };
  return (
    <section className="lf-mpanel lf-mx__caption" aria-labelledby="mx-caption" data-testid="export-caption">
      <h3 id="mx-caption" className="lf-mx__label">{t('Caption')}</h3>
      <Textarea rows={5} value={text} aria-labelledby="mx-caption" aria-describedby="mx-caption-help" onChange={(e) => setText(e.target.value)} data-testid="caption-text" />
      <p id="mx-caption-help" className="lf-caption">{t('You can edit it. It isn’t saved.')}</p>
      {!link && <p className="lf-caption" data-testid="caption-no-link">{t('This work isn’t public, so the link line is left out.')}</p>}
      <div><Button variant="secondary" size={panel ? 'lg' : 'md'} fullWidth={panel} leadingIcon={copied ? <Check size={16} /> : <Copy size={16} />} onClick={copy} data-testid="caption-copy" data-copied={copied || undefined}>{copied ? t('Copied') : t('Copy caption')}</Button></div>
    </section>
  );
}
