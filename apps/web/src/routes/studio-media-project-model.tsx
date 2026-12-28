// Media Lab v2 · 모델 버전 바꾸기 (ML-119 · PRD 2 "원본 버전 교체(명시 확인)"): 연결한 작품의 준비된 버전을 고르면, 바꾸기 전에 무엇이 빠지고(없어진 부품을 가리키던
// 애니메이션 · 라벨) 무엇을 다시 봐야 하는지(모델 크기가 달라진 장면의 저장한 카메라) 보이고, 확인하면 한 번에 바꾼다. 바로 뒤 "Undo"는 바꾸기 전 장면 그대로 돌아간다.
// 개요의 "Use another version"과 파일 확인 화면에서 온다. 주인만, 샘플 · Media Lab에서 올린 모델은 이 화면이 없다(404)
import { AlertTriangle, ArrowRight, CheckCircle2, Info, RotateCcw, SlidersHorizontal, XCircle } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, Checkbox, useToast } from 'ultima-ds';
import { switchMediaProjectModel } from '@/actions/media-model-versions';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { sceneName } from '@/lib/media/scene-name';
import { useRouter } from '@/lib/navigation';
import type { SwapReport } from '@api/lib/media-scene';
import type { load } from '@api/loaders/studio-media-project-model';
import '@/styles/media-w3h.css';

export const clientLoader = apiClientLoader<typeof load>('studio-media-project-model');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError';
export const meta = () => studioTitle('Use another version');

type Done = { from: number | null; to: number; previous: { revisionId: string | null; snapshot: unknown } };

/** 무엇이 바뀌는지 한 줄씩 (빠지는 것 → 다시 볼 카메라 → 괜찮은 것) */
function impactLines(t: T, r: SwapReport): { tone: 'danger' | 'warning' | 'success'; text: string; sub?: string | string[] }[] {
  const out: { tone: 'danger' | 'warning' | 'success'; text: string; sub?: string | string[] }[] = [];
  for (const x of r.removed) {
    const where = x.sceneName ? t.ctx(x.sceneName, 'scene') : null;
    const name = x.kind === 'label' ? x.name : t(x.name);
    const text = x.kind === 'label'
      ? (x.whole ? t('The label “{name}” will be removed', { name }) : t('The label “{name}” will point at fewer parts', { name }))
      : (x.whole ? t('“{name}” will be removed', { name }) : t('“{name}” will lose some of its parts', { name }));
    // 서브모델별 방향만 잃는 것은 "부품을 잃는다"가 아니다 — 따로 한 줄 (그 서브모델은 트랙 방향으로 돌아간다)
    const lost = x.targets.length - (x.directions ?? 0);
    if (x.whole || lost > 0) out.push({ tone: x.whole ? 'danger' : 'warning', text, sub: [where, t('{n} not in the new version', { n: t.plural(x.whole ? x.targets.length : lost, 'target') })].filter(Boolean).join(' · ') });
    if (x.directions && !x.whole) out.push({ tone: 'warning', text: t('Submodel directions you set go back to Default'), sub: [where, t('Those submodels are not in the new version.')].filter(Boolean).join(' · ') });
  }
  for (const c of r.camera) {
    out.push({ tone: 'warning', text: c.cutOff ? t('{scene}: part of the model may be outside the frame', { scene: sceneName(t, { name: c.name }) }) : t('{scene}: check the camera framing', { scene: sceneName(t, { name: c.name }) }),
      sub: t('This scene has {n} saved for the old model size.', { n: t.plural(c.keyframes, 'camera keyframe') }) });
  }
  // Quick "Camera"(D10)가 확대하는 디테일(시작 · 끝 시점, 예전 To)이 새 버전에 없다 — 그 컷은 Auto로 돈다
  if (r.cameraPaths?.length) out.push({ tone: 'warning', text: t.plural(r.cameraPaths.length, 'camera cut to check', 'camera cuts to check'),
    // 컷 이름 목록과 설명 문장은 두 줄로 — 한 문장에 이어 붙이면 한국어에서 목록 뒤에 문장이 매달린다
    sub: [r.cameraPaths.map((c) => sceneName(t, { name: c.name })).join(', '), t('The detail these cuts zoom to isn’t in the new version, so they use Auto until you pick another detail.')] });
  if (!r.removed.length) out.push({ tone: 'success', text: t('Every animation and label still finds its parts') });
  return out;
}

export default function MediaProjectModel() {
  const { project: p, versions, to, preview } = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const [busy, setBusy] = useState(false); const [agree, setAgree] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const overview = `/studio/media/projects/${p.id}`;
  const plan = preview && 'ok' in preview ? preview : null;
  const removals = plan?.report.removed.filter((x) => x.whole).length ?? 0;
  const lines = plan ? impactLines(t, plan.report) : [];

  const run = async () => {
    if (!versions.eligible || !to || !plan) return;
    setBusy(true);
    try {
      const r = await switchMediaProjectModel(p.id, to, versions.revision);
      if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); router.refresh(); return; }
      setDone({ from: versions.pinned.number, to: plan.to.number, previous: r.previous });
      setAgree(false);
      router.refresh();
    } finally { setBusy(false); }
  };
  const undo = async () => {
    if (!done || !done.previous.revisionId) return;
    setBusy(true);
    try {
      // 화면의 revision은 바꾼 뒤에 새로 읽은 것 (router.refresh)
      const r = await switchMediaProjectModel(p.id, done.previous.revisionId, versions.eligible ? versions.revision : 0, done.previous.snapshot);
      if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); return; }
      toast({ title: done.from !== null ? t('Back on v{n}', { n: done.from }) : t('Switched back'), tone: 'success' });
      setDone(null);
      router.refresh();
    } finally { setBusy(false); }
  };

  return (
    <div className="lf-stack lf-mv2 lf-mcheck lf-mw3h-page" data-testid="model-version-page">
      <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media Lab')}</Link><span aria-hidden>›</span><Link href={overview}>{p.title}</Link><span aria-hidden>›</span><span aria-current="page">{t('Use another version')}</span></nav>
      <div className="lf-stack" style={{ gap: 4 }}>
        <h1 className="lf-title">{t('Use another version of the model')}</h1>
        <p className="lf-muted">{t('Your scenes stay. Anything that points at parts the new version doesn’t have is taken out, and you see the list first.')}</p>
      </div>

      {done && (
        <Alert tone="success" icon={<CheckCircle2 size={16} />} title={t('Switched to v{n}', { n: done.to })} data-testid="model-switched"
          actions={<span className="lf-row lf-row--wrap">
            {done.previous.revisionId && <Button size="sm" variant="secondary" leadingIcon={<RotateCcw size={14} />} loading={busy} onClick={() => void undo()} data-testid="model-undo">{t('Undo')}</Button>}
            <LinkButton href={`${overview}/edit`} size="sm" icon={<SlidersHorizontal size={14} />}>{t('Open editor')}</LinkButton>
          </span>}>
          {t('The project now uses v{n}. Undo puts back the old version and every scene exactly as it was.', { n: done.to })}
        </Alert>
      )}

      {!versions.eligible ? (
        <section className="lf-panel lf-row" style={{ alignItems: 'flex-start' }} data-testid="model-version-blocked"><Info size={18} aria-hidden />
          <span className="lf-stack" style={{ gap: 2 }}>
            <b>{versions.reason === 'no-work' ? t('Link this project to its work first') : t('This model comes from another work')}</b>
            <span className="lf-caption">{versions.reason === 'no-work' ? t('Versions come from the linked work. Link the work on the project page, then come back.') : t('You can only switch to versions of the linked work. Link the work the model came from.')}</span>
          </span>
        </section>
      ) : (
        <div className="lf-mcheck__grid">
          <section className="lf-panel lf-stack" aria-labelledby="mv-versions">
            <b id="mv-versions">{t('Versions of {work}', { work: versions.work.title })}</b>
            <div className="lf-mw3h-versions" role="radiogroup" aria-labelledby="mv-versions">
              {versions.versions.map((x) => (
                <div key={x.revisionId}>
                  <label className="lf-mw3h-version" data-testid="model-version">
                    <input type="radio" name="version" value={x.revisionId} checked={x.pinned ? false : x.revisionId === to} disabled={x.pinned}
                      onChange={() => { setAgree(false); router.replace(`${overview}/model?to=${x.revisionId}`, { scroll: false }); }} />
                    <span>
                      <b>{x.label ? t('v{n} · {label}', { n: x.number, label: x.label }) : t('v{n}', { n: x.number })}</b>
                      <span className="lf-caption">{[x.parts !== null ? t('{n} parts', { n: t.num(x.parts) }) : null, x.pinned ? t('Used by this project') : null, x.workCurrent ? t('The work’s current version') : null, t.date(x.createdAt, { year: 'numeric', month: 'short', day: 'numeric' })].filter(Boolean).join(' · ')}</span>
                    </span>
                  </label>
                </div>
              ))}
            </div>
            {versions.versions.filter((x) => !x.pinned).length === 0 && <p className="lf-caption" data-testid="model-version-none">{t('The work has no other ready version yet. Upload a new version in Studio, then come back.')}</p>}
          </section>

          {(plan || (preview && 'error' in preview) || versions.versions.some((x) => !x.pinned)) && <section className="lf-panel lf-stack" aria-labelledby="mv-impact" aria-live="polite">
            <b id="mv-impact">{plan ? t('What changes with v{n}', { n: plan.to.number }) : t('What changes')}</b>
            {!preview && <p className="lf-caption">{t('Pick another version to see what changes.')}</p>}
            {preview && 'error' in preview && <p className="lf-row" role="alert"><XCircle size={16} aria-hidden />{t(preview.error)}</p>}
            {plan && <>
              <dl className="lf-mw3h-facts">
                <div><dt>{t('Parts')}</dt><dd data-testid="model-parts">{plan.report.parts.before !== null ? t('{from} → {to}', { from: t.num(plan.report.parts.before), to: t.num(plan.report.parts.after) }) : t.num(plan.report.parts.after)}</dd></div>
                {plan.report.parts.gone !== null && <div><dt>{t('Parts gone')}</dt><dd>{t.num(plan.report.parts.gone)}</dd></div>}
                {plan.report.parts.added !== null && <div><dt>{t('Parts added')}</dt><dd>{t.num(plan.report.parts.added)}</dd></div>}
                <div><dt>{t('Model size')}</dt><dd>{plan.report.bounds.changed ? t('Changed') : t('Same')}</dd></div>
              </dl>
              <ul className="lf-mw3h-impact" data-testid="model-impact">
                {lines.map((l, i) => (
                  <li key={i} data-tone={l.tone}>
                    {l.tone === 'success' ? <CheckCircle2 size={16} aria-hidden /> : l.tone === 'danger' ? <XCircle size={16} aria-hidden /> : <AlertTriangle size={16} aria-hidden />}
                    <span className="lf-stack" style={{ gap: 2 }}>{l.text}{l.sub && (Array.isArray(l.sub) ? l.sub : [l.sub]).map((x, j) => <span key={j} className="lf-caption" data-testid={Array.isArray(l.sub) ? 'model-impact-sub' : undefined}>{x}</span>)}</span>
                  </li>
                ))}
              </ul>
              <p className="lf-caption">{t('Cameras that follow a preset fit the new model by themselves. The old version stays in the work.')}</p>
              {removals > 0 && (
                <Checkbox checked={agree} onChange={(e) => setAgree(e.currentTarget.checked)} label={t('Remove the {n} listed above', { n: t.plural(removals, 'item') })} data-testid="model-agree" />
              )}
            </>}
          </section>}
        </div>
      )}

      <div className="lf-mwiz__bar">
        <span />
        <span className="lf-row lf-row--wrap">
          <LinkButton href={overview}>{done ? t('Back to the project') : t('Cancel')}</LinkButton>
          {versions.eligible && plan && (
            <Button variant="primary" loading={busy} disabled={removals > 0 && !agree} onClick={() => void run()} trailingIcon={<ArrowRight size={16} />} data-testid="model-switch">
              {t('Switch to v{n}', { n: plan.to.number })}
            </Button>
          )}
        </span>
      </div>
    </div>
  );
}
