import { AlertTriangle, Box, Download, FileWarning, Info, MessageCircle, RefreshCw, Star, Upload } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Breadcrumb, Button, MenuItem, useToast } from 'ultima-ds';
import { cancelUpload, makeCurrent, retryRevision } from '@/actions/studio';
import { CreatorAvatar } from '@/components/CreatorChip';
import { LinkButton } from '@/components/LinkButton';
import { ActionButton } from '@/components/studio/ActionButton';
import { agoText, bytes, ConversionSteps, RowMenu, shortDate } from '@/components/studio/Bits';
import { ModelUpload } from '@/components/studio/ProjectEditor';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Tag } from '@/ui';
import { useConfirm } from '@/components/Confirm';
import { useT } from '@/lib/i18n';
import type { load } from '@api/loaders/studio-versions';
import '@/styles/rd-pages.css';

// 휴대폰(760px 이하)에서는 표가 한 줄 카드가 되고, 줄의 버튼은 ⋯ 메뉴로 옮긴다
const PHONE = '(max-width: 760px)';
const onPhone = (f: () => void) => { const m = window.matchMedia(PHONE); m.addEventListener('change', f); return () => m.removeEventListener('change', f); };

export const clientLoader = apiClientLoader<typeof load>('studio-versions');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Model versions');

const STEP: Record<string, string> = { read: 'reading the file', library: 'finding the parts library', parse: 'reading the model', geometry: 'building the 3D shapes', write: 'saving', validate: 'checking the result', timeout: 'converting', start: 'starting the converter', convert: 'converting', internal: 'converting' };
const STOPPED: Record<string, string> = { parse: 'reading', convert: 'conversion', map: 'part matching', preview: 'preview', publish: 'publishing', submit: 'upload' };
const REASON: Record<string, string> = { removed: 'removed', replaced: 'replaced', moved: 'moved', recolored: 'recoloured', no_stable_id: 'not matched' };

/** 실패 기록을 파일로 내려받기 (지원에 보낼 때) */
function downloadLog(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}

/** 라이브러리도 파일도 모르는 부품 (05-07): 모델에서 빠졌다. 적힌 이름 그대로 */
function SkippedParts({ list }: { list: { designation: string; count: number }[] }) {
  const t = useT();
  const total = list.reduce((a, s) => a + s.count, 0);
  return (
    <div className="lf-stack" style={{ gap: 6 }}>
      <span className="lf-caption">{t('Left out because no parts library knows them: {parts}', { parts: t.plural(total, 'part') })}</span>
      <div className="lf-row lf-row--wrap" style={{ gap: 6 }}>{list.slice(0, 30).map((s) => <Tag key={s.designation} color="neutral">{s.designation} × {s.count}</Tag>)}{list.length > 30 && <span className="lf-caption">{t('and {n} more', { n: list.length - 30 })}</span>}</div>
    </div>
  );
}

export default function ModelVersions() {
  const ask = useConfirm();
  const { project: p, versions, current, candidate, impact } = useLoaderData<typeof clientLoader>();
  const router = useRouter(); const t = useT(); const { toast } = useToast();
  const phone = useSyncExternalStore(onPhone, () => window.matchMedia(PHONE).matches, () => false);
  const setCurrent = async (id: string) => { const r = await makeCurrent(id); if (r?.error) toast({ title: r.error, tone: 'danger' }); else if (r?.message) toast({ title: r.message, tone: 'success' }); router.refresh(); };
  const busy = versions.some((v) => v.status === 'uploaded' || v.status === 'converting');
  const top = versions[0] ?? null;
  const live = top && (top.status === 'uploaded' || top.status === 'converting' || top.status === 'failed') ? top : null;
  // 변환은 됐지만 부품 맞추기가 안 된 새 버전 — 부품 선택 없이 공개할 수 있다
  const unmatched = top && top.status === 'ready' && !top.isCurrent && top.capabilities?.partSelection === false ? top : null;
  const scrollToUpload = () => document.getElementById('upload')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  return (
    <div className="lf-stack lf-sv lf-rd-sv" style={{ gap: 16 }}>
      <RefreshWhile active={busy} ms={2000} />
      <Breadcrumb items={[{ label: t('Works'), href: '/studio/projects' }, { label: p.title, href: `/studio/projects/${p.id}` }, { label: t('Model versions') }]} />
      <div className="lf-row lf-row--between lf-row--wrap lf-rd-titlerow" style={{ alignItems: 'center' }}>
        <h1 className="lf-title">{t('Model versions')}</h1>
        <div className="lf-row">{versions.filter((v) => v.status === 'ready').length > 1 && <LinkButton size={phone ? 'md' : 'sm'} variant="ghost" href={`/studio/projects/${p.id}/versions/compare`}>{t('Compare versions')}</LinkButton>}<Button size={phone ? 'md' : 'sm'} variant="primary" leadingIcon={<Upload size={14} />} onClick={scrollToUpload}>{phone ? t('New version') : t('Upload new version')}</Button></div>
      </div>
      <Alert tone="info" icon={<Info size={16} />} title={t('Old versions are never overwritten')}>{t('Each upload is kept as its own version, so comments pinned to it stay where they were.')}</Alert>

      {live && (
        <section className="lf-panel lf-stack" aria-label={live.status === 'failed' ? t('Upload stopped') : t('Upload in progress')} style={{ gap: 14 }}>
          <div className="lf-row lf-row--between" style={{ alignItems: 'flex-start' }}>
            <div>
              <h2 className="lf-h2" style={{ fontSize: 16 }}>{live.status === 'failed' ? t('v{v} upload stopped', { v: live.number }) : t('Uploading v{v}', { v: live.number })}</h2>
              <span className="lf-caption">{[live.fileName, bytes(live.fileBytes)].filter(Boolean).join(' · ')} · {live.status === 'failed' ? t('stopped at {stage}', { stage: t(STOPPED[live.progress?.stage ?? 'convert'] ?? 'conversion') }) : t('started {ago}', { ago: agoText(t, live.createdAt) })}</span>
            </div>
            {live.status === 'failed' ? <Tag color="danger" dot>{t('Failed')}</Tag> : <Tag color="warning" dot>{t('Converting')}</Tag>}
          </div>
          <ConversionSteps c={live} />
          {live.status === 'failed' ? (
            <>
              <Alert tone="danger" title={t('Problem while {step}', { step: t(STEP[live.failure?.step ?? ''] ?? 'converting') })}>{live.failure && t(live.failure.message)} {current ? t('v{v} stays current.', { v: current.number }) : ''}</Alert>
              <div className="lf-row lf-row--between lf-row--wrap">
                <span className="lf-caption">{current ? `${t('v{v} stays current.', { v: current.number })} ` : ''}{t('Nothing is published until you choose.')}</span>
                <div className="lf-row lf-row--wrap">
                  <Button size="sm" variant="ghost" leadingIcon={<Download size={14} />} onClick={() => downloadLog(`v${live.number}-log.json`, { version: live.number, file: live.fileName, failure: live.failure, progress: live.progress })}>{t('Download details')}</Button>
                  <Button size="sm" variant="secondary" leadingIcon={<Upload size={14} />} onClick={scrollToUpload}>{t('Upload fixed file')}</Button>
                  <ActionButton size="sm" icon={<RefreshCw size={14} />} action={retryRevision.bind(null, live.id)}>{t('Try again')}</ActionButton>
                  <ActionButton size="sm" variant="ghost" confirm={t('Remove v{v}? The uploaded file is deleted.', { v: live.number })} action={cancelUpload.bind(null, live.id)}>{t('Remove')}</ActionButton>
                </div>
              </div>
            </>
          ) : (
            <div className="lf-row lf-row--between lf-row--wrap">
              <span className="lf-caption">{t('Once parts are matched, you can check the preview before it goes public.')}{current ? ` ${t('v{v} stays current until then.', { v: current.number })}` : ''}</span>
              <ActionButton size="sm" variant="ghost" confirm={t('Cancel uploading v{v}?', { v: live.number })} action={cancelUpload.bind(null, live.id)}>{t('Cancel upload')}</ActionButton>
            </div>
          )}
        </section>
      )}

      {unmatched && (
        <section className="lf-panel lf-stack" aria-label={t('Part matching')} style={{ gap: 12 }}>
          <div className="lf-row lf-row--between"><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('v{v} is converted, but some bricks couldn’t be matched', { v: unmatched.number })}</h2><Tag color="warning" dot>{t('Needs a choice')}</Tag></div>
          <Alert tone="warning" icon={<FileWarning size={16} />} title={unmatched.unmatched ? t('{n} of {total} bricks have no shape in the parts library', { n: unmatched.unmatched.undrawn, total: unmatched.partCount ?? 0 }) : t('Some bricks could not be matched to parts')}>
            {unmatched.unmatched ? t('They’re in the parts list but not drawn, so they can’t be selected or get 3D comments.') : t('The 3D view still works, but some bricks in {file} can’t be selected or get 3D comments. This version was converted before Lefa counted them.', { file: unmatched.fileName })}
          </Alert>
          {unmatched.unmatched && unmatched.unmatched.skipped.length > 0 && <SkippedParts list={unmatched.unmatched.skipped} />}
          <div className="lf-row lf-row--between lf-row--wrap">
            <span className="lf-caption">{current ? t('v{v} stays current.', { v: current.number }) : ''} {t('Nothing is published until you choose.')}</span>
            <div className="lf-row lf-row--wrap">
              <Button size="sm" variant="ghost" leadingIcon={<Download size={14} />} onClick={() => downloadLog(`v${unmatched.number}-log.json`, { version: unmatched.number, file: unmatched.fileName, capabilities: unmatched.capabilities, parts: unmatched.partCount, unmatched: unmatched.unmatched ?? 'not counted for this version' })}>{t('Download details')}</Button>
              <Button size="sm" variant="secondary" leadingIcon={<Upload size={14} />} onClick={scrollToUpload}>{t('Upload fixed file')}</Button>
              <ActionButton size="sm" variant="primary" action={makeCurrent.bind(null, unmatched.id)}>{t('Publish without part selection')}</ActionButton>
            </div>
          </div>
        </section>
      )}

      <section className="lf-panel lf-stack" aria-label={t('Versions')} style={{ gap: 12 }}>
        <div><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Versions')}</h2><span className="lf-caption">{t.plural(versions.length, 'version')}{current ? ` · ${t('v{v} is shown on the work page', { v: current.number })}` : ''}</span></div>
        {versions.length === 0 ? <p className="lf-caption">{t('No model yet. Upload a BrickLink Studio or LDraw file below.')}</p> : (
          <div className="lf-sp__tablewrap">
            <table className="lf-table lf-sv__table">
              <thead><tr><th>{t('Version')}</th><th>{t('Uploaded')}</th><th>{t('Source file')}</th><th>{t('Status')}</th><th>{t('3D pins')}</th><th aria-label={t('Actions')} /></tr></thead>
              <tbody>{versions.map((v) => (
                <tr key={v.id} data-current={v.isCurrent || undefined}>
                  <td><span className="lf-row" style={{ gap: 10 }}><span className="lf-thumb" style={{ width: 40, height: 30, flex: 'none' }}>{p.cover && <img src={p.cover} alt="" />}<Box size={18} className="lf-rd-box" aria-hidden /></span>
                    <span><b style={{ fontWeight: 500 }}>v{v.number}</b>{v.isCurrent && <Star size={12} className="lf-sv__star" aria-label={t('Current')} />}<span className="lf-caption" style={{ display: 'block' }}>{v.label || (v.number === 1 ? t('First version') : '—')}</span></span></span></td>
                  <td className="lf-caption">{shortDate(t, v.createdAt)}</td>
                  <td><span className="lf-clamp1" style={{ maxWidth: 200 }}>{v.fileName}</span></td>
                  <td>{v.status === 'failed' ? <Tag color="danger" dot>{t('Failed')}</Tag> : v.status !== 'ready' ? <Tag color="warning" dot>{t('Converting')}</Tag> : v.isCurrent ? <Tag color="success" dot>{t('Current')}</Tag> : <Tag color="neutral">{t('Not current')}</Tag>}</td>
                  <td data-review={v.status === 'ready' && v.review ? true : undefined}>{v.status !== 'ready' ? <span className="lf-caption">—</span> : <span>{v.pins}{v.review ? <span className="lf-warning-text"> · {t('{n} to review', { n: v.review })}</span> : null}</span>}</td>
                  <td className="lf-sp__actions">
                    {v.status === 'ready' && !v.isCurrent && <ActionButton action={makeCurrent.bind(null, v.id)}>{t('Set as current')}</ActionButton>}
                    {v.status === 'ready' && <LinkButton href={`/projects/${p.id}?tab=3d&v=${v.number}`} size="sm" variant="ghost" icon={<Box size={14} />}>{v.isCurrent ? t('View in 3D') : t.ctx('View', 'button')}</LinkButton>}
                    {v.status !== 'ready' && <span className="lf-caption">{t('Preview')}</span>}
                    <RowMenu label={t('More for v{v}', { v: v.number })}>
                      {phone && v.status === 'ready' && <MenuItem onClick={() => router.push(`/projects/${p.id}?tab=3d&v=${v.number}`)}>{t('View in 3D')}</MenuItem>}
                      {phone && v.status === 'ready' && !v.isCurrent && <MenuItem onClick={() => void setCurrent(v.id)}>{t('Set as current')}</MenuItem>}
                      {v.status === 'ready' && <MenuItem onClick={() => router.push(`/studio/feedback?project=${p.id}&v=${v.number}`)}>{t('Pins on v{v}', { v: v.number })}</MenuItem>}
                      <MenuItem onClick={() => downloadLog(`v${v.number}-info.json`, { version: v.number, file: v.fileName, status: v.status, parts: v.partCount, capabilities: v.capabilities, failure: v.failure })}>{t('Download info')}</MenuItem>
                      {v.status !== 'ready' && <MenuItem onClick={async () => { if (await ask({ title: t('Remove v{v}?', { v: v.number }), confirmLabel: t('Remove') })) { await cancelUpload(v.id); router.refresh(); } }}>{t('Remove')}</MenuItem>}
                    </RowMenu>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <ModelUpload projectId={p.id} first={versions.length === 0} published={p.status === 'published'} compact />
      </section>

      {impact && candidate && (
        <section className="lf-panel lf-stack" aria-label={t('Effect on 3D comments')} style={{ gap: 14 }}>
          <div className="lf-row lf-row--between" style={{ alignItems: 'flex-start' }}>
            <div><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Effect on 3D comments')}</h2><span className="lf-caption">{t('What happens to pins when v{v} becomes current', { v: impact.candidate })}</span></div>
            {impact.review.length > 0 && <LinkButton href={`/studio/feedback?project=${p.id}&status=needs_review`} size="sm">{t('Check pins · {n}', { n: impact.review.length })}</LinkButton>}
          </div>
          <div className="lf-sv__impact">
            <div className="lf-panel"><div className="lf-caption">{t('Move to v{v}', { v: impact.candidate })}</div><div className="lf-sd__num">{impact.follow}</div><div className="lf-caption" data-tone="success">{impact.ready ? t('Same part found in v{v}', { v: impact.candidate }) : t('Checked when the conversion finishes')}</div></div>
            <div className="lf-panel"><div className="lf-caption">{t('Need review')}</div><div className="lf-sd__num">{impact.ready ? impact.review.length : '—'}</div><div className="lf-caption" data-tone="warning">{t('Part moved or removed')}</div></div>
            <div className="lf-panel"><div className="lf-caption">{t('Stay on old versions')}</div><div className="lf-sd__num">{impact.stay}</div><div className="lf-caption">{impact.stayVersions.length ? t('{versions} pins stay on those versions', { versions: impact.stayVersions.map((n) => `v${n}`).join(' · ') }) : t('Post pins keep their own version')}</div></div>
          </div>
          {impact.review.map((f) => (
            <div key={f.commentId} className="lf-sd__pin">
              <span className="lf-pin lf-pin--static" data-status="needs_review">{f.number}</span>
              <div className="lf-grow lf-stack" style={{ gap: 4 }}>
                <div className="lf-row" style={{ gap: 6 }}><CreatorAvatar c={f.author} size="xs" /><b style={{ fontSize: 14, fontWeight: 500 }}>{f.author.displayName}</b><span className="lf-caption">{t.ago(f.createdAt)}</span></div>
                <p style={{ fontSize: 14 }}>{f.body}</p>
                <div className="lf-row lf-row--wrap" style={{ gap: 8 }}><span className="lf-partchip" data-tone="warning"><AlertTriangle size={12} />{t('{part} · {reason} in v{v}', { part: f.partName ?? t('Part'), reason: t(REASON[f.reason] ?? 'changed'), v: impact.candidate })}</span><span className="lf-row lf-caption" style={{ gap: 4 }}><MessageCircle size={12} />{t.plural(f.replies, 'reply', 'replies')}</span></div>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
