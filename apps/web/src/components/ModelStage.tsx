'use client';
import { Box, Camera, ChevronLeft, ChevronRight, Crosshair, Diff, Expand, Info, Link2, MapPin, MessageSquarePlus, Route, RotateCcw, Shrink, SlidersHorizontal, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, DropdownMenu, IconButton, MenuItem, NativeSelect, Progress, Slider, Tag, Textarea, Tooltip, useToast } from 'ultima-ds';
import type { AnalysisFile, ConnectionsFile, Manifest, PartsFile, PosesFile, RevisionFile, RigFile, ShotsFile } from '@lefa/model-package';
import type { CameraState, Hit, ModelViewer, ScreenPin } from '@lefa/viewer';
import { addAnnotation } from '@/app/actions/annotations';
import { saveSnapshot } from '@/app/studio/actions';
import { plural, type StagePin, type Vec3 } from '@/lib/view';
import { useLoginPrompt } from './LoginPrompt';

type Pkg = { manifest: Manifest; parts: PartsFile; rig: RigFile | null; poses: PosesFile | null; connections: ConnectionsFile | null; shots: ShotsFile | null; analysis: AnalysisFile | null; diff: RevisionFile | null };
type Props = {
  revisionId: string; target: { kind: 'post' | 'project'; id: string }; pins: StagePin[]; pin?: number; signedIn: boolean; canAnnotate: boolean;
  outdated?: { latestHref: string } | null; height?: number | string; initialPose?: string;
  /** 조립 설명서: 이 단계까지만 보이고, 주석 · 포즈는 끈다 */
  step?: number;
  /** 프로젝트 주인이면 지금 화면을 표지 · 사진으로 저장할 수 있다 */
  ownerProjectId?: string | null;
  initialShot?: string;
};

const deg = (r: number) => Math.round((r * 180) / Math.PI);
const AXES = ['Turn', 'Lift', 'Roll'] as const;
const BALANCE = { stable: 'Stands on its own', marginal: 'Barely balances', unstable: 'Tips over' } as const;

export function ModelStage({ revisionId, target, pins, pin, signedIn, canAnnotate: canAnnotateProp, outdated, initialPose, step, ownerProjectId, initialShot }: Props) {
  const readOnly = step !== undefined;
  const canAnnotate = canAnnotateProp && !readOnly;
  const host = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const viewer = useRef<ModelViewer | null>(null);
  const [pkg, setPkg] = useState<Pkg | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [screen, setScreen] = useState<ScreenPin[]>([]);
  const [hit, setHit] = useState<Hit | null>(null);
  const [activePin, setActivePin] = useState<number | null>(null);
  const [showPins, setShowPins] = useState(true);
  const [composing, setComposing] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [poseId, setPoseId] = useState<string>(initialPose ?? '');
  const [joints, setJoints] = useState<Record<string, Vec3>>({});
  const [posing, setPosing] = useState(false);
  const [panel, setPanel] = useState<'tour' | 'info' | null>(null);
  const [shot, setShot] = useState(0);
  const [showDiff, setShowDiff] = useState(false);
  const [showLinks, setShowLinks] = useState(false);
  const { toast } = useToast();
  const base = `/api/revisions/${revisionId}`;

  // 불러오기
  useEffect(() => {
    let cancelled = false; let v: ModelViewer | null = null;
    (async () => {
      try {
        const get = async (f: string, optional = false) => { const r = await fetch(`${base}/${f}`); if (!r.ok) { if (optional) return null; throw new Error(r.status === 403 ? 'The owner has not shared this 3D model.' : `Could not load ${f}`); } return r.json(); };
        const manifest = (await get('manifest.json')) as Manifest;
        const has = (p: string) => manifest.files.some((f) => f.path === p);
        const opt = (f: string) => (has(f) ? get(f, true) : null);
        const [parts, rig, poses, connections, shots, analysis, diff] = await Promise.all([get('parts.json') as Promise<PartsFile>, opt('rig.json'), opt('poses.json'), opt('connections.json'), opt('shots.json'), opt('analysis.json'), opt('revision.json')]);
        if (cancelled || !host.current) return;
        const { ModelViewer } = await import('@lefa/viewer');
        v = new ModelViewer(host.current);
        viewer.current = v;
        v.onFrame = (p) => setScreen(p);
        await v.load(`${base}/model.glb`, manifest, parts, rig, (f) => !cancelled && setProgress(f));
        if (cancelled) return;
        setPkg({ manifest, parts, rig, poses, connections, shots, analysis, diff });
      } catch (e) { if (!cancelled) setError((e as Error).message || 'The 3D model could not be loaded.'); }
    })();
    return () => { cancelled = true; v?.dispose(); viewer.current = null; };
  }, [base]);

  useEffect(() => { if (viewer.current) { viewer.current.pins = showPins ? pins.map((p) => ({ number: p.number, partId: p.partId, localPoint: p.localPoint, status: p.status })) : []; viewer.current.resetCamera(0); } }, [pins, showPins, pkg]);

  const applyPose = useCallback((j: Record<string, Vec3>) => { setJoints(j); viewer.current?.setPose(j); }, []);
  const openPin = useCallback((n: number) => {
    const p = pins.find((x) => x.number === n); const v = viewer.current;
    if (!p || !v) return;
    setActivePin(n); setComposing(false);
    if (p.pose?.joints) applyPose(p.pose.joints); else if (p.pose?.poseId) { const po = pkg?.poses?.poses.find((x) => x.id === p.pose!.poseId); if (po) { setPoseId(po.id); applyPose(po.joints as Record<string, Vec3>); } }
    v.setCamera(p.camera as CameraState, 600);
    v.select(p.partId);
    setHit(null);
    document.getElementById(`c-${p.commentId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [pins, pkg, applyPose]);

  useEffect(() => { if (pkg) viewer.current?.setStep(step ?? null); }, [pkg, step]);

  // 버전 비교 · 연결 보기 — 부품에 색을 입힌다
  const neighbours = hit && pkg?.connections ? pkg.connections.edges.filter((e) => e.a === hit.id || e.b === hit.id) : [];
  useEffect(() => {
    const v = viewer.current; if (!v || !pkg) return;
    const t = new Map<string, string>();
    if (showDiff && pkg.diff) {
      for (const id of pkg.diff.added) t.set(id, '#3fb950');
      for (const id of pkg.diff.replaced) t.set(id, '#3fb950');
      for (const id of pkg.diff.moved) t.set(id, '#4c8dff');
      for (const id of pkg.diff.recolored) t.set(id, '#e3b341');
    }
    if (showLinks && hit) for (const e of neighbours) t.set(e.a === hit.id ? e.b : e.a, '#4c8dff');
    v.setTints(t);
  }, [pkg, showDiff, showLinks, hit, neighbours.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const goShot = useCallback((i: number) => {
    const s = pkg?.shots?.shots[i]; const v = viewer.current;
    if (!s || !v) return;
    setShot(i);
    const po = s.pose ? pkg!.poses?.poses.find((x) => x.id === s.pose) : null;
    if (po) { setPoseId(po.id); applyPose(po.joints as Record<string, Vec3>); }
    v.setCamera({ position: s.camera.position as Vec3, target: s.camera.target as Vec3, fov: s.camera.fov }, 700);
    if (s.focus?.length) v.select(s.focus[0]!); else v.select(null);
  }, [pkg, applyPose]);
  useEffect(() => {
    if (!pkg?.shots || !initialShot) return;
    const i = pkg.shots.shots.findIndex((x) => x.id === initialShot); if (i >= 0) { setPanel('tour'); goShot(i); }
  }, [pkg, initialShot, goShot]);

  const snapshot = async (asCover: boolean) => {
    const v = viewer.current; if (!v || !ownerProjectId) return;
    v.select(null); setHit(null);
    const r = await saveSnapshot(ownerProjectId, v.snapshot(), asCover);
    toast({ title: r?.error ?? r?.message ?? 'Saved', tone: r?.error ? 'danger' : 'success' });
  };
  const changes = pkg?.diff && pkg.diff.parent_hash ? pkg.diff.added.length + pkg.diff.moved.length + pkg.diff.recolored.length + pkg.diff.replaced.length + pkg.diff.removed.length : 0;
  const balance = pkg?.analysis ? (poseId && pkg.poses?.poses.find((x) => x.id === poseId)?.analysis) || pkg.analysis.balance || null : null;

  // 링크로 들어온 핀
  useEffect(() => { if (pkg && pin) openPin(pin); }, [pkg, pin, openPin]);
  useEffect(() => {
    if (!pkg?.poses || !initialPose) return;
    const po = pkg.poses.poses.find((x) => x.id === initialPose); if (po) applyPose(po.joints as Record<string, Vec3>);
  }, [pkg, initialPose, applyPose]);

  // 클릭(드래그 말고)으로 부품 고르기
  const down = useRef<{ x: number; y: number; t: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => { down.current = { x: e.clientX, y: e.clientY, t: performance.now() }; };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = down.current; down.current = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5 || performance.now() - d.t > 500 || !viewer.current) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const h = viewer.current.pick(e.clientX - r.left, e.clientY - r.top);
    viewer.current.select(h?.id ?? null);
    setHit(h); setActivePin(null); setComposing(false); setShowLinks(false);
  };

  useEffect(() => {
    const f = () => setFullscreen(document.fullscreenElement === wrap.current);
    document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f);
  }, []);

  const inst = hit && pkg ? pkg.parts.instances[hit.index] : null;
  const part = inst && pkg ? pkg.parts.parts[inst.part] : null;
  const color = inst && pkg ? pkg.parts.colors.find((c) => c.code === inst.color) : null;
  const joint = hit && pkg?.rig ? (() => { const seg = pkg.rig.segments.find((s) => s.instances.includes(hit.id))?.id; return pkg.rig.joints.find((j) => j.child === seg) ?? null; })() : null;
  const active = activePin !== null ? pins.find((p) => p.number === activePin) : null;

  return (
    <div ref={wrap} className="lf-stage" data-fullscreen={fullscreen || undefined}>
      <div ref={host} className="lf-stage__canvas" onPointerDown={onPointerDown} onPointerUp={onPointerUp} aria-label="3D model. Drag to rotate, scroll to zoom, click a part to inspect it." role="img" />
      {!pkg && !error && <div className="lf-stage__loading"><Box size={20} /><span>Loading 3D model…</span><Progress value={Math.round(progress * 100)} label="Loading" style={{ width: 200 }} /></div>}
      {error && <div className="lf-stage__loading"><Alert tone="danger" title="3D model unavailable">{error}</Alert></div>}
      {pkg && showPins && screen.filter((p) => p.visible).map((p) => (
        <button key={p.number} type="button" className="lf-pin" data-status={p.status} data-behind={p.behind || undefined} data-active={activePin === p.number || undefined}
          style={{ left: p.x, top: p.y }} aria-label={`Pin ${p.number}`} onClick={() => openPin(p.number)}>{p.number}</button>
      ))}
      {pkg && (
        <div className="lf-stage__bar">
          {!readOnly && pkg.poses && pkg.poses.poses.length > 0 && (
            <NativeSelect aria-label="Pose" value={poseId} style={{ width: 150 }} onChange={(e) => { setPoseId(e.target.value); const po = pkg.poses!.poses.find((x) => x.id === e.target.value); applyPose(po ? po.joints as Record<string, Vec3> : {}); }}>
              <option value="">Rest pose</option>
              {pkg.poses.poses.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </NativeSelect>
          )}
          {!readOnly && pkg.shots && pkg.shots.shots.length > 0 && <Tooltip content="Guided tour"><IconButton variant="secondary" background="var(--lf-glass)" selected={panel === 'tour'} icon={<Route size={16} />} aria-label="Guided tour" onClick={() => { const on = panel !== 'tour'; setPanel(on ? 'tour' : null); if (on) goShot(shot); }} /></Tooltip>}
          {!readOnly && changes > 0 && <Tooltip content={showDiff ? 'Hide changes' : 'Show what changed in this version'}><IconButton variant="secondary" background="var(--lf-glass)" selected={showDiff} icon={<Diff size={16} />} aria-label="Changes" onClick={() => setShowDiff(!showDiff)} /></Tooltip>}
          {!readOnly && pkg.analysis && <Tooltip content="Model info"><IconButton variant="secondary" background="var(--lf-glass)" selected={panel === 'info'} icon={<Info size={16} />} aria-label="Model info" onClick={() => setPanel(panel === 'info' ? null : 'info')} /></Tooltip>}
          {!readOnly && ownerProjectId && (
            <DropdownMenu aria-label="Save view" width={200} trigger={<IconButton variant="secondary" background="var(--lf-glass)" icon={<Camera size={16} />} aria-label="Save view" />}>
              <MenuItem onClick={() => snapshot(true)}>Save view as cover</MenuItem>
              <MenuItem onClick={() => snapshot(false)}>Add view to photos</MenuItem>
            </DropdownMenu>
          )}
          {!readOnly && pkg.rig && pkg.rig.joints.length > 0 && <Tooltip content="Pose: click a part, then move its joint"><IconButton variant="secondary" background="var(--lf-glass)" selected={posing} icon={<SlidersHorizontal size={16} />} aria-label="Pose" onClick={() => setPosing(!posing)} /></Tooltip>}
          {!readOnly && pins.length > 0 && <Tooltip content={showPins ? 'Hide pins' : 'Show pins'}><IconButton variant="secondary" background="var(--lf-glass)" selected={showPins} icon={<MapPin size={16} />} aria-label="Pins" onClick={() => setShowPins(!showPins)} /></Tooltip>}
          <Tooltip content="Reset view"><IconButton variant="secondary" background="var(--lf-glass)" icon={<RotateCcw size={16} />} aria-label="Reset view" onClick={() => { viewer.current?.resetCamera(); }} /></Tooltip>
          <Tooltip content={fullscreen ? 'Exit full screen' : 'Full screen'}><IconButton variant="secondary" background="var(--lf-glass)" icon={fullscreen ? <Shrink size={16} /> : <Expand size={16} />} aria-label="Full screen" onClick={() => (fullscreen ? document.exitFullscreen() : wrap.current?.requestFullscreen())} /></Tooltip>
        </div>
      )}
      {pkg && <div className="lf-stage__meta">{plural(pkg.manifest.counts.instances, 'part')} · {pkg.manifest.counts.unique_parts} unique{balance ? ` · ${BALANCE[balance.grade]}` : ''}</div>}
      {showDiff && pkg?.diff && (
        <div className="lf-stage__legend" aria-label="Changes since the last version">
          <span><i style={{ background: '#3fb950' }} />{pkg.diff.added.length + pkg.diff.replaced.length} added</span>
          <span><i style={{ background: '#4c8dff' }} />{pkg.diff.moved.length} moved</span>
          <span><i style={{ background: '#e3b341' }} />{pkg.diff.recolored.length} recoloured</span>
          {pkg.diff.removed.length > 0 && <span className="lf-caption">{pkg.diff.removed.length} removed</span>}
        </div>
      )}
      {panel === 'tour' && pkg?.shots && pkg.shots.shots[shot] && (
        <div className="lf-tour" role="region" aria-label="Guided tour">
          <IconButton size="sm" icon={<ChevronLeft size={16} />} aria-label="Previous" disabled={shot === 0} onClick={() => goShot(shot - 1)} />
          <div className="lf-grow" style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 500 }}>{pkg.shots.shots[shot]!.name} <span className="lf-caption">{shot + 1} / {pkg.shots.shots.length}</span></div>
            {pkg.shots.shots[shot]!.note && <div className="lf-caption lf-clamp2">{pkg.shots.shots[shot]!.note}</div>}
          </div>
          <IconButton size="sm" icon={<ChevronRight size={16} />} aria-label="Next" disabled={shot >= pkg.shots.shots.length - 1} onClick={() => goShot(shot + 1)} />
        </div>
      )}
      {panel === 'info' && pkg?.analysis && (
        <div className="lf-inspector" role="dialog" aria-label="Model info" style={{ left: 'auto', right: 12 }}>
          <IconButton className="lf-inspector__close" size="sm" icon={<X size={16} />} aria-label="Close" onClick={() => setPanel(null)} />
          <b style={{ fontSize: 14, fontWeight: 500 }}>Model info</b>
          <dl className="lf-facts">
            <dt>Weight</dt><dd>{pkg.analysis.estimate ? '≈ ' : ''}{pkg.analysis.weight_g >= 1000 ? `${(pkg.analysis.weight_g / 1000).toFixed(2)} kg` : `${Math.round(pkg.analysis.weight_g)} g`}</dd>
            <dt>Size</dt><dd>{(() => { const b = pkg.manifest.model.bounds; return b.max.map((v, i) => Math.round((v - b.min[i]!) / 10)).join(' × ') + ' cm'; })()}</dd>
            {balance && <><dt>Balance{poseId ? ' (this pose)' : ''}</dt><dd><Tag color={balance.grade === 'stable' ? 'success' : balance.grade === 'marginal' ? 'warning' : 'danger'} dot>{BALANCE[balance.grade]}</Tag></dd></>}
          </dl>
          {!balance && <p className="lf-caption">No balance check for this model.</p>}
          {pkg.analysis.joint_loads && pkg.analysis.joint_loads.length > 0 && (
            <>
              <b style={{ fontSize: 12, fontWeight: 500 }}>Busiest joints</b>
              {[...pkg.analysis.joint_loads].sort((a, b) => b.torque_nm - a.torque_nm).slice(0, 5).map((j) => (
                <div key={j.key} className="lf-row lf-caption" style={{ justifyContent: 'space-between' }}><span>Joint {j.key}</span><Tag color={j.load === 'high' ? 'danger' : j.load === 'moderate' ? 'warning' : 'neutral'}>{j.load}</Tag></div>
              ))}
            </>
          )}
          {pkg.analysis.estimate && <p className="lf-caption">Weights are estimated from part sizes{pkg.analysis.unweighed?.length ? `; ${pkg.analysis.unweighed.length} parts had no weight` : ''}.</p>}
        </div>
      )}
      {outdated && <div className="lf-stage__notice">Older version. <Link href={outdated.latestHref}>See the latest</Link></div>}
      {(inst || active) && (
        <div className="lf-inspector" role="dialog" aria-label={active ? `Pin ${active.number}` : 'Part'}>
          <IconButton className="lf-inspector__close" size="sm" icon={<X size={16} />} aria-label="Close" onClick={() => { setHit(null); setActivePin(null); setComposing(false); viewer.current?.select(null); }} />
          {active && !inst ? (
            <>
              <div className="lf-row" style={{ gap: 8 }}><span className="lf-pin lf-pin--static" data-status={active.status}>{active.number}</span><b style={{ fontSize: 14, fontWeight: 500 }}>{active.author}</b></div>
              <p style={{ fontSize: 14, lineHeight: '20px' }}>{active.body}</p>
              {active.status === 'needs_review' && <p className="lf-caption">The part moved or changed in this version. The author should check this pin.</p>}
            </>
          ) : part && inst && (
            <>
              <div className="lf-row" style={{ gap: 12, alignItems: 'flex-start' }}>
                <span className="lf-swatch" style={{ background: color?.rgb ?? '#888', opacity: color?.alpha ?? 1 }} />
                <div className="lf-grow" style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 500 }}>{part.name}</div>
                  <div className="lf-caption">{[part.designation && `#${part.designation}`, color?.name].filter(Boolean).join(' · ')}</div>
                </div>
              </div>
              <div className="lf-caption">{viewer.current?.sameParts(inst.id) ?? 1} of this part in the model{part.category ? ` · ${part.category}` : ''}</div>
              {pkg?.connections && (
                neighbours.length > 0
                  ? <button type="button" className="lf-textbtn lf-row" style={{ gap: 6, marginTop: 0 }} aria-pressed={showLinks} onClick={() => setShowLinks(!showLinks)}>
                      <Link2 size={14} />{showLinks ? 'Hide' : 'Show'} {neighbours.length} connected part{neighbours.length === 1 ? '' : 's'} <span className="lf-muted">({[...new Set(neighbours.map((e) => e.kind))].join(', ')})</span>
                    </button>
                  : <span className="lf-caption">Not connected to anything — it may be floating.</span>
              )}
              {posing && joint && (
                <div className="lf-stack" style={{ gap: 8 }}>
                  <div className="lf-caption" style={{ fontWeight: 500 }}>Joint · {joint.kind.replace('_', ' ')}</div>
                  {AXES.map((label, i) => {
                    const [lo, hi] = joint.limits[i]!; if (lo === hi) return null;
                    const cur = joints[joint.key]?.[i] ?? 0;
                    return (
                      <label key={label} className="lf-joint">
                        <span>{label}</span>
                        <Slider aria-label={`${label} angle`} min={deg(lo)} max={deg(hi)} step={1} value={deg(cur)}
                          onChange={(d: number) => { const a = [...(joints[joint.key] ?? [0, 0, 0])] as Vec3; a[i] = (d * Math.PI) / 180; setPoseId(''); applyPose({ ...joints, [joint.key]: a }); }} />
                        <span className="lf-caption" style={{ width: 36, textAlign: 'right' }}>{deg(cur)}°</span>
                      </label>
                    );
                  })}
                </div>
              )}
              {posing && !joint && <p className="lf-caption">This part doesn’t move. Pick a part on a limb or joint.</p>}
              {composing
                ? <PinComposer onCancel={() => setComposing(false)} onSubmit={async (body) => {
                    const v = viewer.current!; const cam = v.getCamera();
                    const r = await addAnnotation({ target, revisionId, body, partId: hit!.id, localPoint: hit!.localPoint, localNormal: hit!.localNormal, camera: cam,
                      pose: Object.keys(joints).length ? (poseId ? { poseId } : { joints }) : null });
                    return r;
                  }} />
                : (
                  <div className="lf-row">
                    <Button variant="secondary" size="sm" leadingIcon={<Crosshair size={16} />} onClick={() => viewer.current?.focus(inst.id)}>Focus</Button>
                    {canAnnotate && <Button variant="primary" size="sm" leadingIcon={<MessageSquarePlus size={16} />} onClick={() => setComposing(true)}>Comment here</Button>}
                  </div>
                )}
              {!signedIn && !canAnnotate && <LoginHint />}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function LoginHint() {
  const prompt = useLoginPrompt();
  return <button type="button" className="lf-textbtn" onClick={() => prompt('pin a comment')}>Log in to pin a comment to this part</button>;
}

function PinComposer({ onSubmit, onCancel }: { onSubmit: (b: string) => Promise<{ ok: boolean; error?: string; number?: number; needLogin?: true }>; onCancel: () => void }) {
  const [body, setBody] = useState(''); const [pending, setPending] = useState(false);
  const { toast } = useToast(); const router = useRouter(); const prompt = useLoginPrompt();
  const submit = async () => {
    setPending(true);
    const r = await onSubmit(body);
    setPending(false);
    if (!r.ok) { if (r.needLogin) prompt('pin a comment'); else toast({ title: r.error ?? 'Could not save', tone: 'danger' }); return; }
    toast({ title: `Pinned comment #${r.number}`, tone: 'success' });
    onCancel(); router.refresh();
  };
  return (
    <div className="lf-composer">
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="What about this part?" aria-label="Comment on this part" rows={3} autoFocus maxLength={4000}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && body.trim()) void submit(); }} />
      <p className="lf-caption">Pinned to this part, with the current view and pose.</p>
      <div className="lf-row" style={{ justifyContent: 'flex-end' }}>
        <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
        <Button variant="primary" size="sm" loading={pending} disabled={!body.trim()} onClick={submit}>Pin comment</Button>
      </div>
    </div>
  );
}
