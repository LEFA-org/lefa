import type { ReactNode } from 'react';

// 짧은 안내 문서 (About · Help · Terms · Privacy)
export function DocPage({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <main className="lf-page lf-narrow lf-doc">
      <h1 className="lf-title">{title}</h1>
      {note && <p className="lf-doc__note">{note}</p>}
      {children}
    </main>
  );
}
