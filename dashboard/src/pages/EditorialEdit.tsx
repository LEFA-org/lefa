import { Alert, Button, Field, Input, Panel, Select, Textarea, UploadWidget } from '@lefa/ui';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errorText, FRONTEND_URL } from '../api';
import { EDITORIAL_STATE } from '../labels';
import { renderMarkdown } from '../markdown';
import type { ArticleRow } from './Editorial';

interface CreationLite { id: string; slug: string; title: string; coverAssetId: string | null; coverThumbUrl: string | null; owner?: { handle: string } }
interface Picked extends CreationLite { note: string }

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function CreationSearch({ onPick, picked }: { onPick: (c: CreationLite) => void; picked: Set<string> }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<CreationLite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Lives inside the article <form>: no nested form, Enter is handled here instead.
  async function search() {
    if (!q.trim()) return;
    setBusy(true); setError(null);
    try { setItems((await api<{ creations: CreationLite[] }>(`/search?q=${encodeURIComponent(q.trim())}`)).creations); }
    catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  return (
    <div className="lefa-stack">
      <div className="ops-filter">
        <Field label="작품 검색" hint="제목·태그·창작자로 찾습니다. 공개된 작품만 소개할 수 있어요.">
          {(id, d) => (
            <Input id={id} aria-describedby={d} value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: 예인선, 메카, alice"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void search(); } }} />
          )}
        </Field>
        <Button variant="secondary" disabled={busy} onClick={() => void search()}>검색</Button>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {items.length > 0 && (
        <ul className="ops-picklist">
          {items.map((c) => (
            <li key={c.id}>
              {c.coverThumbUrl ? <img src={c.coverThumbUrl} alt="" /> : <span className="ops-thumb-empty" />}
              <span className="ops-picklist__title">{c.title}{c.owner && <span className="lefa-muted"> · @{c.owner.handle}</span>}</span>
              <Button size="sm" variant="secondary" disabled={picked.has(c.id)} onClick={() => onPick(c)}>{picked.has(c.id) ? '추가됨' : '추가'}</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function EditorialEditPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState(isNew);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [slug, setSlug] = useState('');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [body, setBody] = useState('');
  const [state, setState] = useState('draft');
  const [heroAssetId, setHeroAssetId] = useState<string | null>(null);
  const [heroPreview, setHeroPreview] = useState<string | null>(null);
  const [uploadedHeroes, setUploadedHeroes] = useState<Array<{ id: string; filename: string }>>([]);
  const [creations, setCreations] = useState<Picked[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [publicSlug, setPublicSlug] = useState<string | null>(null);

  useEffect(() => {
    if (isNew) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await api<{ article: ArticleRow; creations: Array<CreationLite & { note: string }> }>(`/admin/editorial/${id}`);
        if (cancelled) return;
        setSlug(r.article.slug); setTitle(r.article.title); setSummary(r.article.summary); setBody(r.article.body);
        setState(r.article.state); setHeroAssetId(r.article.heroAssetId); setHeroPreview(r.article.heroUrl);
        setPublicSlug(r.article.state === 'published' ? r.article.slug : null);
        setCreations(r.creations.map((c) => ({ ...c, note: c.note ?? '' })));
        setLoaded(true);
      } catch (e) { setLoadError(errorText(e)); }
    })();
    return () => { cancelled = true; };
  }, [id, isNew]);

  const previewHtml = useMemo(() => renderMarkdown(body || '_본문 미리보기_'), [body]);
  const picked = useMemo(() => new Set(creations.map((c) => c.id)), [creations]);
  const heroChoices = [
    ...uploadedHeroes.map((u) => ({ assetId: u.id, label: `업로드: ${u.filename}`, thumb: `/api/v1/media/${u.id}?size=thumb` })),
    ...creations.filter((c) => c.coverAssetId).map((c) => ({ assetId: c.coverAssetId!, label: `작품 표지: ${c.title}`, thumb: c.coverThumbUrl ?? `/api/v1/media/${c.coverAssetId}?size=thumb` })),
  ];

  const move = (i: number, d: -1 | 1) => setCreations((cs) => {
    const next = [...cs];
    const j = i + d;
    if (j < 0 || j >= next.length) return cs;
    [next[i], next[j]] = [next[j]!, next[i]!];
    return next;
  });

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null); setSaved(null);
    if (!SLUG.test(slug)) { setError('슬러그는 영문 소문자·숫자·하이픈만 쓸 수 있어요 (예: autumn-picks).'); return; }
    if (!title.trim()) { setError('제목을 입력해 주세요.'); return; }
    setBusy(true);
    const payload = {
      slug, title: title.trim(), summary, body, heroAssetId,
      creations: creations.map((c) => ({ creationId: c.id, note: c.note })),
    };
    try {
      if (isNew) {
        const created = await api<ArticleRow>('/admin/editorial', { method: 'POST', body: payload });
        if (state !== 'draft') await api(`/admin/editorial/${created.id}`, { method: 'PATCH', body: { state } });
        navigate(`/editorial/${created.id}`, { replace: true });
        return;
      }
      const r = await api<{ article: ArticleRow }>(`/admin/editorial/${id}`, { method: 'PATCH', body: { ...payload, state } });
      setHeroPreview(r.article.heroUrl);
      setPublicSlug(r.article.state === 'published' ? r.article.slug : null);
      setSaved('저장했습니다.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (loadError) return <><p><Link to="/editorial">← 매거진</Link></p><Alert tone="danger">{loadError}</Alert></>;
  if (!loaded) return <p className="lefa-muted">불러오는 중…</p>;

  return (
    <>
      <p><Link to="/editorial">← 매거진</Link></p>
      <div className="ops-head">
        <h1>{isNew ? '새 글' : title || '글 편집'}</h1>
        {publicSlug && <a href={`${FRONTEND_URL}/explore/editorial/${publicSlug}`} target="_blank" rel="noopener noreferrer">공개 페이지 열기</a>}
      </div>
      <form className="ops-cols" onSubmit={save}>
        <div className="lefa-stack">
          <Panel>
            <div className="lefa-stack">
              <Field label="제목">{(fid) => <Input id={fid} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} required />}</Field>
              <Field label="슬러그" hint="공개 주소: /explore/editorial/<슬러그>">
                {(fid, d) => <Input id={fid} aria-describedby={d} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} maxLength={80} required />}
              </Field>
              <Field label="요약" hint="목록 카드에 표시됩니다 (500자).">
                {(fid, d) => <Textarea id={fid} aria-describedby={d} value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={500} />}
              </Field>
              <Field label="본문 (Markdown)" hint="HTML 태그는 글자 그대로 표시되고 실행되지 않습니다.">
                {(fid, d) => <Textarea id={fid} aria-describedby={d} value={body} onChange={(e) => setBody(e.target.value)} maxLength={30000} className="ops-md-input" />}
              </Field>
            </div>
          </Panel>
          <Panel>
            <h2>미리보기</h2>
            {/* Rendered from our sanitising Markdown pipeline: raw HTML escaped, script URLs neutralised. */}
            <div className="ops-md" dangerouslySetInnerHTML={{ __html: previewHtml }} />
          </Panel>
          <Panel>
            <h2>소개할 작품</h2>
            {creations.length === 0 && <p className="lefa-muted">아직 고른 작품이 없습니다.</p>}
            <ol className="ops-picked">
              {creations.map((c, i) => (
                <li key={c.id}>
                  <div className="ops-picked__row">
                    {c.coverThumbUrl ? <img src={c.coverThumbUrl} alt="" /> : <span className="ops-thumb-empty" />}
                    <a href={`${FRONTEND_URL}/creations/${c.slug}`} target="_blank" rel="noopener noreferrer" className="ops-picklist__title">{c.title}</a>
                    <div className="lefa-row" style={{ gap: 4 }}>
                      <Button size="sm" variant="ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`${c.title} 위로`}>↑</Button>
                      <Button size="sm" variant="ghost" onClick={() => move(i, 1)} disabled={i === creations.length - 1} aria-label={`${c.title} 아래로`}>↓</Button>
                      <Button size="sm" variant="ghost" onClick={() => {
                        setCreations((cs) => cs.filter((x) => x.id !== c.id));
                        if (heroAssetId && heroAssetId === c.coverAssetId) setHeroAssetId(null);
                      }}>빼기</Button>
                    </div>
                  </div>
                  <Field label="소개 메모">
                    {(fid) => <Input id={fid} value={c.note} maxLength={500} onChange={(e) => setCreations((cs) => cs.map((x) => (x.id === c.id ? { ...x, note: e.target.value } : x)))} />}
                  </Field>
                </li>
              ))}
            </ol>
            <CreationSearch picked={picked} onPick={(c) => setCreations((cs) => [...cs, { ...c, note: '' }])} />
          </Panel>
        </div>

        <div className="lefa-stack">
          <Panel>
            <h2>게시</h2>
            <div className="lefa-stack">
              <Field label="상태">
                {(fid) => (
                  <Select id={fid} value={state} onChange={(e) => setState(e.target.value)}>
                    {Object.entries(EDITORIAL_STATE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </Select>
                )}
              </Field>
              {error && <Alert tone="danger">{error}</Alert>}
              {saved && <Alert tone="success">{saved}</Alert>}
              <Button type="submit" disabled={busy}>{busy ? '저장 중…' : '저장'}</Button>
            </div>
          </Panel>
          <Panel>
            <h2>표지 이미지</h2>
            <p className="lefa-muted">사용 허가된 이미지만 씁니다: 운영용으로 직접 올린 이미지, 또는 이 글에서 소개하는 작품의 갤러리 이미지(창작자 크레딧과 함께 표시).</p>
            {heroAssetId && (
              <div className="lefa-stack">
                <img className="ops-hero" src={heroChoices.find((h) => h.assetId === heroAssetId)?.thumb ?? heroPreview ?? `/api/v1/media/${heroAssetId}?size=thumb`} alt="선택한 표지" />
                <div><Button size="sm" variant="ghost" onClick={() => setHeroAssetId(null)}>표지 없음으로</Button></div>
              </div>
            )}
            {heroChoices.length > 0 && (
              <ul className="ops-hero-choices" aria-label="표지 후보">
                {heroChoices.map((h) => (
                  <li key={h.assetId}>
                    <button type="button" className="ops-hero-choice" aria-pressed={heroAssetId === h.assetId} onClick={() => setHeroAssetId(h.assetId)} title={h.label}>
                      <img src={h.thumb} alt={h.label} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <UploadWidget purpose="editorial" label="운영용 표지 올리기"
              onUploaded={(a) => { setUploadedHeroes((u) => [...u, { id: a.id, filename: a.filename }]); setHeroAssetId(a.id); }} />
          </Panel>
        </div>
      </form>
    </>
  );
}
