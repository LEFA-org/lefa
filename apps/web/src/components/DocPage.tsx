import { Fragment, type ReactNode } from 'react';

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

/** 번역된 문장 안의 <0>…</0> 자리에 링크를 끼운다 — 문장을 조각내지 않고 어순은 언어마다 */
export function rich(text: string, parts: ((chunk: string) => ReactNode)[]): ReactNode {
  const bits = text.split(/<(\d)>(.*?)<\/\1>/g); // [글, 번호, 안쪽, 글, …]
  return bits.map((s, i) => <Fragment key={i}>{i % 3 === 0 ? s : i % 3 === 2 ? parts[Number(bits[i - 1])]?.(s) : null}</Fragment>);
}
