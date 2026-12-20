import { AlarmClock, Calculator, CircleAlert, CircleX, Info, Package, PackageSearch, ScanSearch, TrendingUp, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { STATUS, statusText, type StatusFacts, type StatusIcon, type StatusKind, type StatusTone } from '@/components/parts/studio-parts-status';
import '@/styles/parts-status.css';

// 공통 상태 한 장 (D38 Common): 아이콘 + 라벨 + 톤 이름(안내·주의·오류) + 본문 + 다음 동작 하나 + 보조 설명.
// 색만으로 구분하지 않는다: 톤은 글자로도 적힌다. Studio 부품 탭 · 구매 계획 · 내보내기가 같은 컴포넌트를 쓴다.

const ICONS: Record<StatusIcon, typeof Info> = { calculator: Calculator, alert: CircleAlert, scan: ScanSearch, box: Package, 'box-search': PackageSearch, alarm: AlarmClock, trend: TrendingUp };
const TONE_ICON: Record<StatusTone, typeof Info> = { info: Info, warning: TriangleAlert, danger: CircleX };

export function StatusNote({ kind, facts, onAction, actionBusy, actionHref, compact, hideNote, id, children }: {
  kind: StatusKind; facts?: StatusFacts;
  /** 다음 동작. 비우면 버튼을 그리지 않는다(동작이 없는 자리) */ onAction?: () => void; actionBusy?: boolean; actionHref?: string;
  /** 줄 위의 좁은 자리: 보조 설명을 접고 본문 + 동작만 */ compact?: boolean; hideNote?: boolean; id?: string; children?: ReactNode;
}) {
  const t = useT(); const spec = STATUS[kind]; const x = statusText(t, kind, facts);
  const Icon = ICONS[spec.icon]; const Tone = TONE_ICON[spec.tone];
  return (
    <section className="lf-st" data-kind={kind} data-tone={spec.tone} data-compact={compact || undefined} aria-label={x.label} id={id} data-testid={`status-${kind}`}>
      <header className="lf-st__head">
        <span className="lf-st__icon" aria-hidden><Icon size={16} /></span>
        <b className="lf-st__label">{x.label}</b>
        <span className="lf-st__tone"><Tone size={14} aria-hidden />{x.tone}</span>
      </header>
      <p className="lf-st__msg" role={spec.tone === 'danger' ? 'alert' : undefined}>{x.message}</p>
      {children}
      {onAction && <Button size="md" variant="secondary" className="lf-st__action" loading={actionBusy} disabled={actionBusy} onClick={onAction}>{x.action}</Button>}
      {!onAction && actionHref && <a className="ult-button lf-st__action" data-variant="secondary" data-size="md" href={actionHref}><span className="ult-button__label">{x.action}</span></a>}
      {!compact && !hideNote && <p className="lf-st__note">{x.note}</p>}
    </section>
  );
}
