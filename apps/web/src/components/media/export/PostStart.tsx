// 내보내기 패널 완료 화면의 "Write a post with it" (Media Lab → 게시물): 만든 이미지·영상이 이미 붙은 새 글 화면으로 이어 준다.
// 눌렀을 때 계정에 보관한 사본이 없으면 먼저 보관한다(올리는 진행이 보인다) → startPost가 그 사본을 내 media로 옮기고 새 글 화면 주소를 돌려준다 (작품에 이어진 프로젝트면 그 작품 · 고른 종류가 채워진 채로).
// 글은 여기서 만들지 않는다 — 새 글 화면이 초안 그대로 열리고, 사용자가 공개 단추를 누르기 전에는 아무것도 공개되지 않는다.
// 샘플 모델로 만든 결과는 글에 쓸 수 없다 (작품에 쓰는 규칙과 같다 — 서버도 SAMPLE로 거절한다)
import { Hammer, PenLine, Presentation } from 'lucide-react';
import { useState } from 'react';
import { Alert, Button, Progress } from '@/ui';
import { startPost } from '@/actions/media-outputs';
import type { OutputSaver } from '@/components/media/SavedOutput';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import type { PostKind } from '@api/lib/media-post-start';
import type { PostStartResult, SavedOutput } from '@api/lib/media-outputs';

/** 서버 거절 코드 → 문구 (영어 문장이 번역 키 — lib/media-outputs의 문구와 같다) */
const REFUSAL: Record<Extract<PostStartResult, { error: string }>['code'], string> = {
  NOT_FOUND: 'We couldn’t find that image or video.',
  EXPIRED: 'The copy in your account has expired. Save it again to use it.',
  TOO_LARGE: 'This image is larger than 20 MB.',
  SAMPLE: 'This was made from a sample model, so it can’t be used in a post.',
  UNKNOWN_SOURCE: 'We can’t tell what this was made from, so it can’t be used in a post.',
};
const VIDEO_TOO_LARGE = 'This video is larger than 100 MB.';

export function PostStart({ still, saved, saver, blob, sample, panel }: {
  still: boolean; saved: SavedOutput | null; saver: OutputSaver; blob: Blob | null;
  /** 샘플 모델로 만든 작업 (글에 쓸 수 없다) */
  sample: boolean; panel: boolean;
}) {
  const t = useT(); const router = useRouter();
  const [busy, setBusy] = useState<PostKind | null>(null);
  const [refused, setRefused] = useState<Extract<PostStartResult, { error: string }> | null>(null);
  const [offline, setOffline] = useState(false);
  const size = panel ? 'lg' : 'md';

  const go = async (kind: PostKind) => {
    if (busy) return;
    setBusy(kind); setRefused(null); setOffline(false);
    try {
      const copy = saved ?? (blob ? await saver.save() : null);
      if (!copy) return; // 보관하지 못했다 — 이유와 다시 하기는 아래 saver.error
      const r = await startPost(copy.id, kind);
      if ('ok' in r) { router.push(r.href); return; }
      setRefused(r);
    } catch { setOffline(true); }
    finally { setBusy(null); }
  };

  const head = <h3 id="mx-poststart" className="lf-mx__label">{t('Write a post with it')}</h3>;
  if (sample) return (
    <section className="lf-mpanel lf-mx__poststart" aria-labelledby="mx-poststart" data-testid="post-start">
      {head}
      <Alert tone="info" title={t(REFUSAL.SAMPLE)} />
    </section>
  );
  const refusal = refused && (refused.code === 'TOO_LARGE' && !still ? VIDEO_TOO_LARGE : REFUSAL[refused.code] ?? REFUSAL.NOT_FOUND);
  return (
    <section className="lf-mpanel lf-mx__poststart" aria-labelledby="mx-poststart" data-testid="post-start">
      {head}
      <p className="lf-caption">{still ? t('Opens a new post with this image attached. Nothing is public until you press Publish.') : t('Opens a new post with this video attached. Nothing is public until you press Publish.')}{!saved && <> {t('It saves a copy to your account first.')}</>}</p>
      <div className="lf-mx__postbtns">
        {([['progress', Hammer, 'Write a progress post'], ['showcase', Presentation, 'Write a showcase post'], ['general', PenLine, 'Write a general post']] as const).map(([kind, Icon, label]) => (
          <Button key={kind} variant="secondary" size={size} fullWidth={panel} leadingIcon={<Icon size={16} />} loading={busy === kind} disabled={!!busy} onClick={() => void go(kind)} data-testid={`post-start-${kind}`}>{t(label)}</Button>
        ))}
      </div>
      {saver.pct !== null && (
        <div className="lf-stack" style={{ gap: 6 }} role="status" data-testid="post-start-saving">
          <span className="lf-caption">{t('Saving to your account… {pct}%', { pct: saver.pct })}</span>
          <Progress value={saver.pct} label={t('Saving to your account')} />
        </div>
      )}
      {saver.error && !saved && <Alert tone="warning" title={t('Couldn’t save it to your account')}>{saver.error}</Alert>}
      {refusal && <Alert tone="danger" title={t(refusal)} data-testid="post-start-refused" />}
      {offline && <Alert tone="danger" title={t('Couldn’t open the post. Check your connection and try again.')} />}
    </section>
  );
}
