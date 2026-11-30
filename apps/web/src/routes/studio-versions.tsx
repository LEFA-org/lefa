import { AlertTriangle, Box, Download, FileWarning, Info, MessageCircle, RefreshCw, Star, Upload } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { Alert, Breadcrumb, Button, MenuItem } from 'ultima-ds';
import { cancelUpload, makeCurrent, retryRevision } from '@/actions/studio';
import { CreatorAvatar } from '@/components/CreatorChip';
import { LinkButton } from '@/components/LinkButton';
import { ActionButton } from '@/components/studio/ActionButton';
import { bytes, ConversionSteps, RowMenu, shortDate } from '@/components/studio/Bits';
import { ModelUpload } from '@/components/studio/ProjectEditor';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Tag } from '@/ui';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/studio-versions';

export const clientLoader = apiClientLoader<typeof load>('studio-versions');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Model versions');

const STEP: Record<string, string> = { read: 'reading the file', library: 'finding the parts library', parse: 'reading the model', geometry: 'building the 3D shapes', write: 'saving', validate: 'checking the result', timeout: 'converting', start: 'starting the converter', convert: 'converting', internal: 'converting' };
const STOPPED: Record<string, string> = { parse: 'parsing', convert: 'conversion', map: 'part mapping', preview: 'preview', publish: 'publishing', submit: 'upload' };
const REASON: Record<string, string> = { removed: 'removed', replaced: 'replaced', moved: 'moved', recolored: 'recoloured', no_stable_id: 'not matched' };

/** 실패 기록을 파일로 내려받기 (지원에 보낼 때) */
function downloadLog(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}

/** 라이브러리도 파일도 모르는 부품 (05-07): 모델에서 빠졌다. 적힌 이름 그대로 */
function SkippedParts({ list }: { list: { designation: string; count: number }[] }) {
  const total = list.reduce((a, s) => a + s.count, 0);
  return (
    <div className="lf-stack" style={{ gap: 6 }}>
      <span className="lf-caption">{total.toLocaleString('en')} {total === 1 ? 'part' : 'parts'} in the file aren’t known to any parts library and were left out:</span>
      <div className="lf-row lf-row--wrap" style={{ gap: 6 }}>{list.slice(0, 30).map((s) => <Tag key={s.designation} color="neutral">{s.designation} × {s.count}</Tag>)}{list.length > 30 && <span className="lf-caption">and {list.length - 30} more</span>}</div>
    </div>
  );
}

export default function ModelVersions() {
  const { project: p, versions, current, candidate, impact } = useLoaderData<typeof clientLoader>();
  const router = useRouter();
  const busy = versions.some((v) => v.status === 'uploaded' || v.status === 'converting');
  const top = versions[0] ?? null;
  const live = top && (top.status === 'uploaded' || top.status === 'converting' || top.status === 'failed') ? top : null;
  // 변환은 됐지만 부품 맞추기가 안 된 새 버전 — 부품 선택 없이 공개할 수 있다
  const unmatched = top && top.status === 'ready' && !top.isCurrent && top.capabilities?.partSelection === false ? top : null;
  const scrollToUpload = () => document.getElementById('upload')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  return (
    <div className="lf-stack lf-sv" style={{ gap: 16 }}>
      <RefreshWhile active={busy} ms={2000} />
      <div className="lf-row lf-row--between lf-row--wrap">
        <Breadcrumb items={[{ label: 'Projects', href: '/studio/projects' }, { label: p.title, href: `/studio/projects/${p.id}` }, { label: 'Model versions' }]} />
        <div className="lf-row">{versions.filter((v) => v.status === 'ready').length > 1 && <LinkButton size="sm" variant="ghost" href={`/studio/projects/${p.id}/versions/compare`}>Compare versions</LinkButton>}<Button size="sm" variant="primary" leadingIcon={<Upload size={14} />} onClick={scrollToUpload}>Upload new version</Button></div>
      </div>
      <Alert tone="info" icon={<Info size={16} />} title="Old versions are never overwritten">Each upload becomes a new snapshot, so comments pinned on it stay where they were.</Alert>

      {live && (
        <section className="lf-panel lf-stack" aria-label={live.status === 'failed' ? 'Upload stopped' : 'Upload in progress'} style={{ gap: 14 }}>
          <div className="lf-row lf-row--between" style={{ alignItems: 'flex-start' }}>
            <div>
              <h2 className="lf-h2" style={{ fontSize: 16 }}>{live.status === 'failed' ? `v${live.number} upload stopped` : `Uploading v${live.number}`}</h2>
              <span className="lf-caption">{[live.fileName, bytes(live.fileBytes)].filter(Boolean).join(' · ')} · {live.status === 'failed' ? `stopped at ${STOPPED[live.progress?.stage ?? 'convert'] ?? 'conversion'}` : `started ${timeAgo(live.createdAt) === 'now' ? 'just now' : `${timeAgo(live.createdAt)} ago`}`}</span>
            </div>
            {live.status === 'failed' ? <Tag color="danger" dot>Failed</Tag> : <Tag color="warning" dot>Converting</Tag>}
          </div>
          <ConversionSteps c={live} />
          {live.status === 'failed' ? (
            <>
              <Alert tone="danger" title={`Problem while ${STEP[live.failure?.step ?? ''] ?? 'converting'}`}>{live.failure?.message} {current ? `v${current.number} stays current.` : ''}</Alert>
              <div className="lf-row lf-row--between lf-row--wrap">
                <span className="lf-caption">{current ? `v${current.number} stays current. ` : ''}Nothing is published until you choose.</span>
                <div className="lf-row lf-row--wrap">
                  <Button size="sm" variant="ghost" leadingIcon={<Download size={14} />} onClick={() => downloadLog(`v${live.number}-log.json`, { version: live.number, file: live.fileName, failure: live.failure, progress: live.progress })}>Download log</Button>
                  <Button size="sm" variant="secondary" leadingIcon={<Upload size={14} />} onClick={scrollToUpload}>Upload fixed file</Button>
                  <ActionButton size="sm" icon={<RefreshCw size={14} />} action={retryRevision.bind(null, live.id)}>Try again</ActionButton>
                  <ActionButton size="sm" variant="ghost" confirm={`Remove v${live.number}? The uploaded file is deleted.`} action={cancelUpload.bind(null, live.id)}>Remove</ActionButton>
                </div>
              </div>
            </>
          ) : (
            <div className="lf-row lf-row--between lf-row--wrap">
              <span className="lf-caption">After mapping you can check the preview before it goes public.{current ? ` v${current.number} stays current until then.` : ''}</span>
              <ActionButton size="sm" variant="ghost" confirm={`Cancel uploading v${live.number}?`} action={cancelUpload.bind(null, live.id)}>Cancel upload</ActionButton>
            </div>
          )}
        </section>
      )}

      {unmatched && (
        <section className="lf-panel lf-stack" aria-label="Part mapping" style={{ gap: 12 }}>
          <div className="lf-row lf-row--between"><h2 className="lf-h2" style={{ fontSize: 16 }}>v{unmatched.number} is converted, but some bricks couldn’t be matched</h2><Tag color="warning" dot>Needs a choice</Tag></div>
          <Alert tone="warning" icon={<FileWarning size={16} />} title={unmatched.unmatched ? `${unmatched.unmatched.undrawn.toLocaleString('en')} of ${(unmatched.partCount ?? 0).toLocaleString('en')} bricks have no shape in the parts library` : 'Some bricks could not be matched to parts'}>
            {unmatched.unmatched ? 'They’re in the parts list but not drawn, so they can’t be selected or get 3D comments.' : `The 3D view still works, but some bricks in ${unmatched.fileName} can’t be selected or get 3D comments. This version was converted before Lefa counted them.`}
          </Alert>
          {unmatched.unmatched && unmatched.unmatched.skipped.length > 0 && <SkippedParts list={unmatched.unmatched.skipped} />}
          <div className="lf-row lf-row--between lf-row--wrap">
            <span className="lf-caption">{current ? `v${current.number} stays current.` : ''} Nothing is published until you choose.</span>
            <div className="lf-row lf-row--wrap">
              <Button size="sm" variant="ghost" leadingIcon={<Download size={14} />} onClick={() => downloadLog(`v${unmatched.number}-log.json`, { version: unmatched.number, file: unmatched.fileName, capabilities: unmatched.capabilities, parts: unmatched.partCount, unmatched: unmatched.unmatched ?? 'not counted for this version' })}>Download log</Button>
              <Button size="sm" variant="secondary" leadingIcon={<Upload size={14} />} onClick={scrollToUpload}>Upload fixed file</Button>
              <ActionButton size="sm" variant="primary" action={makeCurrent.bind(null, unmatched.id)}>Publish without part selection</ActionButton>
            </div>
          </div>
        </section>
      )}

      <section className="lf-panel lf-stack" aria-label="Versions" style={{ gap: 12 }}>
        <div><h2 className="lf-h2" style={{ fontSize: 16 }}>Versions</h2><span className="lf-caption">{versions.length} version{versions.length === 1 ? '' : 's'}{current ? ` · v${current.number} is shown on the project page` : ''}</span></div>
        {versions.length === 0 ? <p className="lf-caption">No model yet. Upload a Studio, LDraw or Litor file below.</p> : (
          <div className="lf-sp__tablewrap">
            <table className="lf-table lf-sv__table">
              <thead><tr><th>Version</th><th>Uploaded</th><th>Source file</th><th>Status</th><th>3D pins</th><th aria-label="Actions" /></tr></thead>
              <tbody>{versions.map((v) => (
                <tr key={v.id} data-current={v.isCurrent || undefined}>
                  <td><span className="lf-row" style={{ gap: 10 }}><span className="lf-thumb" style={{ width: 40, height: 30, flex: 'none' }}>{p.cover && <img src={p.cover} alt="" />}</span>
                    <span><b style={{ fontWeight: 500 }}>v{v.number}</b>{v.isCurrent && <Star size={12} className="lf-sv__star" aria-label="Current" />}<span className="lf-caption" style={{ display: 'block' }}>{v.label || (v.number === 1 ? 'First version' : '—')}</span></span></span></td>
                  <td className="lf-caption">{shortDate(v.createdAt)}</td>
                  <td><span className="lf-clamp1" style={{ maxWidth: 200 }}>{v.fileName}</span></td>
                  <td>{v.status === 'failed' ? <Tag color="danger" dot>Failed</Tag> : v.status !== 'ready' ? <Tag color="warning" dot>Converting</Tag> : v.isCurrent ? <Tag color="success" dot>Current</Tag> : <Tag color="neutral">Snapshot</Tag>}</td>
                  <td>{v.status !== 'ready' ? <span className="lf-caption">—</span> : <span>{v.pins}{v.review ? <span className="lf-warning-text"> · {v.review} to review</span> : null}</span>}</td>
                  <td className="lf-sp__actions">
                    {v.status === 'ready' && !v.isCurrent && <ActionButton action={makeCurrent.bind(null, v.id)}>Set as current</ActionButton>}
                    {v.status === 'ready' && <LinkButton href={`/projects/${p.id}?tab=3d&v=${v.number}`} size="sm" variant="ghost" icon={<Box size={14} />}>{v.isCurrent ? 'View in 3D' : 'View'}</LinkButton>}
                    {v.status !== 'ready' && <span className="lf-caption">Preview</span>}
                    <RowMenu label={`More for v${v.number}`}>
                      {v.status === 'ready' && <MenuItem onClick={() => router.push(`/studio/feedback?project=${p.id}&v=${v.number}`)}>Pins on v{v.number}</MenuItem>}
                      <MenuItem onClick={() => downloadLog(`v${v.number}-info.json`, { version: v.number, file: v.fileName, status: v.status, parts: v.partCount, capabilities: v.capabilities, failure: v.failure })}>Download info</MenuItem>
                      {v.status !== 'ready' && <MenuItem onClick={async () => { if (window.confirm(`Remove v${v.number}?`)) { await cancelUpload(v.id); router.refresh(); } }}>Remove</MenuItem>}
                    </RowMenu>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <ModelUpload projectId={p.id} first={versions.length === 0} compact />
      </section>

      {impact && candidate && (
        <section className="lf-panel lf-stack" aria-label="Comment impact" style={{ gap: 14 }}>
          <div className="lf-row lf-row--between" style={{ alignItems: 'flex-start' }}>
            <div><h2 className="lf-h2" style={{ fontSize: 16 }}>Comment impact</h2><span className="lf-caption">What happens to pins when v{impact.candidate} becomes current</span></div>
            {impact.review.length > 0 && <LinkButton href={`/studio/feedback?project=${p.id}&status=needs_review`} size="sm">Review anchors · {impact.review.length}</LinkButton>}
          </div>
          <div className="lf-sv__impact">
            <div className="lf-panel"><div className="lf-caption">Follow to v{impact.candidate}</div><div className="lf-sd__num">{impact.follow}</div><div className="lf-caption" data-tone="success">{impact.ready ? `Same part found in v${impact.candidate}` : 'Checked when the conversion finishes'}</div></div>
            <div className="lf-panel"><div className="lf-caption">Need review</div><div className="lf-sd__num">{impact.ready ? impact.review.length : '—'}</div><div className="lf-caption" data-tone="warning">Part moved or removed</div></div>
            <div className="lf-panel"><div className="lf-caption">Stay on old versions</div><div className="lf-sd__num">{impact.stay}</div><div className="lf-caption">{impact.stayVersions.length ? `${impact.stayVersions.map((n) => `v${n}`).join(' · ')} pins keep their snapshot` : 'Post pins keep their own version'}</div></div>
          </div>
          {impact.review.map((f) => (
            <div key={f.commentId} className="lf-sd__pin">
              <span className="lf-pin lf-pin--static" data-status="needs_review">{f.number}</span>
              <div className="lf-grow lf-stack" style={{ gap: 4 }}>
                <div className="lf-row" style={{ gap: 6 }}><CreatorAvatar c={f.author} size="xs" /><b style={{ fontSize: 14, fontWeight: 500 }}>{f.author.displayName}</b><span className="lf-caption">{timeAgo(f.createdAt)}</span></div>
                <p style={{ fontSize: 14 }}>{f.body}</p>
                <div className="lf-row lf-row--wrap" style={{ gap: 8 }}><span className="lf-partchip" data-tone="warning"><AlertTriangle size={12} />{f.partName ?? 'Part'} · {REASON[f.reason] ?? 'changed'} in v{impact.candidate}</span><span className="lf-row lf-caption" style={{ gap: 4 }}><MessageCircle size={12} />{f.replies} repl{f.replies === 1 ? 'y' : 'ies'}</span></div>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
