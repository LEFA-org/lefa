// 장면 이름 (타임라인 · 장면 이름표): 이름을 옮기고, 배속이 1이 아닌 영상 클립은 "Clip · 4×"처럼 배속을 붙인다 (실물 창작자 P2)
import type { T } from '@/lib/i18n';
import type { Scene } from '@api/lib/media-scene';

export function sceneName(t: T, sc: Pick<Scene, 'name' | 'mediaClip'>): string {
  // Technique Tutorial · Photo carousel의 단계 장면 (P3): "Step 3" → 화면 언어의 "Step {n}"
  const step = /^Step (\d+)$/.exec(sc.name);
  if (step) return t('Step {n}', { n: Number(step[1]) });
  const rate = sc.mediaClip?.rate;
  if (sc.name === 'Clip' && typeof rate === 'number' && rate !== 1) return t('Clip · {speed}', { speed: t('{n}×', { n: rate }) });
  return t.ctx(sc.name, 'scene');
}
