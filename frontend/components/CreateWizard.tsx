'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, Badge, Button, Card, Field, Input, Panel, Placeholder, Select, Textarea, UploadWidget } from '@lefa/ui';
import { apiFetch, errorText } from '@/lib/client';
import { BUILD_STATUS_LABEL, CATEGORIES, CATEGORY_LABEL, RIGHTS_TYPE_LABEL, SCOPE_LABEL, SCOPES } from '@/lib/labels';
import type { MediaItem } from '@/lib/types';
import { emptyRights, RightsFields, rightsBody } from './RightsFields';
import { TagInput } from './TagInput';

const STEPS = ['이미지 · 제목', '상세 정보 · 태그', '권리 · 공개 범위', '미리보기'];
const VISIBILITY_LABEL: Record<string, string> = { public: '전체 공개', unlisted: '링크 공개', private: '비공개' };

/**
 * Upload flow (PRD S1 §4): ① images/title → ② details/tags → ③ IP & visibility → ④ preview → save or publish.
 * The draft is created as soon as it has a title so images can attach to it; everything after that is
 * an update, so a failure part-way leaves a recoverable private draft in Studio.
 */
export function CreateWizard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [creation, setCreation] = useState<{ id: string; slug: string } | null>(null);
  const [title, setTitle] = useState('');
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [details, setDetails] = useState({ tagline: '', summary: '', category: 'other', buildStatus: 'completed' as 'wip' | 'completed', tags: [] as string[] });
  const [rights, setRights] = useState(emptyRights());
  const [visibility, setVisibility] = useState<'public' | 'unlisted' | 'private'>('public');
  const [confirmed, setConfirmed] = useState(false);
  const [submitRights, setSubmitRights] = useState(true);
  const [rightsId, setRightsId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function ensureCreation() {
    if (creation) {
      if (title.trim()) await apiFetch(`/creations/${creation.id}`, { method: 'PATCH', body: { title: title.trim() } });
      return creation;
    }
    const c = await apiFetch<{ id: string; slug: string }>('/creations', { body: { title: title.trim() } });
    setCreation(c);
    return c;
  }

  async function guarded(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  const addImage = (assetId: string) => guarded(async () => {
    const c = await ensureCreation();
    const m = await apiFetch<MediaItem>(`/creations/${c.id}/media`, { body: { assetId, altText: `${title.trim()} 사진` } });
    setMedia((prev) => [...prev, m]);
  });

  const move = (i: number, d: -1 | 1) => guarded(async () => {
    const next = [...media];
    [next[i], next[i + d]] = [next[i + d]!, next[i]!];
    const r = await apiFetch<{ items: MediaItem[] }>(`/creations/${creation!.id}/media/order`, { method: 'PUT', body: { mediaIds: next.map((m) => m.id) } });
    setMedia(r.items);
  });

  const remove = (m: MediaItem) => guarded(async () => {
    await apiFetch(`/creations/${creation!.id}/media/${m.id}`, { method: 'DELETE' });
    setMedia((prev) => prev.filter((x) => x.id !== m.id));
  });

  const saveCaption = (m: MediaItem, caption: string) => guarded(async () => {
    const u = await apiFetch<MediaItem>(`/creations/${creation!.id}/media/${m.id}`, { method: 'PATCH', body: { caption } });
    setMedia((prev) => prev.map((x) => (x.id === m.id ? u : x)));
  });

  async function finish(publish: boolean) {
    await guarded(async () => {
      const c = await ensureCreation();
      await apiFetch(`/creations/${c.id}`, { method: 'PATCH', body: { ...details, visibility } });
      try {
        let id = rightsId;
        if (!id) { id = (await apiFetch<{ id: string }>(`/rights/${c.id}`, { body: rightsBody(rights) })).id; setRightsId(id); }
        if (submitRights) await apiFetch(`/rights/record/${id}`, { method: 'PATCH', body: { reviewState: 'submitted' } }).catch(() => {});
      } catch (e) {
        throw new Error(`작품은 초안으로 저장됐지만 권리 정보 저장에 실패했어요: ${errorText(e)} — Studio에서 다시 입력할 수 있어요.`);
      }
      if (publish) {
        try {
          await apiFetch(`/creations/${c.id}/publish`, { body: { visibility } });
        } catch (e) {
          throw new Error(`초안은 저장됐지만 발행하지 못했어요: ${errorText(e)}`);
        }
        router.push(`/creations/${c.slug}`);
      } else {
        router.push(`/studio/${c.id}`);
      }
    });
  }

  const canPublish = media.length > 0 && visibility !== 'private';

  return (
    <>
      <ol className="steps" aria-label="작품 올리기 단계">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined}><span className="steps__num">{i + 1}</span>{s}</li>
        ))}
      </ol>
      {error && (
        <div style={{ marginBottom: 'var(--lefa-space-4)' }}>
          <Alert tone="danger">{error}{creation && <> · <a href={`/studio/${creation.id}`}>Studio에서 이어서 편집</a></>}</Alert>
        </div>
      )}

      {step === 0 && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); void guarded(async () => { await ensureCreation(); setStep(1); }); }}>
          <Field label="작품 이름">
            {(id) => <Input id={id} required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />}
          </Field>
          <div className="lefa-field">
            <span className="lefa-field__label">사진</span>
            <span className="lefa-field__hint">첫 번째 사진이 대표 이미지가 돼요. 초안은 사진 없이도 저장할 수 있지만, 발행하려면 한 장 이상 필요해요. 위치정보(EXIF)는 자동으로 지워져요.</span>
            {title.trim()
              ? <UploadWidget purpose="gallery" label="사진 추가" onUploaded={(a) => void addImage(a.id)} />
              : <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>작품 이름을 먼저 입력해 주세요.</p>}
          </div>
          {media.length > 0 && (
            <ol className="media-list" aria-label="사진 순서">
              {media.map((m, i) => (
                <li key={m.id} className="media-list__item">
                  <img src={m.thumbUrl} alt={m.altText || `사진 ${i + 1}`} width={96} height={72} />
                  <div className="media-list__meta">
                    <span>{i === 0 ? <Badge tone="info">대표</Badge> : `${i + 1}번째`}</span>
                    <Input aria-label={`사진 ${i + 1} 설명`} placeholder="사진 설명 (선택)" defaultValue={m.caption} maxLength={300}
                      onBlur={(e) => { if (e.target.value !== m.caption) void saveCaption(m, e.target.value); }} />
                  </div>
                  <div className="media-list__actions">
                    <Button size="sm" variant="ghost" disabled={busy || i === 0} onClick={() => void move(i, -1)} aria-label={`사진 ${i + 1} 앞으로`}>↑</Button>
                    <Button size="sm" variant="ghost" disabled={busy || i === media.length - 1} onClick={() => void move(i, 1)} aria-label={`사진 ${i + 1} 뒤로`}>↓</Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(m)} aria-label={`사진 ${i + 1} 삭제`}>삭제</Button>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <div><Button type="submit" disabled={busy || !title.trim()}>다음: 상세 정보</Button></div>
        </form>
      )}

      {step === 1 && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); setStep(2); }}>
          <Field label="한 줄 소개" hint="카드와 검색 결과에 보여요. 최대 140자">
            {(id, d) => <Input id={id} aria-describedby={d} maxLength={140} value={details.tagline} onChange={(e) => setDetails({ ...details, tagline: e.target.value })} />}
          </Field>
          <Field label="소개" hint="최대 2000자">
            {(id, d) => <Textarea id={id} aria-describedby={d} maxLength={2000} value={details.summary} onChange={(e) => setDetails({ ...details, summary: e.target.value })} />}
          </Field>
          <div className="lefa-row" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: '1 1 180px' }}>
              <Field label="카테고리">
                {(id) => (
                  <Select id={id} value={details.category} onChange={(e) => setDetails({ ...details, category: e.target.value })}>
                    {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
                  </Select>
                )}
              </Field>
            </div>
            <div style={{ flex: '1 1 180px' }}>
              <Field label="제작 상태">
                {(id) => (
                  <Select id={id} value={details.buildStatus} onChange={(e) => setDetails({ ...details, buildStatus: e.target.value as 'wip' | 'completed' })}>
                    <option value="completed">완성</option>
                    <option value="wip">제작 중</option>
                  </Select>
                )}
              </Field>
            </div>
          </div>
          <TagInput value={details.tags} onChange={(tags) => setDetails({ ...details, tags })} />
          <div className="lefa-row">
            <Button variant="secondary" onClick={() => setStep(0)}>이전</Button>
            <Button type="submit">다음: 권리 · 공개 범위</Button>
          </div>
        </form>
      )}

      {step === 2 && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); setStep(3); }}>
          <Alert tone="info">
            무료 공개도 원저작물·상표 권리와 무관하지 않아요. 사진 게시·모델 공개·설명서 배포·유료 판매·실물 키트는 서로 다른 허락이 필요합니다.
            ‘오리지널’ 선언만으로 LEFA가 권리를 보증하지는 않아요.
          </Alert>
          <RightsFields value={rights} onChange={setRights} />
          <Field label="공개 범위" hint="‘링크 공개’는 목록·검색에 나오지 않고 주소를 아는 사람만 볼 수 있어요.">
            {(id, d) => (
              <Select id={id} aria-describedby={d} value={visibility} onChange={(e) => setVisibility(e.target.value as typeof visibility)}>
                <option value="public">전체 공개</option>
                <option value="unlisted">링크 공개</option>
                <option value="private">비공개 (나만 보기)</option>
              </Select>
            )}
          </Field>
          <label className="lefa-checkbox">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} required />
            위 내용이 사실이며, 이 작품을 올리는 것이 타인의 권리를 침해하지 않음을 확인합니다.
          </label>
          <div className="lefa-row">
            <Button variant="secondary" onClick={() => setStep(1)}>이전</Button>
            <Button type="submit" disabled={!confirmed}>다음: 미리보기</Button>
          </div>
        </form>
      )}

      {step === 3 && (
        <div className="form" style={{ maxWidth: 'none' }}>
          <div className="preview">
            <div className="preview__card">
              <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>카드 미리보기</p>
              <Card
                media={media[0] ? <img src={media[0].thumbUrl} alt="" /> : <Placeholder label={title} seed={creation?.slug ?? title} />}
                title={title}
                meta={CATEGORY_LABEL[details.category]}
              >
                <div className="card-badges"><Badge tone={details.buildStatus === 'completed' ? 'success' : 'neutral'}>{BUILD_STATUS_LABEL[details.buildStatus]}</Badge></div>
              </Card>
            </div>
            <Panel>
              <h2 style={{ marginBottom: 'var(--lefa-space-1)' }}>{title}</h2>
              {details.tagline && <p className="creation__tagline">{details.tagline}</p>}
              {details.summary && <p className="creation__summary">{details.summary}</p>}
              {details.tags.length > 0 && <p className="lefa-muted">{details.tags.map((t) => `#${t}`).join(' ')}</p>}
              <dl className="price-rows">
                <dt>사진</dt><dd>{media.length}장</dd>
                <dt>공개 범위</dt><dd>{VISIBILITY_LABEL[visibility]}</dd>
                <dt>권리</dt>
                <dd>
                  {RIGHTS_TYPE_LABEL[rights.rightsType]} · {SCOPES.filter((s) => rights.scope[s]).map((s) => SCOPE_LABEL[s]).join(', ') || '선택한 이용 범위 없음'}
                  {rights.evidenceName && ` · 증빙: ${rights.evidenceName}`}
                </dd>
              </dl>
            </Panel>
          </div>
          <label className="lefa-checkbox">
            <input type="checkbox" checked={submitRights} onChange={(e) => setSubmitRights(e.target.checked)} />
            권리 정보를 바로 운영 검토에 제출하기
          </label>
          {!canPublish && (
            <Alert tone="info">
              {media.length === 0 ? '발행하려면 사진이 한 장 이상 필요해요. 지금은 초안으로 저장할 수 있어요.' : '공개 범위가 ‘비공개’라 초안으로만 저장돼요.'}
            </Alert>
          )}
          <div className="lefa-row">
            <Button variant="secondary" onClick={() => setStep(2)} disabled={busy}>이전</Button>
            <Button variant="secondary" onClick={() => void finish(false)} disabled={busy}>{busy ? '저장 중…' : '초안 저장'}</Button>
            <Button onClick={() => void finish(true)} disabled={busy || !canPublish}>발행</Button>
          </div>
        </div>
      )}
    </>
  );
}
