// 글자 바인딩의 화면 문구 — 편집기 미리보기와 내보내기가 같은 문구(t() 키)를 쓴다
import type { BindingValue, TextFormatter } from '@api/lib/media-scene';
import type { T } from '@/lib/i18n';

export const textFormatter = (t: T): TextFormatter => (v: BindingValue) => {
  switch (v.binding) {
    case 'custom': case 'title': return v.text;
    case 'creator': return t('by {name}', { name: v.text });
    case 'part-count': return t.plural(v.count, 'part');
    case 'dimensions': return `${t.num(v.length)} × ${t.num(v.width)} × ${t.num(v.height)} ${v.unit === 'studs' ? t('studs') : v.unit}`;
    case 'build-progress': return t('{pct}% built', { pct: Math.floor(v.fraction * 100) });
    // 엔딩 카드의 행동 유도 (계획 3.5): 영상은 링크를 걸 수 없어 주소를 글자로 — 다음 줄에
    case 'work-link': return `${t('View on Lefa')}\n${v.address}`;
    // 사진 장면 위 알약 (실물 창작자 P1)
    case 'day': return t('Day {n}', { n: v.n });
    case 'before': return t('Before');
    case 'after': return t('After');
    // 단계 번호 (실물 창작자 P3): 장면 순서에서 나온 번호
    case 'step-number': return v.style === 'plain' ? t.num(v.n) : v.style === 'of' ? t('{n} / {total}', { n: v.n, total: v.total }) : v.style === 'step-of' ? t('Step {n} / {total}', { n: v.n, total: v.total }) : t('Step {n}', { n: v.n });
  }
};
