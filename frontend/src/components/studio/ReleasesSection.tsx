import { Link } from '@/components/Link';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { Alert, Button, EmptyState, Field, Input, Select, StatusBadge, Textarea } from '@lefa/ui';
import { apiFetch, errorText } from '@/lib/client';
import { fmtDate } from '@/lib/labels';
import type { Release } from '@/lib/types';
import '@/components/build/build.css';

/** Suggests the next minor version after the highest existing one ("1.0" → "1.1"). */
function nextVersion(releases: Release[]): string {
  const parts = releases.map((r) => r.version.split('.').map(Number)).sort((a, b) => (b[0]! - a[0]!) || (b[1]! - a[1]!) || ((b[2] ?? 0) - (a[2] ?? 0)));
  const top = parts[0];
  return top ? `${top[0]}.${(top[1] ?? 0) + 1}` : '1.0';
}

/**
 * Studio release list (S2 §3). Published releases are immutable; changing instructions / BOM
 * means starting a new version, optionally copying files and BOM from an existing one.
 */
export function ReleasesSection({ creationId, releases }: { creationId: string; releases: Release[] }) {
  const navigate = useNavigate();
  const [version, setVersion] = useState(nextVersion(releases));
  const [changelog, setChangelog] = useState('');
  const latest = releases.find((r) => r.status === 'published') ?? releases[0];
  const [from, setFrom] = useState<string>(latest?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const rel = await apiFetch<Release>(`/creations/${creationId}/releases`, {
        body: { version, changelog, ...(from && { fromReleaseId: from }) },
      });
      navigate(`/studio/${creationId}/releases/${rel.id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <section className="bld-section" aria-labelledby="releases-title">
      <h2 id="releases-title">설명서 릴리즈</h2>
      <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>
        릴리즈는 설명서·모델·부품표를 한 묶음으로 고정한 버전이에요. 검토를 요청한 뒤에는 수정할 수 없고, 바꾸려면 새 버전을 만들어요.
      </p>
      {releases.length === 0 ? (
        <EmptyState title="아직 릴리즈가 없어요">첫 버전을 만들어 설명서와 부품표를 올려 보세요.</EmptyState>
      ) : (
        <ul className="list">
          {releases.map((r) => (
            <li key={r.id} className="list-item">
              <div>
                <strong>v{r.version}</strong>{' '}
                <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
                  {r.publishedAt ? `공개 ${fmtDate(r.publishedAt)}` : `생성 ${fmtDate(r.createdAt)}`}
                  {r.changelog && ` · ${r.changelog}`}
                </span>
              </div>
              <div className="lefa-row" style={{ gap: 'var(--lefa-space-2)' }}>
                <StatusBadge status={r.status} />
                <Link className="lefa-btn lefa-btn--secondary lefa-btn--sm" href={`/studio/${creationId}/releases/${r.id}`}>
                  {r.status === 'draft' ? '편집' : '보기'}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form className="form" onSubmit={create} aria-labelledby="new-release-title">
        <h3 id="new-release-title" style={{ margin: 0 }}>새 버전 만들기</h3>
        <div className="lefa-row" style={{ alignItems: 'flex-start' }}>
          <div style={{ flex: '0 1 140px' }}>
            <Field label="버전" hint="예: 1.0, 1.1, 2.0.1">
              {(id, d) => <Input id={id} aria-describedby={d} value={version} onChange={(e) => setVersion(e.target.value)} required pattern="[0-9]+\.[0-9]+(\.[0-9]+)?" />}
            </Field>
          </div>
          {releases.length > 0 && (
            <div style={{ flex: '1 1 220px' }}>
              <Field label="시작점" hint="이전 버전의 설명서·모델·부품표를 복사해 시작해요. 원본은 그대로 남아요.">
                {(id, d) => (
                  <Select id={id} aria-describedby={d} value={from} onChange={(e) => setFrom(e.target.value)}>
                    <option value="">빈 릴리즈로 시작</option>
                    {releases.map((r) => <option key={r.id} value={r.id}>v{r.version}에서 복사</option>)}
                  </Select>
                )}
              </Field>
            </div>
          )}
        </div>
        <Field label="변경 내용" hint="무엇이 바뀌었는지 조립하는 사람이 알 수 있게 적어 주세요.">
          {(id, d) => <Textarea id={id} aria-describedby={d} value={changelog} onChange={(e) => setChangelog(e.target.value)} maxLength={5000} style={{ minHeight: 72 }} />}
        </Field>
        {error && <Alert tone="danger">{error}</Alert>}
        <div><Button type="submit" disabled={busy}>{busy ? '만드는 중…' : '새 버전 만들기'}</Button></div>
      </form>
    </section>
  );
}
