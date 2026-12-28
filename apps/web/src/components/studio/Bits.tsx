import { MoreHorizontal } from 'lucide-react';
import { useRef, type MouseEvent, type ReactNode } from 'react';
import { DropdownMenu, IconButton, NativeSelect, Progress, Stepper, Tab, TabList, TabPanel, Tabs } from 'ultima-ds';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { useT, type T } from '@/lib/i18n';
import type { Progress as ConvProgress } from '@api/lib/queries/studio';

// ── 변환 단계 (워커가 revisions.progress에 남긴다)
const ORDER = ['submit', 'parse', 'convert', 'map', 'preview', 'publish'] as const;
const LONG = ['Upload file', 'Read and check file', 'Build 3D view', 'Match parts', 'Preview', 'Publish'];
// 대시보드 카드는 다섯 단계: 올리기 · 읽기 · 변환 · 부품 맞추기 · 공개
const SHORT: [string, (typeof ORDER)[number][]][] = [['Upload', ['submit']], ['Read file', ['parse']], ['Build 3D', ['convert']], ['Match parts', ['map', 'preview']], ['Publish', ['publish']]];

export type Conv = { status: 'uploaded' | 'converting' | 'ready' | 'failed'; progress: ConvProgress | null; createdAt: string; failure?: { step: string; message: string } | null };

/** 전체 진행률 0–100 */
export function overall(c: Conv, short = false): number {
  if (c.status === 'ready') return 100;
  const stage = c.progress?.stage ?? 'parse'; const pct = c.progress?.pct ?? 0;
  if (short) { const i = SHORT.findIndex(([, s]) => s.includes(stage)); return Math.round(((Math.max(0, i) + pct / 100) / SHORT.length) * 100); }
  return Math.round(((ORDER.indexOf(stage) + pct / 100) / ORDER.length) * 100);
}

/** 남은 시간 어림: 지금까지 걸린 시간 × 남은 비율 */
export function eta(c: Conv, t: T): string | null {
  const done = overall(c);
  if (c.status === 'ready' || c.status === 'failed' || done < 5) return null;
  const left = ((Date.now() - new Date(c.createdAt).getTime()) * (100 - done)) / done / 1000;
  return left < 60 ? t('Less than a minute left') : t('About {time} left', { time: t.plural(Math.round(left / 60), 'minute') });
}

export function ConversionSteps({ c, short = false, detail }: { c: Conv; short?: boolean; detail?: Partial<Record<string, ReactNode>> }) {
  const t = useT();
  const stage = c.status === 'ready' ? 'publish' : c.progress?.stage ?? 'parse';
  const failed = c.status === 'failed';
  const labels = short ? SHORT.map(([l]) => l) : LONG;
  const at = short ? Math.max(0, SHORT.findIndex(([, s]) => s.includes(stage))) : ORDER.indexOf(stage);
  const current = c.status === 'ready' ? labels.length : at;
  const steps = labels.map((label, i) => ({
    label: t(label),
    description: i < current ? t('Done') : i === current ? (failed ? <span className="lf-danger-text">{t('Failed')}{detail?.[label] ? <> · {detail[label]}</> : null}</span> : `${c.progress?.pct ?? 0}%`) : i === current + 1 && !failed ? t('Next') : undefined,
  }));
  return (
    <div className="lf-stack lf-conv" data-failed={failed || undefined} data-short={short || undefined} style={{ gap: 12 }}>
      <Stepper steps={steps} current={current} aria-label={t('Conversion progress')} />
      {!failed && c.status !== 'ready' && <Progress value={overall(c, short)} label={t('Conversion progress')} />}
    </div>
  );
}

// ── 주소 검색어로 움직이는 탭 · 고르기
function useQuery() {
  const sp = useSearchParams(); const path = usePathname(); const router = useRouter();
  return (patch: Record<string, string | null>) => {
    const q = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) { if (v) q.set(k, v); else q.delete(k); }
    q.delete('c');
    router.replace(`${path}${q.size ? `?${q}` : ''}`, { scroll: false });
  };
}

/** 주소의 ?name=으로 거르는 탭. 거른 내용(children)은 탭 패널 안에 — 고른 탭의 aria-controls가 가리키는 곳이다. 패널 안에 검색칸 · 표가 있어 패널 자체는 Tab 정지점이 아니다 */
export function QueryTabs({ name, value, tabs, label, children }: { name: string; value: string; tabs: [string, string, number?][]; label: string; children: ReactNode }) {
  const set = useQuery();
  return (
    <Tabs value={value} defaultValue={tabs[0]![0]} onValueChange={(v) => set({ [name]: v === tabs[0]![0] ? null : v })} className="lf-stack lf-querytabs">
      <TabList aria-label={label}>{tabs.map(([v, l, n]) => <Tab key={v} value={v} count={n}>{l}</Tab>)}</TabList>
      <TabPanel value={value} tabIndex={-1} className="lf-stack lf-querytabs__panel">{children}</TabPanel>
    </Tabs>
  );
}

export function QuerySelect({ name, value, options, label }: { name: string; value: string; options: [string, string][]; label: string }) {
  const set = useQuery();
  return (
    <NativeSelect aria-label={label} value={value} onChange={(e) => set({ [name]: e.target.value || null })} className="lf-studio-filter">
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </NativeSelect>
  );
}

/** 검색창: 입력을 멈추면 주소의 q를 바꾼다 */
export function QuerySearch({ value, placeholder }: { value: string; placeholder: string }) {
  const set = useQuery(); const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <input type="search" className="lf-studio-search" defaultValue={value} placeholder={placeholder} aria-label={placeholder}
      onChange={(e) => { clearTimeout(t.current); const v = e.target.value; t.current = setTimeout(() => set({ q: v.trim() || null }), 250); }} />
  );
}

/** 줄을 누르면 편집으로. 줄 안의 링크 · 선택 칸 · ⋯ 메뉴(포털 포함)는 제 일을 한다 */
export const rowClick = (go: () => void) => (e: MouseEvent<HTMLElement>) => {
  const el = e.target as HTMLElement;
  if (e.defaultPrevented || !e.currentTarget.contains(el) || el.closest('a, button, input, label, .lf-sp__check, .lf-sp__actions')) return;
  go();
};

/** 줄 끝 ⋯ 메뉴 */
export function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  return <DropdownMenu aria-label={label} width={200} trigger={<IconButton size="sm" variant="ghost" icon={<MoreHorizontal size={16} />} aria-label={label} />}>{children}</DropdownMenu>;
}

export const bytes = (n: number | null | undefined) => (n == null ? '' : n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const shortDate = (t: T, iso: string) => t.date(iso, { month: 'short', day: 'numeric', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
/** 'just now' · '5m ago' · 날짜 — 'Edited {ago}' 같은 자리에 */
export function agoText(t: T, iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return t('just now');
  return s < 86400 * 7 ? t('{ago} ago', { ago: t.ago(iso) }) : t.ago(iso);
}
