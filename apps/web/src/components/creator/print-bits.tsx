// 인쇄물 화면(/studio/portfolio/labels)의 라벨 · 카드와 전시 포스터가 함께 쓰는 것
import { SegmentedControl } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';

export type Kind = 'project' | 'profile' | 'exhibition' | 'series' | 'poster';
const TAB: Record<Kind, string> = { project: 'Work label', profile: 'Creator card', exhibition: 'Exhibition label', series: 'Series label', poster: 'Exhibition poster' };

/** 종류: 작품 라벨 · 작가 카드 · (전시 · 시리즈 라벨에서 왔으면 그것) · 전시 포스터. 전시 라벨 ↔ 포스터는 고른 전시를 이어 간다 */
export function KindTabs({ kind, id }: { kind: Kind; id?: string }) {
  const t = useT(); const router = useRouter();
  const kinds: Kind[] = ['project', 'profile', ...(kind === 'exhibition' || kind === 'series' ? [kind] : []), 'poster'];
  const keep = (next: Kind) => id && ((kind === 'exhibition' && next === 'poster') || (kind === 'poster' && next === 'exhibition'));
  return <SegmentedControl aria-label={t.ctx('Type', 'label')} value={kind} onValueChange={(k) => router.push(`/studio/portfolio/labels?kind=${k}${keep(k as Kind) ? `&id=${id}` : ''}`)}
    options={kinds.map((k) => ({ value: k, label: t(TAB[k]) }))} />;
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
