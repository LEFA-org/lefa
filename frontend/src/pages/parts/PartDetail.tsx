import { Alert, Badge, Button, Card, EmptyState, Field, Grid, Input, Panel, Placeholder, Select } from '@lefa/ui';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { useApi, useRefresh, useSession, useTitle } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import { ALLOCATION_LABEL, CONDITION_LABEL, CONFIDENCE_LABEL, NAMESPACE_LABEL } from '@/lib/parts';
import type { CollectionSummary, Color, PartDetail as Detail } from '@/lib/types';
import { NotFound } from '@/pages/NotFound';
import { PartsNav } from '@/pages/Parts';
import '@/components/build/build.css';

export function PartDetail() {
  const { partId = '' } = useParams();
  const r = useApi<Detail>(`/parts/${encodeURIComponent(partId)}`);
  useTitle(r?.ok ? r.data.part.name : '부품');
  if (!r) return <Loading />;
  if (!r.ok) return r.status === 404 ? <NotFound /> : <EmptyState title="부품을 불러오지 못했어요">{r.error.message}</EmptyState>;
  const { part, identifiers, colors, usedIn, owned } = r.data;
  return (
    <>
      <div className="page-head">
        <div>
          <p className="lefa-muted" style={{ margin: 0 }}><Link href="/parts">Parts</Link> · <span className="bld-part-id">{part.id}</span></p>
          <h1>{part.name}</h1>
        </div>
        <PartsNav active="search" />
      </div>
      <div className="two-col">
        <div className="lefa-stack">
          <Panel>
            <h2>다른 사이트 번호</h2>
            <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
              LEFA는 LDraw 번호를 기준으로 써요. 대응 번호는 출처가 있는 것만 보여 주고, 없으면 미확인으로 둡니다.
            </p>
            {identifiers.length === 0 ? <p className="lefa-muted" style={{ margin: 0 }}>대응 번호 미확인</p> : (
              <div className="lefa-table-wrap">
                <table className="lefa-table bld-table">
                  <thead><tr><th scope="col">사이트</th><th scope="col">번호</th><th scope="col">확인 정도</th><th scope="col">출처</th></tr></thead>
                  <tbody>{identifiers.map((i) => (
                    <tr key={`${i.namespace}-${i.code}`}>
                      <td>{NAMESPACE_LABEL[i.namespace] ?? i.namespace}</td><td className="bld-part-id">{i.code}</td>
                      <td><Badge tone={i.confidence === 'exact' ? 'success' : i.confidence === 'probable' ? 'info' : 'neutral'}>{CONFIDENCE_LABEL[i.confidence]}</Badge></td>
                      <td className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>{i.source}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </Panel>
          <Panel>
            <h2>작품에 쓰인 색</h2>
            {colors.length === 0 ? <p className="lefa-muted" style={{ margin: 0 }}>아직 공개 작품에 쓰이지 않았어요.</p> : (
              <ul className="chips" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {colors.map((c) => (
                  <li key={c.colorId} className="chip">
                    {c.rgb && <span className="bld-swatch" style={{ background: c.rgb }} aria-hidden />}
                    {c.name ?? `색 ${c.colorId}`} <span className="lefa-muted">· 작품 {c.works}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)', marginBottom: 0 }}>
              같은 번호라도 인쇄·마찰력·연결 방식이 다른 변형은 다른 부품으로 다룹니다.
            </p>
          </Panel>
        </div>
        <Panel>
          <h2>내가 가진 수량</h2>
          {owned === null ? <LoginPrompt next={`/parts/${encodeURIComponent(part.id)}`} message="로그인하면 보유 수량을 기록할 수 있어요." /> : (
            <>
              {owned.length === 0 ? <p className="lefa-muted">아직 기록한 수량이 없어요.</p> : (
                <ul className="list" style={{ marginBottom: 'var(--lefa-space-4)' }}>
                  {owned.map((o) => (
                    <li key={`${o.colorId}-${o.condition}-${o.allocation}`} className="list-item">
                      <span>{o.colorRgb && <span className="bld-swatch" style={{ background: o.colorRgb }} aria-hidden />}{o.colorName ?? `색 ${o.colorId}`} · {CONDITION_LABEL[o.condition]}{o.allocation !== 'free' && ` · ${ALLOCATION_LABEL[o.allocation]}`}</span>
                      <strong className="bld-num">{o.quantity}개</strong>
                    </li>
                  ))}
                </ul>
              )}
              <AddOwned partId={part.id} suggested={colors.map((c) => c.colorId)} />
            </>
          )}
        </Panel>
      </div>
      {usedIn.length > 0 && (
        <section className="section" aria-labelledby="used-in" style={{ marginTop: 'var(--lefa-space-6)' }}>
          <h2 id="used-in">이 부품을 쓰는 작품</h2>
          <Grid>
            {usedIn.map((c) => (
              <Card key={c.id} as={Link} href={`/creations/${c.slug}?tab=parts`} title={c.title} meta={`v${c.version}`}
                media={c.coverThumbUrl ? <img src={c.coverThumbUrl} alt="" loading="lazy" width={640} height={480} /> : <Placeholder label={c.title} seed={c.slug} />} />
            ))}
          </Grid>
        </section>
      )}
    </>
  );
}

function AddOwned({ partId, suggested }: { partId: string; suggested: number[] }) {
  const { me } = useSession();
  const refresh = useRefresh();
  const collections = useApi<{ items: CollectionSummary[] }>(me ? '/collections' : null);
  const colors = useApi<{ items: Color[] }>('/colors');
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  if (!collections || !colors) return <Loading />;
  const cols = collections.ok ? collections.data.items : [];
  const palette = colors.ok ? colors.data.items : [];
  const ordered = [...palette.filter((c) => suggested.includes(c.id)), ...palette.filter((c) => !suggested.includes(c.id))];

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setMsg(null);
    try {
      let collectionId = String(f.get('collectionId') ?? '');
      if (!collectionId) collectionId = (await apiFetch<{ id: string }>('/collections', { body: { name: '내 부품' } })).id;
      await apiFetch(`/collections/${collectionId}/lines`, {
        body: { partId, colorId: Number(f.get('colorId')), quantity: Number(f.get('quantity')), condition: f.get('condition'), allocation: f.get('allocation') },
      });
      setMsg({ tone: 'success', text: '컬렉션에 더했어요.' });
      refresh();
    } catch (err) {
      setMsg({ tone: 'danger', text: errorText(err) });
    }
  }
  return (
    <form className="form" onSubmit={onSubmit}>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Field label="컬렉션">
        {(id) => (
          <Select id={id} name="collectionId" defaultValue={cols[0]?.id ?? ''}>
            {cols.length === 0 && <option value="">새 컬렉션 ‘내 부품’ 만들기</option>}
            {cols.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        )}
      </Field>
      <Field label="색상">
        {(id) => <Select id={id} name="colorId" required>{ordered.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.id})</option>)}</Select>}
      </Field>
      <div className="lefa-row" style={{ alignItems: 'flex-end' }}>
        <Field label="수량">{(id) => <Input id={id} name="quantity" type="number" min={1} max={1000000} defaultValue={1} required style={{ maxWidth: 120 }} />}</Field>
        <Field label="상태">{(id) => <Select id={id} name="condition" defaultValue="used">{Object.entries(CONDITION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
        <Field label="보관">{(id) => <Select id={id} name="allocation" defaultValue="free">{Object.entries(ALLOCATION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
      </div>
      <div><Button type="submit" size="sm">보유 수량에 더하기</Button></div>
      <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)', margin: 0 }}>컬렉션은 나만 볼 수 있어요.</p>
    </form>
  );
}
