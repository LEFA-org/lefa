// 영상 내보내기 완료 화면의 복사용 캡션 (FT-MI-O3): 줄 네 개 — 새 작품 줄 · 만든 곳 · 3D 주소 · 해시태그. 순수 — 브라우저에서만 만들어 클립보드로 간다 (서버에 저장하지 않는다).
// 주소 줄은 공개한 작품일 때만 (얼린 스냅샷의 work.link, 없으면 그 줄을 뺀다). 계정 · 해시태그 · 이모지는 media-outro-config의 예시값 (TBD)
import { OUTRO_CONFIG } from './media-outro-config';

/** 화면 언어로 바꾸는 함수 (웹의 t) — 영어 문장이 키 */
export type CaptionT = (s: string, vars?: Record<string, string | number>) => string;

/** title = 작품명(작품이 없으면 프로젝트 이름) · link = 공개 작품의 짧은 주소(https:// 없이) 또는 null */
export function captionOf(t: CaptionT, o: { title: string; link: string | null }): string {
  const C = OUTRO_CONFIG.caption;
  return [
    t('My latest build — {title}.', { title: o.title }),
    `${C.videoEmoji} ${t('Rendered with {account}', { account: C.account })}`,
    ...(o.link?.trim() ? [`${C.exploreEmoji} ${t('Explore in 3D — {link}', { link: o.link.trim() })}`] : []),
    C.hashtags.join(' '),
  ].join('\n');
}
