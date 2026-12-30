// 결과 화면 한 벌: 아이콘 · 제목 · 설명 · 할 일 (접수 · 닫힘 · 메일 확인 · 철회 · 만료)
import type { ReactNode } from 'react';

export function WaitlistState({ icon, tone = 'neutral', title, text, note, children }: {
  icon: ReactNode; tone?: 'neutral' | 'success' | 'brand'; title: string; text?: string; note?: string; children?: ReactNode;
}) {
  return (
    <div className="lf-wlstate" role="status">
      <span className="lf-wlstate__icon" data-tone={tone} aria-hidden>{icon}</span>
      <h1>{title}</h1>
      {text && <p>{text}</p>}
      {note && <p className="lf-wlstate__note">{note}</p>}
      {children && <div className="lf-wlstate__actions">{children}</div>}
    </div>
  );
}
