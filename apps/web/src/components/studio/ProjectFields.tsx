'use client';
import type { ProjectPermissions } from '@lefa/db';
import { Field, Input, NativeSelect, Textarea } from 'ultima-ds';

export const CATEGORIES = ['Architecture', 'Castle', 'Creatures', 'Games', 'Mecha', 'Space', 'Town', 'Trains', 'Vehicles', 'Other'];

export function ProjectFields({ v }: { v?: { title: string; description: string; category: string; tags: string[]; kind: string } }) {
  return (
    <>
      <Field label="Title" required><Input name="title" defaultValue={v?.title} maxLength={120} required autoFocus={!v} /></Field>
      <Field label="Description" helper="What is it, how big, what was hard? Shown on the project page."><Textarea name="description" defaultValue={v?.description} rows={5} /></Field>
      <div className="lf-two-col" style={{ gap: 16 }}>
        <Field label="Category"><NativeSelect name="category" defaultValue={v?.category ?? ''}><option value="">Choose…</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</NativeSelect></Field>
        <Field label="Type" helper="Buildable projects show a parts list and step-by-step instructions."><NativeSelect name="kind" defaultValue={v?.kind ?? 'showcase'}><option value="showcase">Showcase</option><option value="buildable">Buildable</option></NativeSelect></Field>
      </div>
      <Field label="Tags" helper="Separate with commas, up to 12."><Input name="tags" defaultValue={v?.tags.join(', ')} placeholder="space, classic-space, moc" /></Field>
    </>
  );
}

export function PermissionFields({ p }: { p: ProjectPermissions }) {
  const who = (name: string, value: string) => (
    <NativeSelect name={name} defaultValue={value}><option value="everyone">Everyone</option><option value="followers">Followers only</option><option value="nobody">Only me</option></NativeSelect>
  );
  return (
    <>
      <div className="lf-two-col" style={{ gap: 16 }}>
        <Field label="Who can view the 3D model">{who('viewModel', p.viewModel)}</Field>
        <Field label="Who can see the parts list" helper="If hidden, the model still shows but part names and numbers don’t.">{who('viewParts', p.viewParts)}</Field>
      </div>
      <label className="lf-check"><input type="checkbox" name="allowComments" defaultChecked={p.allowComments} /> Allow comments</label>
      <label className="lf-check"><input type="checkbox" name="allow3dComments" defaultChecked={p.allow3dComments} /> Allow comments pinned to parts in 3D</label>
      <label className="lf-check"><input type="checkbox" name="allowDownloads" defaultChecked={p.allowDownloads} /> Allow downloading the parts list</label>
      <p className="lf-caption">Your original model file is never shared. People see the converted 3D model only.</p>
      <Field label="License"><Input name="license" defaultValue={p.license} placeholder="All rights reserved" /></Field>
    </>
  );
}
