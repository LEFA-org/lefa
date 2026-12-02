// 사용자가 BOM 줄마다 고른 색 (09-06) — 읽기. 쓰기는 actions/part-colors.ts
import { and, eq } from 'drizzle-orm';
import { bomColorChoices } from '@lefa/db';
import { db } from '../db';
import { catalog } from '../parts/catalog';
import { colourIssue, lineKey, palette, type ColourIssue, type PaletteColour } from '../parts/colour-choice';
import type { BomLine } from './project';

/** 이 사람이 이 버전에서 고른 색: 줄 키(부품:원래 색) → 고른 LDraw 색 */
export async function choicesOf(userId: string, revisionId: string): Promise<Map<string, number>> {
  const rows = await db.select().from(bomColorChoices).where(and(eq(bomColorChoices.userId, userId), eq(bomColorChoices.revisionId, revisionId)));
  return new Map(rows.map((r) => [lineKey(r.part, r.color), r.chosenColor]));
}

/** BOM 줄마다 색을 정해야 하는 이유 (카탈로그 기준) */
export async function issuesOf(lines: BomLine[]): Promise<Map<string, ColourIssue | null>> {
  const cat = await catalog();
  return new Map(lines.map((l) => [lineKey(l.designation, l.color.code), colourIssue(l.color.code, l.color.name, cat)]));
}

export type ColourPanel = {
  /** 색 결정이 필요하거나 이미 고른 줄만. 키는 줄 키 */
  lines: Record<string, { issue: ColourIssue | null; chosen: { code: number; name: string; rgb: string } | null }>;
  palette: PaletteColour[];
};

/** Parts 탭의 색 고르기 — 로그인한 사람에게만. 고를 줄이 없고 고른 것도 없으면 null */
export async function colourPanel(viewerId: string | null, revisionId: string, lines: BomLine[]): Promise<ColourPanel | null> {
  if (!viewerId) return null;
  const [cat, chosen, issues] = await Promise.all([catalog(), choicesOf(viewerId, revisionId), issuesOf(lines)]);
  const out: ColourPanel['lines'] = {};
  for (const l of lines) {
    const k = lineKey(l.designation, l.color.code); const issue = issues.get(k) ?? null; const c = chosen.get(k);
    if (!issue && c === undefined) continue;
    out[k] = { issue, chosen: c === undefined ? null : { code: c, name: cat.colors[String(c)]?.[0] ?? `Colour ${c}`, rgb: cat.colors[String(c)]?.[1] ?? '#888888' } };
  }
  return Object.keys(out).length ? { lines: out, palette: palette(cat) } : null;
}
