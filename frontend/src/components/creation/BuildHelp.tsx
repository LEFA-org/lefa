import { Loading } from '@/components/Loading';
import { useApi } from '@/lib/api';
import { ISSUE_CATEGORY_LABEL } from '@/lib/builds';
import type { Faq, IssueCategory } from '@/lib/types';

/** Creator FAQ + resolved reports the reporters allowed to be public (EXP-08). No reporter identity. */
export function BuildHelp({ creationId }: { creationId: string }) {
  const faqs = useApi<{ items: Faq[] }>(`/creations/${creationId}/faqs`);
  const solved = useApi<{ resolved: Array<{ id: string; category: IssueCategory; page: number; version: string; description: string; creatorResponse: string | null }> }>(`/creations/${creationId}/issues/summary`);
  if (!faqs || !solved) return <Loading />;
  const qa = faqs.ok ? faqs.data.items : [];
  const fixed = solved.ok ? solved.data.resolved : [];
  if (!qa.length && !fixed.length) return null;
  return (
    <section className="bld-section" aria-labelledby="help-title">
      <h3 id="help-title">조립 Q&amp;A</h3>
      {qa.map((f) => (
        <details key={f.id}>
          <summary><strong>{f.question}</strong></summary>
          <p className="plain-text">{f.answer}</p>
        </details>
      ))}
      {fixed.length > 0 && (
        <>
          <h4 style={{ margin: 0 }}>해결된 문제</h4>
          <ul className="list" style={{ gap: 'var(--lefa-space-2)' }}>
            {fixed.map((i) => (
              <li key={i.id} className="list-item" style={{ display: 'block' }}>
                <strong>v{i.version} · {i.page}쪽 · {ISSUE_CATEGORY_LABEL[i.category]}</strong>
                <p className="plain-text lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>{i.description}</p>
                {i.creatorResponse && <p className="plain-text" style={{ fontSize: 'var(--lefa-text-sm)' }}>창작자: {i.creatorResponse}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
