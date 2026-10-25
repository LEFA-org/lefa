import { Alert, Badge, Button, EmptyState, Field, Panel, Select, Textarea, UploadWidget } from '@lefa/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { DiffSummary } from '@/components/build/ReleaseHistory';
import { PdfViewer } from '@/components/build/PdfViewer';
import { StepMode } from '@/components/build/StepMode';
import { ReviewForm } from '@/components/builds/ReviewForm';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { useApi, useRefresh, useSession, useTitle } from '@/lib/api';
import { ISSUE_CATEGORY_LABEL, ISSUE_STATUS_LABEL, SESSION_STATUS_LABEL } from '@/lib/builds';
import { apiFetch, errorText } from '@/lib/client';
import type { BuildSession, BuildSessionDetail, IssueCategory } from '@/lib/types';
import { NotFound } from '@/pages/NotFound';
import '@/components/build/build.css';

type SaveState = { kind: 'idle' | 'saving' | 'saved' | 'error' } | { kind: 'conflict'; page: number; revision: number };

/**
 * Build Mode (PRD S4 §4): one big instruction page, prev/next, auto-saved position that follows the
 * user across devices, page checks, private notes, "막히셨나요?" reporting and completion.
 * The session is pinned to its release; newer versions are announced, never swapped in.
 */
export function BuildMode() {
  const { id = '' } = useParams();
  const { me, ready } = useSession();
  const r = useApi<BuildSessionDetail>(me ? `/build-sessions/${id}` : null);
  useTitle(r?.ok ? `${r.data.release.creation.title} 조립` : '조립');
  if (!ready) return <Loading />;
  if (!me) return <LoginPrompt next={`/workshop/builds/${id}`} />;
  if (!r) return <Loading />;
  if (!r.ok) return r.status === 404 || r.status === 400 ? <NotFound /> : <EmptyState title="조립 기록을 불러오지 못했어요">{r.error.message}</EmptyState>;
  return <Workspace key={r.data.session.id} detail={r.data} />;
}

function Workspace({ detail }: { detail: BuildSessionDetail }) {
  const refresh = useRefresh();
  const navigate = useNavigate();
  const { session, release, pages, access } = detail;
  const total = pages.total;
  const [page, setPage] = useState(Math.min(session.lastPage, Math.max(total, 1)));
  const [done, setDone] = useState(new Set(detail.progress.done));
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  const [panel, setPanel] = useState<'notes' | 'issue' | 'pages' | null>(null);
  const [view, setView] = useState<'pages' | 'steps'>('pages');
  const [stepFallback, setStepFallback] = useState<string | null>(null);
  const [status, setStatus] = useState<BuildSession['status']>(session.status);
  const revision = useRef(session.revision);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const completed = status === 'completed';

  const send = useCallback(async (body: { page?: number; check?: string[]; uncheck?: string[] }) => {
    setSave({ kind: 'saving' });
    try {
      const res = await apiFetch<{ session: BuildSession; progress: { done: string[] }; conflict: { page: number; revision: number } | null }>(
        `/build-sessions/${session.id}/progress`, { method: 'PATCH', body: { revision: revision.current, ...body } });
      setDone(new Set(res.progress.done));
      setStatus(res.session.status);
      if (res.conflict) setSave({ kind: 'conflict', ...res.conflict });
      else { revision.current = res.session.revision; setSave({ kind: 'saved' }); }
    } catch {
      setSave({ kind: 'error' });
    }
  }, [session.id]);

  const go = useCallback((n: number) => {
    const next = Math.max(1, Math.min(total, n));
    setPage(next);
    if (completed) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void send({ page: next }), 500);
  }, [total, completed, send]);

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
      if (e.key === 'ArrowRight') go(page + 1);
      if (e.key === 'ArrowLeft') go(page - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, page]);

  const ref = `p${page}`;
  const isDone = done.has(ref);
  const file = pages.files.find((f) => page >= f.firstPage && page < f.firstPage + f.pageCount);
  const bookmark = detail.notes.find((n) => n.kind === 'bookmark' && n.page === page);
  const latest = detail.updates[0];
  const bag = detail.bags.find((b) => page >= b.firstPage && page <= b.lastPage);

  return (
    <div className="bm">
      <div className="bm__head">
        <div>
          <p style={{ margin: 0 }}><Link href="/workshop/building">← 조립 중</Link> · <Link href={`/creations/${release.creation.slug}`}>{release.creation.title}</Link></p>
          <h1 style={{ margin: 0 }}>v{release.version} 조립 <Badge tone={completed ? 'success' : 'info'}>{SESSION_STATUS_LABEL[status]}</Badge>{session.supersededBy && <> <Badge>새 버전으로 옮김</Badge></>}</h1>
        </div>
        <span className="lefa-muted bm__save" aria-live="polite">
          {save.kind === 'saving' ? '저장 중…' : save.kind === 'saved' ? '저장됨 · 다른 기기에서도 이어서 볼 수 있어요' : save.kind === 'error' ? '저장하지 못했어요. 연결을 확인해 주세요.' : ''}
        </span>
      </div>

      {save.kind === 'conflict' && (
        <Alert tone="warning">
          다른 기기에서 {save.page}쪽까지 봤어요.{' '}
          <button type="button" className="linklike" onClick={() => { revision.current = save.revision; setPage(save.page); setSave({ kind: 'saved' }); }}>{save.page}쪽으로 가기</button>{' · '}
          <button type="button" className="linklike" onClick={() => { revision.current = save.revision; void send({ page }); }}>여기({page}쪽)에서 계속</button>
        </Alert>
      )}
      {session.supersededBy && <Alert tone="info">이 조립은 새 버전으로 옮겼어요. 진행 기록과 메모는 그대로 남아 있어요. <Link href={`/workshop/builds/${session.supersededBy}`}>새 버전 조립 열기</Link></Alert>}
      {latest && !session.supersededBy && !completed && (
        <UpdateNotice sessionId={session.id} version={release.version} update={latest} onMoved={(sid) => navigate(`/workshop/builds/${sid}`)} />
      )}
      {!access.ok && (
        <Alert tone="warning">
          {access.reason} 문제가 있다고 생각되면 <Link href={`/legal/report?type=release&id=${release.id}`}>문의·이의제기</Link>를 남겨 주세요.
        </Alert>
      )}

      {detail.stepGraph && (
        <nav className="chips" aria-label="보기 방식">
          <button type="button" className="chip" aria-current={view === 'pages'} onClick={() => setView('pages')}>설명서 쪽</button>
          <button type="button" className="chip" aria-current={view === 'steps'} onClick={() => { setStepFallback(null); setView('steps'); }}>3D로 조립하기 · {detail.stepGraph.stepCount}단계</button>
        </nav>
      )}
      {stepFallback && view === 'pages' && <Alert tone="info">3D 단계를 열지 못해 설명서로 돌아왔어요: {stepFallback}</Alert>}

      <div className="bm__grid">
        {view === 'steps' && detail.stepGraph ? (
          <section className="bm__viewer" aria-label="3D 단계 조립">
            <StepMode sessionId={session.id} url={detail.stepGraph.url} onFallback={(reason) => { setStepFallback(reason); setView('pages'); }} />
          </section>
        ) : (
        <section className="bm__viewer" aria-label={`설명서 ${page} / ${total}쪽`}>
          {access.ok && file?.fileUrl ? (
            file.format === 'pdf'
              ? <PdfViewer key={file.id} url={file.fileUrl} title={file.filename} page={page - file.firstPage + 1} onPageChange={(p) => go(p + file.firstPage - 1)} />
              : <img className="bm__image" src={file.fileUrl} alt={`설명서 ${page}쪽 (${file.filename})`} />
          ) : (
            <div className="bld-pdf"><p className="bld-pdf__status">{access.ok ? '이 릴리즈에는 볼 수 있는 설명서 파일이 없어요.' : '설명서를 지금은 열 수 없어요.'}</p></div>
          )}
          <div className="bm__bar">
            <Button variant="secondary" onClick={() => go(page - 1)} disabled={page <= 1} aria-label="이전 쪽">이전</Button>
            <span className="bm__count">{page} / {total}</span>
            {!completed && (
              <Button variant={isDone ? 'tonal' : 'secondary'} aria-pressed={isDone}
                onClick={() => { const n = new Set(done); if (isDone) n.delete(ref); else n.add(ref); setDone(n); void send(isDone ? { uncheck: [ref] } : { check: [ref] }); }}>
                {isDone ? '✓ 이 쪽 완료' : '이 쪽 완료'}
              </Button>
            )}
            <Button onClick={() => { if (!isDone && !completed) void send({ check: [ref] }); go(page + 1); }} disabled={page >= total} aria-label="다음 쪽">다음</Button>
          </div>
          <div className="bm__tools">
            <Button size="sm" variant={panel === 'issue' ? 'tonal' : 'ghost'} onClick={() => setPanel(panel === 'issue' ? null : 'issue')}>막히셨나요? 문제 알리기</Button>
            <Button size="sm" variant={panel === 'notes' ? 'tonal' : 'ghost'} onClick={() => setPanel(panel === 'notes' ? null : 'notes')}>메모·북마크</Button>
            <Button size="sm" variant={panel === 'pages' ? 'tonal' : 'ghost'} onClick={() => setPanel(panel === 'pages' ? null : 'pages')}>쪽 목록</Button>
          </div>
        </section>
        )}

        <aside className="bm__side">
          <Panel>
            <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
              <strong>진행률 {total ? Math.round((done.size / total) * 100) : 0}%</strong>
              <progress max={total || 1} value={done.size} aria-label="완료한 쪽 비율" style={{ width: '100%' }} />
              <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>{done.size} / {total}쪽 완료 · 마지막으로 본 쪽은 자동 저장돼요</span>
              {bookmark && <Badge tone="info">이 쪽 북마크</Badge>}
              {bag && <strong className="bm__bag">이 쪽은 {bag.bagNo}번 봉투{bag.label && ` · ${bag.label}`}</strong>}
              {session.planId && <Link href={`/workshop/plans/${session.planId}`}>부품 구매 계획 보기</Link>}
              <Link href={`/creations/${release.creation.slug}?tab=parts`}>필요한 부품 전체</Link>
              {!detail.stepGraph && (
                <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-xs)' }}>
                  이 작품은 PDF·이미지 설명서로 조립해요. 단계별 3D 조립은 검증된 단계 데이터가 있는 작품에서만 제공돼요.
                </p>
              )}
            </div>
          </Panel>
          {panel === 'pages' && <PageGrid total={total} page={page} done={done} bookmarks={new Set(detail.notes.filter((n) => n.kind === 'bookmark').map((n) => n.page))} go={go} />}
          {panel === 'notes' && <Notes detail={detail} page={page} onChange={refresh} />}
          {panel === 'issue' && <IssueForm key={page} sessionId={session.id} page={page} onDone={refresh} onClose={() => setPanel(null)} />}
          {detail.issues.length > 0 && (
            <Panel>
              <h2 style={{ fontSize: 'var(--lefa-text-md)' }}>내가 알린 문제</h2>
              <ul className="list" style={{ gap: 'var(--lefa-space-2)' }}>
                {detail.issues.map((i) => (
                  <li key={i.id} className="list-item" style={{ padding: 'var(--lefa-space-2) var(--lefa-space-3)' }}>
                    <Link href={`/issues/${i.id}`}>{i.page}쪽 · {ISSUE_CATEGORY_LABEL[i.category]}</Link>
                    <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>{ISSUE_STATUS_LABEL[i.status]}{i.answered && ' · 답변 있음'}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel>
            {completed ? (
              detail.review ? (
                <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
                  <strong>완성했어요 🎉</strong>
                  <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>후기를 {detail.review.visibility === 'public' ? '작품 페이지에 공개했어요.' : '나만 보이게 저장했어요.'}</span>
                  <Link href={`/creations/${release.creation.slug}?tab=builds`}>완성 후기 보기</Link>
                </div>
              ) : <ReviewForm sessionId={session.id} creatorHandle={release.creation.ownerHandle} onDone={refresh} />
            ) : (
              <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
                <strong>다 만들었나요?</strong>
                <Button variant="secondary" onClick={async () => {
                  if (!window.confirm('완성으로 표시할까요? 이후에는 진행 기록을 바꿀 수 없어요.')) return;
                  await apiFetch(`/build-sessions/${session.id}/complete`, { body: {} });
                  refresh();
                }}>완성으로 표시</Button>
              </div>
            )}
          </Panel>
        </aside>
      </div>
    </div>
  );
}

function UpdateNotice({ sessionId, version, update, onMoved }: { sessionId: string; version: string; update: BuildSessionDetail['updates'][number]; onMoved: (id: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Alert tone={update.severity === 'important' ? 'warning' : 'info'}>
      <strong>v{update.version}이 나왔어요.</strong> 지금 조립은 v{version} 그대로예요{update.reason && ` — ${update.reason}`}.
      <DiffSummary diff={update.diff} />
      <div className="lefa-row" style={{ marginTop: 'var(--lefa-space-2)' }}>
        <Button size="sm" variant="secondary" onClick={async () => {
          if (!window.confirm(`v${update.version}으로 옮길까요? v${version}의 진행 기록과 메모는 그대로 남고, 새 버전은 새 조립으로 시작해요. 부품이 바뀌었다면 새 구매 계획을 만드는 게 좋아요.`)) return;
          try { onMoved((await apiFetch<{ session: { id: string } }>(`/build-sessions/${sessionId}/upgrade`, { body: { releaseId: update.releaseId } })).session.id); }
          catch (e) { setError(errorText(e)); }
        }}>v{update.version}으로 옮기기</Button>
        <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>옮기지 않으면 지금 버전으로 계속해요.</span>
      </div>
      {error && <p className="bld-tone--danger" style={{ margin: 0 }}>{error}</p>}
    </Alert>
  );
}

function PageGrid({ total, page, done, bookmarks, go }: { total: number; page: number; done: Set<string>; bookmarks: Set<number>; go: (n: number) => void }) {
  return (
    <Panel>
      <h2 style={{ fontSize: 'var(--lefa-text-md)' }}>쪽 목록</h2>
      <ol className="bm__pages">
        {Array.from({ length: total }, (_, i) => i + 1).map((n) => (
          <li key={n}>
            <button type="button" aria-current={n === page ? 'page' : undefined} className={done.has(`p${n}`) ? 'is-done' : undefined} onClick={() => go(n)}
              aria-label={`${n}쪽${done.has(`p${n}`) ? ' 완료' : ''}${bookmarks.has(n) ? ' 북마크' : ''}`}>
              {n}{bookmarks.has(n) && '★'}
            </button>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function Notes({ detail, page, onChange }: { detail: BuildSessionDetail; page: number; onChange: () => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const sid = detail.session.id;
  const bookmark = detail.notes.find((n) => n.kind === 'bookmark' && n.page === page);
  const run = async (fn: () => Promise<unknown>) => { setError(null); try { await fn(); onChange(); } catch (e) { setError(errorText(e)); } };
  return (
    <Panel>
      <div className="lefa-stack" style={{ gap: 'var(--lefa-space-3)' }}>
        <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ fontSize: 'var(--lefa-text-md)', margin: 0 }}>메모·북마크</h2>
          <Button size="sm" variant="secondary" onClick={() => run(() => bookmark
            ? apiFetch(`/build-sessions/${sid}/notes/${bookmark.id}`, { method: 'DELETE' })
            : apiFetch(`/build-sessions/${sid}/notes`, { body: { page, kind: 'bookmark' } }))}>
            {bookmark ? `${page}쪽 북마크 빼기` : `${page}쪽 북마크`}
          </Button>
        </div>
        <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-xs)' }}>메모는 나만 볼 수 있어요.</p>
        {error && <Alert tone="danger">{error}</Alert>}
        <ul className="list" style={{ gap: 'var(--lefa-space-2)' }}>
          {detail.notes.filter((n) => n.kind === 'note').map((n) => (
            <li key={n.id} className="list-item" style={{ padding: 'var(--lefa-space-2) var(--lefa-space-3)' }}>
              <span><strong>{n.page}쪽</strong> <span className="plain-text">{n.content}</span></span>
              <Button size="sm" variant="ghost" onClick={() => run(() => apiFetch(`/build-sessions/${sid}/notes/${n.id}`, { method: 'DELETE' }))}>지우기</Button>
            </li>
          ))}
        </ul>
        <form className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }} onSubmit={(e) => { e.preventDefault(); void run(async () => { await apiFetch(`/build-sessions/${sid}/notes`, { body: { page, content: text } }); setText(''); }); }}>
          <Field label={`${page}쪽 메모`}>{(id) => <Textarea id={id} rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} required />}</Field>
          <div><Button size="sm" type="submit">메모 남기기</Button></div>
        </form>
      </div>
    </Panel>
  );
}

function IssueForm({ sessionId, page, onDone, onClose }: { sessionId: string; page: number; onDone: () => void; onClose: () => void }) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(null);
    try {
      await apiFetch(`/build-sessions/${sessionId}/issues`, {
        body: {
          page, category: f.get('category') as IssueCategory, description: String(f.get('description')), mediaAssetId: photo,
          visibility: f.get('public') === 'on' ? 'public' : 'private', blocking: f.get('blocking') === 'on',
        },
      });
      setSent(true);
      onDone();
    } catch (err) { setError(errorText(err)); }
  }
  if (sent) {
    return (
      <Panel>
        <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
          <Alert tone="success">창작자에게 알렸어요. 답변이 오면 알림으로 알려 드릴게요.</Alert>
          <div><Button size="sm" variant="ghost" onClick={onClose}>닫기</Button></div>
        </div>
      </Panel>
    );
  }
  return (
    <Panel>
      <form className="lefa-stack" style={{ gap: 'var(--lefa-space-3)' }} onSubmit={submit}>
        <h2 style={{ fontSize: 'var(--lefa-text-md)', margin: 0 }}>{page}쪽 문제 알리기</h2>
        <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-xs)' }}>버전·파일·쪽 정보는 자동으로 함께 보내져요. 연락처는 적지 마세요.</p>
        {error && <Alert tone="danger">{error}</Alert>}
        <Field label="어떤 문제인가요?">{(id) => <Select id={id} name="category" defaultValue="instruction_error">{Object.entries(ISSUE_CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
        <Field label="자세히" hint="10자 이상">{(id, d) => <Textarea id={id} aria-describedby={d} name="description" rows={3} minLength={10} maxLength={2000} required />}</Field>
        <div className="lefa-stack" style={{ gap: 'var(--lefa-space-1)' }}>
          <span className="lefa-field__label">사진 (선택)</span>
          {photo ? <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>사진을 붙였어요.</span>
            : <UploadWidget purpose="build_issue" label="사진 올리기" onUploaded={(a) => setPhoto(a.id)} />}
        </div>
        <label className="lefa-checkbox"><input type="checkbox" name="blocking" /><span>이 문제 때문에 더 진행할 수 없어요</span></label>
        <label className="lefa-checkbox"><input type="checkbox" name="public" /><span>해결되면 다른 사람에게 해결 사례로 보여 줘도 돼요 (내 이름은 표시하지 않아요)</span></label>
        <div><Button type="submit" size="sm">보내기</Button></div>
      </form>
    </Panel>
  );
}
