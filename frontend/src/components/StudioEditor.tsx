import { Link } from '@/components/Link';
import { useRefresh } from '@/lib/api';
import { useState } from 'react';
import { Alert, Badge, Button, ButtonLink, EmptyState, Field, Input, Modal, Panel, Select, StatusBadge, Textarea } from '@lefa/ui';
import { apiFetch, errorText } from '@/lib/client';
import { CATEGORIES, CATEGORY_LABEL, RIGHTS_TYPE_LABEL, SCOPE_LABEL, SCOPES } from '@/lib/labels';
import type { BuildLogEntry, CreationDetail } from '@/lib/types';
import { LifecycleBadge } from './LifecycleBadge';
import { emptyRights, RightsFields, rightsBody } from './RightsFields';
import { BuildLogManager } from './studio/BuildLogManager';
import { GalleryManager } from './studio/GalleryManager';
import { FaqManager } from './studio/FaqManager';
import { ReleasesSection } from './studio/ReleasesSection';
import { TagInput } from './TagInput';

export interface RightsRecord {
  id: string;
  rightsType: string;
  scope: Record<string, boolean>;
  ipHolder: string;
  territory: string;
  validUntil: string | null;
  evidenceAssetId: string | null;
  declaration: string;
  reviewState: string;
  reviewNote: string | null;
  updatedAt: string;
}

/** Owner-side editor. Every action goes to the API; the server/DB decides what is allowed and errors show inline. */
export function StudioEditor({ detail, rights, buildLog }: { detail: CreationDetail; rights: RightsRecord[]; buildLog: BuildLogEntry[] }) {
  const refresh = useRefresh();
  const c = detail.creation;
  const editable = detail.viewer.canEdit;
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tags, setTags] = useState<string[]>(c.tags ?? []);
  const [rightsOpen, setRightsOpen] = useState(false);
  const [newRights, setNewRights] = useState(emptyRights());

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ tone: 'success', text: ok });
      refresh();
      return true;
    } catch (e) {
      setMsg({ tone: 'danger', text: errorText(e) });
      return false;
    } finally {
      setBusy(false);
    }
  }
  const patch = (body: object, ok: string) => run(() => apiFetch(`/creations/${c.id}`, { method: 'PATCH', body }), ok);
  const lifecycle = (action: 'publish' | 'archive' | 'unarchive', ok: string, body: object = {}) =>
    run(() => apiFetch(`/creations/${c.id}/${action}`, { body }), ok);

  async function saveInfo(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await patch({
      title: f.get('title'), tagline: f.get('tagline'), summary: f.get('summary'), category: f.get('category'),
      buildStatus: f.get('buildStatus'), visibility: f.get('visibility'), tags,
    }, '기본 정보를 저장했어요.');
  }

  const status = c.lifecycleStatus;
  const publishVisibility = c.visibility === 'private' ? 'public' : c.visibility;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="lefa-muted" style={{ margin: 0 }}><Link href="/studio">← Studio</Link></p>
          <h1>{c.title}</h1>
          <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
            <LifecycleBadge status={status} />
            <StatusBadge status={c.visibility} />
            {c.featuredAt && <Badge tone="info">추천</Badge>}
          </div>
        </div>
        <div className="lefa-row">
          <ButtonLink as={Link} href={`/creations/${c.slug}`} variant="secondary">작품 페이지 보기</ButtonLink>
          {status === 'draft' && (
            <Button disabled={busy || !editable} onClick={() => lifecycle('publish', '작품을 발행했어요.', { visibility: publishVisibility })}>
              발행하기{c.visibility === 'private' ? ' (전체 공개)' : ''}
            </Button>
          )}
          {status === 'active' && (
            <>
              <Button variant="secondary" disabled={busy} onClick={() => patch({ lifecycleStatus: 'draft' }, '초안으로 되돌렸어요.')}>발행 취소</Button>
              <Button variant="ghost" disabled={busy} onClick={() => lifecycle('archive', '작품을 보관했어요. 검색과 목록에서 빠져요.')}>보관</Button>
            </>
          )}
          {status === 'archived' && (
            <Button disabled={busy} onClick={() => lifecycle('unarchive', '보관을 풀고 다시 공개했어요.')}>보관 해제</Button>
          )}
        </div>
      </div>

      {msg && <div style={{ marginBottom: 'var(--lefa-space-4)' }}><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      {!editable && (
        <div style={{ marginBottom: 'var(--lefa-space-4)' }}>
          <Alert tone="warning">이 작품은 운영 조치 중이라 편집할 수 없어요. Studio의 ‘내 작품 관련 신고’에서 소명할 수 있습니다.</Alert>
        </div>
      )}
      {status === 'draft' && detail.media.length === 0 && (
        <div style={{ marginBottom: 'var(--lefa-space-4)' }}>
          <Alert tone="info">발행하려면 갤러리에 사진이 한 장 이상 필요해요. 첫 번째 사진이 대표 이미지가 됩니다.</Alert>
        </div>
      )}

      <div className="two-col">
        <div className="lefa-stack">
          <Panel>
            <h2>기본 정보</h2>
            <form className="form" onSubmit={saveInfo}>
              <Field label="작품 이름">{(id) => <Input id={id} name="title" defaultValue={c.title} required maxLength={120} />}</Field>
              <Field label="한 줄 소개" hint="카드와 검색 결과에 보여요. 최대 140자">
                {(id, d) => <Input id={id} aria-describedby={d} name="tagline" defaultValue={c.tagline} maxLength={140} />}
              </Field>
              <Field label="소개">{(id) => <Textarea id={id} name="summary" defaultValue={c.summary} maxLength={2000} />}</Field>
              <div className="lefa-row" style={{ alignItems: 'flex-start' }}>
                <div style={{ flex: '1 1 160px' }}>
                  <Field label="카테고리">
                    {(id) => <Select id={id} name="category" defaultValue={c.category}>{CATEGORIES.map((k) => <option key={k} value={k}>{CATEGORY_LABEL[k]}</option>)}</Select>}
                  </Field>
                </div>
                <div style={{ flex: '1 1 160px' }}>
                  <Field label="제작 상태">
                    {(id) => (
                      <Select id={id} name="buildStatus" defaultValue={c.buildStatus}>
                        <option value="completed">완성</option>
                        <option value="wip">제작 중</option>
                      </Select>
                    )}
                  </Field>
                </div>
              </div>
              <TagInput value={tags} onChange={setTags} />
              <Field label="공개 범위" hint="‘링크 공개’는 목록·검색에 나오지 않고 주소를 아는 사람만 볼 수 있어요.">
                {(id, d) => (
                  <Select id={id} aria-describedby={d} name="visibility" defaultValue={c.visibility}>
                    <option value="private">비공개</option>
                    <option value="unlisted">링크 공개</option>
                    <option value="public">전체 공개</option>
                  </Select>
                )}
              </Field>
              <div><Button type="submit" disabled={busy || !editable}>저장</Button></div>
            </form>
          </Panel>

          <Panel>
            <h2>갤러리</h2>
            <GalleryManager creationId={c.id} title={c.title} initial={detail.media} disabled={!editable} />
          </Panel>

          <Panel>
            <h2 id="build-log">제작일지</h2>
            <BuildLogManager creationId={c.id} initial={buildLog} disabled={!editable} />
          </Panel>
        </div>

        <div className="lefa-stack">
          <Panel>
            <ReleasesSection creationId={c.id} releases={detail.releases} />
          </Panel>

          <Panel>
            <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0 }}>조립 지원</h2>
              <ButtonLink as={Link} href={`/studio/${c.id}/issues`} variant="secondary" size="sm">조립 문제함</ButtonLink>
            </div>
            <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
              조립하던 사람이 알린 문제에 답하고, 자주 묻는 질문을 설명서 옆에 보여 줄 수 있어요.
            </p>
            <h3 id="faq">조립 Q&amp;A</h3>
            <FaqManager creationId={c.id} disabled={!editable} />
          </Panel>

          <Panel>
            <div className="page-head" style={{ marginBottom: 'var(--lefa-space-3)' }}>
              <h2 style={{ margin: 0 }}>권리 정보</h2>
              <Button size="sm" variant="secondary" disabled={!editable} onClick={() => { setNewRights(emptyRights()); setRightsOpen(true); }}>권리 정보 추가</Button>
            </div>
            {rights.length === 0 ? (
              <EmptyState title="등록된 권리 정보가 없어요">공개·설명서 배포·판매 범위를 판단하려면 권리 정보가 필요해요.</EmptyState>
            ) : (
              <ul className="list">
                {rights.map((r) => (
                  <li key={r.id} className="list-item">
                    <div>
                      <div className="lefa-row" style={{ gap: 'var(--lefa-space-2)' }}>
                        <strong>{RIGHTS_TYPE_LABEL[r.rightsType] ?? r.rightsType}</strong>
                        <StatusBadge status={r.reviewState} />
                      </div>
                      <div className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
                        {SCOPES.filter((s) => r.scope?.[s]).map((s) => SCOPE_LABEL[s]).join(', ') || '이용 범위 없음'}
                        {r.ipHolder && ` · 권리자: ${r.ipHolder}`}
                        {r.evidenceAssetId && ' · 증빙 첨부'}
                      </div>
                      {r.reviewNote && <div style={{ fontSize: 'var(--lefa-text-sm)' }}>검토 의견: {r.reviewNote}</div>}
                    </div>
                    <div className="lefa-row">
                      {['draft', 'needs_info'].includes(r.reviewState) && (
                        <Button size="sm" disabled={busy}
                          onClick={() => run(() => apiFetch(`/rights/record/${r.id}`, { method: 'PATCH', body: { reviewState: 'submitted' } }), '권리 정보를 검토에 제출했어요.')}>검토 제출</Button>
                      )}
                      {r.reviewState === 'submitted' && (
                        <Button size="sm" variant="secondary" disabled={busy}
                          onClick={() => run(() => apiFetch(`/rights/record/${r.id}`, { method: 'PATCH', body: { reviewState: 'draft' } }), '제출을 철회했어요.')}>제출 철회</Button>
                      )}
                      {r.reviewState === 'rejected' && (
                        <Button size="sm" variant="secondary" disabled={busy}
                          onClick={() => run(() => apiFetch(`/rights/record/${r.id}`, { method: 'PATCH', body: { reviewState: 'draft' } }), '초안으로 되돌렸어요. 내용을 보완해 다시 제출해 주세요.')}>보완하기</Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel>
            <h2>판매 설정</h2>
            <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
              유료 판매는 ‘유료 판매’ 범위가 포함된 권리 정보가 운영 검토에서 승인된 공개 작품만 전환할 수 있어요. (결제 기능은 이후 단계에서 제공됩니다.)
            </p>
            <div className="lefa-row">
              <span>현재: <strong>{c.saleMode === 'paid' ? '유료 판매' : '판매 안 함'}</strong></span>
              {c.saleMode === 'paid'
                ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => patch({ saleMode: 'none' }, '판매를 중지했어요.')}>판매 중지</Button>
                : <Button size="sm" variant="secondary" disabled={busy || !editable} onClick={() => patch({ saleMode: 'paid' }, '유료 판매로 전환했어요.')}>유료 판매로 전환</Button>}
            </div>
          </Panel>
        </div>
      </div>

      <Modal open={rightsOpen} onClose={() => setRightsOpen(false)} title="권리 정보 추가">
        <form className="form" onSubmit={async (e) => {
          e.preventDefault();
          const ok = await run(() => apiFetch(`/rights/${c.id}`, { body: rightsBody(newRights) }), '권리 정보를 초안으로 저장했어요.');
          if (ok) setRightsOpen(false);
        }}>
          <RightsFields value={newRights} onChange={setNewRights} />
          <div className="lefa-row">
            <Button variant="secondary" onClick={() => setRightsOpen(false)}>취소</Button>
            <Button type="submit" disabled={busy}>초안 저장</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
