import { Alert, Badge, Button, EmptyState } from '@lefa/ui';
import { Link, useNavigate } from 'react-router-dom';
import { api, fmtDate, FRONTEND_URL } from '../api';
import { EDITORIAL_STATE } from '../labels';
import { useLoad } from '../useLoad';

export interface ArticleRow {
  id: string; slug: string; title: string; summary: string; body: string; state: string;
  heroAssetId: string | null; heroUrl: string | null; publishedAt: string | null; updatedAt: string;
  editor?: { handle: string; displayName: string };
}

const TONE: Record<string, 'success' | 'neutral' | 'warning'> = { published: 'success', draft: 'neutral', archived: 'warning' };

export function EditorialPage() {
  const navigate = useNavigate();
  const { data, error, loading } = useLoad(() => api<{ items: ArticleRow[] }>('/admin/editorial'), []);
  return (
    <>
      <div className="ops-head">
        <h1>매거진</h1>
        <Button onClick={() => navigate('/editorial/new')}>새 글</Button>
      </div>
      <p className="lefa-muted">Explore › Editorial에 노출되는 큐레이션 글입니다. 표지는 운영용으로 올린 이미지이거나 소개하는 작품의 갤러리 이미지만 쓸 수 있어요.</p>
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && !data && <p className="lefa-muted">불러오는 중…</p>}
      {data && data.items.length === 0 && <EmptyState title="아직 글이 없습니다" />}
      {data && data.items.length > 0 && (
        <div className="lefa-table-wrap">
          <table className="lefa-table">
            <thead><tr><th>제목</th><th>상태</th><th>편집자</th><th>게시</th><th>수정</th><th>공개 페이지</th></tr></thead>
            <tbody>
              {data.items.map((a) => (
                <tr key={a.id} className="ops-clickrow" onClick={() => navigate(`/editorial/${a.id}`)}>
                  <td><Link to={`/editorial/${a.id}`} onClick={(e) => e.stopPropagation()}>{a.title}</Link><div className="lefa-muted ops-small"><code>{a.slug}</code></div></td>
                  <td><Badge tone={TONE[a.state] ?? 'neutral'}>{EDITORIAL_STATE[a.state] ?? a.state}</Badge></td>
                  <td>{a.editor ? `@${a.editor.handle}` : '—'}</td>
                  <td>{fmtDate(a.publishedAt)}</td>
                  <td>{fmtDate(a.updatedAt)}</td>
                  <td>
                    {a.state === 'published'
                      ? <a href={`${FRONTEND_URL}/explore/editorial/${a.slug}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>열기</a>
                      : <span className="lefa-muted">비공개</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
