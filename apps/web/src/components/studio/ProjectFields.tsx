import type { ProjectPermissions } from '@lefa/db';
import { useState } from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { Checkbox, Field, Input, NativeSelect, SegmentedControl, Switch, Tag, TagInput, Textarea } from 'ultima-ds';
import { useT } from '@/lib/i18n';

export { CATEGORIES } from '@api/lib/categories';
import { CATEGORIES } from '@api/lib/categories';
import { suggestTags } from '@api/lib/default-tags';
export const LICENSES = ['All rights reserved', 'CC BY 4.0', 'CC BY-SA 4.0', 'CC BY-NC 4.0', 'CC BY-NC-SA 4.0', 'CC0 (public domain)'];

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
      <Field label={t('Project type')} helper={t('Buildable projects show a parts list and step-by-step instructions.')}>
        <div><SegmentedControl aria-label={t('Project type')} value={kind} onValueChange={(v) => { setKind(v); onChange?.(); }} options={[{ value: 'showcase', label: t('Showcase') }, { value: 'buildable', label: t('Buildable') }]} /></div>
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
      <p className="lf-caption" style={{ margin: '0 0 6px' }}>{ok ? t('Others see this project as Buildable.') : t('Until both are here, others see it as a Showcase.')}</p>
      <ul className="lf-stack" style={{ gap: 6, margin: 0, padding: 0, listStyle: 'none' }}>
        {item(ready.parts, '3D model with a parts list', 'upload a model in Model versions and make it the current version')}
        {item(guide, 'Instructions or build steps', ready.draftInstructions ? 'your PDF shows once you publish changes' : 'add an instructions PDF, or upload a model that has steps')}
      </ul>
    </div>
  );
}

export function ProjectFields({ v, form, onChange }: { v?: { title: string; description: string; category: string; tags: string[]; kind: string }; form?: string; onChange?: () => void }) {
  const t = useT(); const [cat, setCat] = useState(v?.category ?? '');
  return (
    <>
      <Field label={t('Title')} required><Input name="title" form={form} defaultValue={v?.title} maxLength={120} required autoFocus={!v} /></Field>
      <Field label={t('Description')} helper={t('What is it, how big, what was hard? Shown on the project page.')}><Textarea name="description" form={form} defaultValue={v?.description} rows={4} /></Field>
      <div className="lf-two-col" style={{ gap: 16 }}>
        <Field label={t('Category')}><NativeSelect name="category" form={form} defaultValue={v?.category ?? ''} onChange={(e) => setCat(e.target.value)}><option value="">{t('Choose…')}</option>{CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</NativeSelect></Field>
        <TagsField initial={v?.tags ?? []} form={form} onChange={onChange} category={cat} />
      </div>
      {!v && <KindField initial="showcase" form={form} />}
    </>
  );
}

/** 한 줄: 왼쪽 제목 · 설명, 오른쪽 조절기 */
function Row({ title, help, children }: { title: string; help?: string; children: React.ReactNode }) {
  const t = useT();
  return <div className="lf-se__row"><div><div className="lf-se__rowtitle">{t(title)}</div>{help && <div className="lf-caption">{t(help)}</div>}</div><div className="lf-se__rowctl">{children}</div></div>;
}

function WhoSelect({ name, value, label, form }: { name: string; value: string; label: string; form?: string }) {
  const t = useT();
  return <NativeSelect name={name} form={form} defaultValue={value} aria-label={t(label)}><option value="everyone">{t('Everyone')}</option><option value="followers">{t('Followers only')}</option><option value="nobody">{t('Only me')}</option></NativeSelect>;
}

/** 편집기의 Parts 탭: 쇼케이스 / 조립 가능과 부품 목록을 누가 보는지 */
export function PartsFields({ p, kind, form, onChange, ready }: { p: ProjectPermissions; kind: string; form?: string; onChange?: () => void; ready?: BuildableReadiness }) {
  return (
    <div className="lf-stack" style={{ gap: 4 }}>
      <KindField initial={kind} form={form} onChange={onChange} ready={ready} />
      <Row title="Who can see the parts list" help="If hidden, the model still shows but part names and numbers don’t."><WhoSelect name="viewParts" value={p.viewParts} label="Who can see the parts list" form={form} /></Row>
    </div>
  );
}

/** 편집기의 Showcase 탭 (S1 · SHW-07): 공개 페이지의 3D가 처음에 천천히 도는지 · 기본 시점. 돌기는 폼에 on · off로 보낸다 */
export function ShowcaseFields({ autoRotate, savedView, form, onChange }: { autoRotate: boolean; savedView: boolean; form?: string; onChange?: () => void }) {
  const [on, setOn] = useState(autoRotate); const t = useT();
  return (
    <div className="lf-stack" style={{ gap: 4 }}>
      <Row title="Rotate slowly" help="On the project page the model turns until someone touches it. Visitors can always pause it, and it stays still for people who ask their device for less motion.">
        <Switch checked={on} onChange={(e) => { setOn(e.target.checked); onChange?.(); }} aria-label={t('Rotate slowly')} />
        <input type="hidden" name="autoRotate" value={on ? 'on' : 'off'} form={form} />
      </Row>
      <Row title="Default view" help="Turn the model below and press Set as default view. Each version keeps its own.">
        <Tag color={savedView ? 'success' : 'neutral'}>{t(savedView ? 'Saved' : 'Automatic')}</Tag>
      </Row>
    </div>
  );
}

export function PermissionFields({ p, form, onChange, rights, published }: { p: ProjectPermissions; form?: string; onChange?: () => void; rights?: { at: string; via: string } | null; published?: boolean }) {
  const t = useT();
  const license = LICENSES.includes(p.license) ? LICENSES : [p.license, ...LICENSES];
  return (
    <div className="lf-stack" style={{ gap: 4 }}>
      <Row title="Who can view the 3D model"><WhoSelect name="viewModel" value={p.viewModel} label="Who can view the 3D model" form={form} /></Row>
      <Row title="Download the model file" help="The original file you uploaded, for others to open in Studio or Litor. Separate from viewing it.">
        <NativeSelect name="sourceFile" form={form} defaultValue={p.sourceFile} aria-label={t('Download the model file')}><option value="not_shared">{t('Not shared')}</option><option value="everyone">{t('Anyone can download')}</option></NativeSelect>
      </Row>
      <Row title="Download instructions and parts list" help="The PDF and a CSV of the parts"><Switch name="allowDownloads" form={form} defaultChecked={p.allowDownloads} aria-label={t('Allow downloads')} /></Row>
      <Row title="Others may build and show it" help="A copy built from your instructions, shown with credit"><Switch name="allowBuilds" form={form} defaultChecked={p.allowBuilds !== false} aria-label={t('Others may build and show it')} /></Row>
      <Row title="Sell instructions or parts" help="Not available yet. Uploading photos or a model never lets anyone sell them."><Tag color="neutral">{t('Off')}</Tag></Row>
      <Row title="Allow comments"><Switch name="allowComments" form={form} defaultChecked={p.allowComments} aria-label={t('Allow comments')} /></Row>
      <Row title="Allow 3D comments" help="Pins on the model"><Switch name="allow3dComments" form={form} defaultChecked={p.allow3dComments} aria-label={t('Allow 3D comments')} /></Row>
      <Row title="License" help="You keep the copyright. This tells others what they may do.">
        <NativeSelect name="license" form={form} defaultValue={p.license} aria-label={t('License')}>{license.map((l) => <option key={l} value={l}>{t(l)}</option>)}</NativeSelect>
      </Row>
      <div className="lf-se__rights">
        <Checkbox name="rightsConfirmed" form={form} defaultChecked={!!rights} disabled={!!rights && published} onChange={onChange}
          label={`${t('I made this, or I have the right to share it and these files.')} ${rights ? t(rights.via === 'litor' ? 'Confirmed {date} from Litor.' : 'Confirmed {date}.', { date: t.date(rights.at, { day: 'numeric', month: 'short', year: 'numeric' }) }) : t('Needed before you publish.')}`} />
        {rights && published && <input type="hidden" name="rightsConfirmed" form={form} value="on" />}
      </div>
    </div>
  );
}
