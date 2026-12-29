import type { ProjectPermissions } from '@lefa/db';
import { useState } from 'react';
import { Check, CheckCircle2, Circle } from 'lucide-react';
import { Checkbox, Field, Input, NativeSelect, SegmentedControl, Switch, Tag, TagInput, Textarea } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { Info } from 'lucide-react';
import { isEdgeMode, type EdgeMode } from '@lefa/viewer/edge-look';
import { EdgeLevels } from '@/components/EdgesControl';

export { CATEGORIES } from '@api/lib/categories';
import { CATEGORIES } from '@api/lib/categories';
import { suggestTags } from '@api/lib/default-tags';
import { LICENSES } from '@api/lib/licenses';
import { CREATOR_SPACE_LIMITS, PRODUCTION_METHODS, WORK_TOPICS } from '@api/lib/creator-space-config';

const cleanTag = (raw: string) => { const t = raw.toLowerCase().replace(/^#/, '').replace(/[^a-z0-9-]/g, ''); return t || null; };

/** 태그 칩 입력 — 폼에는 쉼표로 이어 보낸다. form: 폼 밖에 놓일 때 연결할 폼 id. category: 고른 분류에 맞는 제안을 먼저 보여 준다 */
export function TagsField({ initial, form, onChange, category }: { initial: string[]; form?: string; onChange?: () => void; category?: string }) {
  const [tags, setTags] = useState(initial); const t = useT();
  const add = (tag: string) => { if (tags.length >= 12 || tags.includes(tag)) return; setTags([...tags, tag]); onChange?.(); };
  const ideas = suggestTags(category, tags, 8);
  return (
    <div>
      <Field label={t('Tags')} helper={t('Press Enter or comma to add · up to 12')}>
        <TagInput value={tags} onChange={(v) => { setTags(v.slice(0, 12)); onChange?.(); }} transform={cleanTag} placeholder={t('Add tag…')} aria-label={t('Tags')} />
      </Field>
      {ideas.length > 0 && tags.length < 12 && (
        <div className="lf-tagwrap" role="group" aria-label={t('Suggested tags')} style={{ marginTop: 8 }}>
          {ideas.map((tag) => <button key={tag} type="button" className="ult-chip" onClick={() => add(tag)} aria-label={t('Add tag {tag}', { tag })}>+ {tag}</button>)}
        </div>
      )}
      <input type="hidden" name="tags" value={tags.join(', ')} form={form} />
    </div>
  );
}

export type BuildableReadiness = { parts: boolean; steps: boolean; instructions: boolean; draftInstructions: boolean };

/** 쇼케이스 / 조립 가능. Buildable을 고르면 남에게 Buildable로 보이는 데 무엇이 있고 없는지 (04-03) */
export function KindField({ initial, form, onChange, ready }: { initial: string; form?: string; onChange?: () => void; ready?: BuildableReadiness }) {
  const [kind, setKind] = useState(initial); const t = useT();
  return (
    <div>
      <Field label={t('Work type')} helper={t('Buildable works show a parts list and step-by-step instructions.')}>
        <div><SegmentedControl aria-label={t('Work type')} value={kind} onValueChange={(v) => { setKind(v); onChange?.(); }} options={[{ value: 'showcase', label: t('Showcase') }, { value: 'buildable', label: t('Buildable') }]} /></div>
      </Field>
      {kind === 'buildable' && ready && <BuildableChecklist ready={ready} />}
      <input type="hidden" name="kind" value={kind} form={form} />
    </div>
  );
}

function BuildableChecklist({ ready }: { ready: BuildableReadiness }) {
  const t = useT();
  const guide = ready.steps || ready.instructions;
  const ok = ready.parts && guide;
  const item = (done: boolean, label: string, hint: string) => (
    <li className="lf-row" style={{ gap: 8, alignItems: 'flex-start' }}>
      {done ? <CheckCircle2 size={16} className="lf-ok" aria-label={t('Done')} /> : <Circle size={16} className="lf-muted" aria-label={t('Missing')} />}
      <span><span style={{ fontWeight: 500 }}>{t(label)}</span>{!done && <span className="lf-caption"> — {t(hint)}</span>}</span>
    </li>
  );
  return (
    <div className="lf-buildable-check" role="status" aria-label={t('Buildable checklist')}>
      <p className="lf-caption" style={{ margin: '0 0 6px' }}>{ok ? t('Others see this work as Buildable.') : t('Until both are here, others see it as a Showcase.')}</p>
      <ul className="lf-stack" style={{ gap: 6, margin: 0, padding: 0, listStyle: 'none' }}>
        {item(ready.parts, '3D model with a parts list', 'upload a model in Model versions and make it the current version')}
        {item(guide, 'Instructions or build steps', ready.draftInstructions ? 'your PDF shows once you publish changes' : 'add an instructions PDF, or upload a model that has steps')}
      </ul>
    </div>
  );
}

export function ProjectFields({ v, form, onChange, errors }: { v?: { title: string; description: string; category: string; tags: string[]; kind: string }; form?: string; onChange?: () => void; errors?: { title?: string; description?: string } }) {
  const t = useT(); const [cat, setCat] = useState(v?.category ?? '');
  return (
    <>
      <Field label={t('Title')} required error={errors?.title && t(errors.title)}><Input name="title" form={form} defaultValue={v?.title} maxLength={120} required autoFocus={!v} /></Field>
      <Field label={t('Description')} helper={t('What is it, how big, what was hard? Shown on the work page.')} error={errors?.description && t(errors.description)}><Textarea name="description" form={form} defaultValue={v?.description} rows={4} /></Field>
      <div className="lf-two-col" style={{ gap: 16 }}>
        <Field label={t('Category')}><NativeSelect name="category" form={form} defaultValue={v?.category ?? ''} onChange={(e) => setCat(e.target.value)}><option value="">{t('Choose…')}</option>{CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</NativeSelect></Field>
        <TagsField initial={v?.tags ?? []} form={form} onChange={onChange} category={cat} />
      </div>
      {!v && <KindField initial="showcase" form={form} />}
    </>
  );
}

/** 제작 방식 · 표현 목적(주제) · 설계 참고용 · 설계와 다른 점 (CREATOR_SPACE_ENABLED, 시안 5-S02). 주제는 쉼표로 이어 보낸다 */
export function WorkMetaFields({ v, form, onChange }: { v: { productionMethod: string | null; topics: string[]; designDiffNote: string; designReference: boolean }; form?: string; onChange?: () => void }) {
  const t = useT(); const [topics, setTopics] = useState(v.topics); const [method, setMethod] = useState(v.productionMethod ?? 'none');
  const toggle = (key: string) => { setTopics(WORK_TOPICS.map(([k]) => k).filter((k) => (k === key ? !topics.includes(k) : topics.includes(k)))); onChange?.(); };
  return (
    <>
      <Field label={t('Build method (optional)')}>
        <div><SegmentedControl aria-label={t('Build method')} value={method} onValueChange={(x) => { setMethod(x); onChange?.(); }} options={[{ value: 'none', label: t('Not chosen') }, ...PRODUCTION_METHODS.map(([k, l]) => ({ value: k as string, label: t(l) }))]} /></div>
      </Field>
      <input type="hidden" name="productionMethod" value={method === 'none' ? '' : method} form={form} />
      <div role="group" aria-labelledby="se-topics">
        <span id="se-topics" className="lf-se__label">{t('Purpose (optional · pick any)')}</span>
        <div className="lf-wk__topics">{WORK_TOPICS.map(([k, l]) => <button key={k} type="button" aria-pressed={topics.includes(k)} onClick={() => toggle(k)}>{topics.includes(k) && <Check size={16} aria-hidden />}{t(l)}</button>)}</div>
        <input type="hidden" name="topics" value={topics.join(',')} form={form} />
      </div>
      <Checkbox name="designReference" form={form} defaultChecked={v.designReference} onChange={() => onChange?.()} label={t('For design reference')} />
      <p className="lf-caption lf-wk__hint">{t('Tells visitors the model isn’t finished yet.')}</p>
      <Field label={t('How it differs from the design')} helper={t('For example, parts or colors you changed while building.')}><Textarea name="designDiffNote" form={form} defaultValue={v.designDiffNote} rows={2} maxLength={CREATOR_SPACE_LIMITS.work.designDiffNote} /></Field>
    </>
  );
}

/** 한 줄: 왼쪽 제목 · 설명, 오른쪽 조절기 */
function Row({ title, help, children }: { title: string; help?: string; children: React.ReactNode }) {
  const t = useT();
  return <div className="lf-se__row"><div><div className="lf-se__rowtitle">{t(title)}</div>{help && <div className="lf-caption">{t(help)}</div>}</div><div className="lf-se__rowctl">{children}</div></div>;
}

export function WhoSelect({ name, value, label, form }: { name: string; value: string; label: string; form?: string }) {
  const t = useT();
  return <NativeSelect name={name} form={form} defaultValue={value} aria-label={t(label)}><option value="everyone">{t('Everyone')}</option><option value="followers">{t('Followers only')}</option><option value="nobody">{t('Only me')}</option></NativeSelect>;
}

/** 편집기 Showcase 탭 (S1 · SHW-07 · D1 WE02): 공개 페이지의 3D가 처음에 천천히 도는지와 그 빠르기. 폼에는 on · off · slow|medium|fast로 보낸다 */
export function RotateFields({ autoRotate, speed, form, onChange }: { autoRotate: boolean; speed: string; form?: string; onChange?: () => void }) {
  const [on, setOn] = useState(autoRotate); const [v, setV] = useState(speed); const t = useT();
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <Switch checked={on} onChange={(e) => { setOn(e.target.checked); onChange?.(); }} label={t('Turn slowly when the view opens')} />
      <input type="hidden" name="autoRotate" value={on ? 'on' : 'off'} form={form} />
      <Field label={t('Speed')}>
        <div><SegmentedControl aria-label={t('Speed')} value={v} onValueChange={(x) => { setV(x); onChange?.(); }} options={[{ value: 'slow', label: t('Slow') }, { value: 'medium', label: t('Medium') }, { value: 'fast', label: t('Fast') }]} /></div>
      </Field>
      <input type="hidden" name="rotateSpeed" value={v} form={form} />
      <p className="lf-caption">{t('Visitors can pause it any time. It stops as soon as they touch the model, and stays still for people who turned on reduced motion on their device.')}</p>
    </div>
  );
}

/** Showcase 탭: 3D 뒤의 배경 (D1 WE02) */
export function BackgroundField({ initial, form, onChange }: { initial: string; form?: string; onChange?: () => void }) {
  const [v, setV] = useState(initial); const t = useT();
  const pick = (x: string) => { setV(x); onChange?.(); };
  return (
    <div className="lf-se__bgs" role="radiogroup" aria-label={t('Background')}>
      {([['studio_light', 'Studio light'], ['studio_dark', 'Studio dark'], ['transparent', 'Transparent']] as const).map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={v === k} className="lf-se__bg" data-on={v === k || undefined} onClick={() => pick(k)}>
          <span className="lf-se__bgswatch" data-bg={k} aria-hidden />{t(l)}
        </button>
      ))}
      <input type="hidden" name="background" value={v} form={form} />
    </div>
  );
}

/** Showcase 탭 (VE05): 방문자가 3D에서 처음 보는 테두리. 폼에는 off | thin | bold로 보낸다. 방문자가 자기 기기에서 고른 것이 이긴다 */
export function EdgesField({ initial, form, onChange }: { initial: string; form?: string; onChange?: () => void }) {
  const [v, setV] = useState<EdgeMode>(isEdgeMode(initial) ? initial : 'thin'); const t = useT();
  return (
    <div className="lf-edges-field">
      <p className="lf-caption">{t('The look visitors see first in the 3D view.')}</p>
      <EdgeLevels value={v} onChange={(x) => { setV(x); onChange?.(); }} label={t('Edges for visitors')} name="edges" />
      <input type="hidden" name="edges" value={v} form={form} />
      <p className="lf-caption lf-row" style={{ gap: 6 }}><Info size={14} aria-hidden />{t('Visitors can still change it for themselves.')}</p>
      <p className="lf-caption">{t('Default: Thin. Very large models turn edges off automatically.')}</p>
    </div>
  );
}

export function PermissionFields({ p, form }: { p: ProjectPermissions; form?: string }) {
  const t = useT();
  const license = LICENSES.includes(p.license) ? LICENSES : [p.license, ...LICENSES];
  return (
    <div className="lf-stack" style={{ gap: 4 }}>
      <Row title="Who can view the 3D model"><WhoSelect name="viewModel" value={p.viewModel} label="Who can view the 3D model" form={form} /></Row>
      <Row title="Download the model file" help="The original file you uploaded, for others to open in BrickLink Studio. This is separate from who can view the model.">
        <NativeSelect name="sourceFile" form={form} defaultValue={p.sourceFile} aria-label={t('Download the model file')}><option value="not_shared">{t('Not shared')}</option><option value="everyone">{t('Anyone can download')}</option></NativeSelect>
      </Row>
      {/* SHW-10: 원본 내려받기는 막아도, 브라우저에서 보이는 3D는 완전히 막을 수 없다 */}
      <p className="lf-caption">{t('This limits who can download the original file. A 3D model that people can view in a browser can still be copied by someone determined, so only publish what you are comfortable showing.')}</p>
      <Row title="Download instructions and parts list" help="The PDF and a CSV of the parts"><Switch name="allowDownloads" form={form} defaultChecked={p.allowDownloads} aria-label={t('Allow downloads')} /></Row>
      <Row title="Others may build and show it" help="A copy built from your instructions, shown with credit"><Switch name="allowBuilds" form={form} defaultChecked={p.allowBuilds !== false} aria-label={t('Others may build and show it')} /></Row>
      <Row title="Sell instructions or parts" help="Not available yet. Uploading photos or a model never lets anyone sell them."><Tag color="neutral">{t('Off')}</Tag></Row>
      <Row title="Allow comments"><Switch name="allowComments" form={form} defaultChecked={p.allowComments} aria-label={t('Allow comments')} /></Row>
      <Row title="Allow 3D comments" help="Pins on the model"><Switch name="allow3dComments" form={form} defaultChecked={p.allow3dComments} aria-label={t('Allow 3D comments')} /></Row>
      <Row title="License" help="You keep the copyright. This tells others what they may do.">
        <NativeSelect name="license" form={form} defaultValue={p.license} aria-label={t('License')}>{license.map((l) => <option key={l} value={l}>{t(l)}</option>)}</NativeSelect>
      </Row>
    </div>
  );
}

/** 권리 확인 (13-06 · D1 WE05 "Before you publish"): 폼에 함께 저장되고, 처음 공개할 때 Publish가 이 값을 쓴다. 공개한 뒤에는 풀 수 없다 */
export function RightsCheck({ rights, published, form, onToggle }: { rights?: { at: string; via: string } | null; published?: boolean; form?: string; onToggle?: (on: boolean) => void }) {
  const t = useT();
  return (
    <div className="lf-se__rights">
      <Checkbox name="rightsConfirmed" form={form} defaultChecked={!!rights} disabled={!!rights && published} onChange={(e) => onToggle?.(e.currentTarget.checked)}
        label={`${t('I made this, or I have the right to share it and its files.')}${rights ? ` ${t(rights.via === 'litor' ? 'Confirmed {date} from Litor.' : 'Confirmed {date}.', { date: t.date(rights.at, { day: 'numeric', month: 'short', year: 'numeric' }) })}` : ''}`} />
      {rights && published && <input type="hidden" name="rightsConfirmed" form={form} value="on" />}
      {!rights && <p className="lf-caption">{t('Confirm this to publish. You only do it once per work.')}</p>}
    </div>
  );
}
