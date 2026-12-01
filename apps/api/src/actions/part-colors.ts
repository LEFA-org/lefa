// Choose a Color (09-06): 색을 정할 수 없는 BOM 줄에 내가 고른 색. 내 것만 저장하고 원본 모델 · BOM은 건드리지 않는다
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { bomColorChoices } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { catalog } from '@api/lib/parts/catalog';
import { colourIssue, EDGE_COLOUR, MAIN_COLOUR } from '@api/lib/parts/colour-choice';
import { bom } from '@api/lib/queries/project';
import { revisionAccess } from '@api/lib/queries/revisions';

export type ColourState = { ok?: boolean; error?: string; message?: string } | undefined;

/** chosen이 null이면 고른 것을 지운다 — 그 줄은 처음 상태로 돌아간다 */
export async function chooseColour(revisionId: string, part: string, color: number, chosen: number | null): Promise<ColourState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const acc = await revisionAccess(v.id, revisionId); if (!acc?.canParts) return { error: 'The parts list isn’t shared.' };
  const designation = String(part).toLowerCase();
  if (!Number.isInteger(color)) return { error: 'That line is gone.' };
  if (chosen === null) {
    await db.delete(bomColorChoices).where(and(eq(bomColorChoices.userId, v.id), eq(bomColorChoices.revisionId, revisionId), eq(bomColorChoices.part, designation), eq(bomColorChoices.color, color)));
    revalidatePath(`/projects/${acc.projectId}`);
    return { ok: true, message: 'Colour choice cleared.' };
  }
  const [parts, cat] = await Promise.all([bom(revisionId), catalog()]);
  if (!parts) return { error: 'The parts list isn’t ready.' };
  const line = parts.lines.find((l) => l.designation.toLowerCase() === designation && l.color.code === color);
  if (!line) return { error: 'That line is gone.' };
  // 색을 정해야 하는 줄만 — 이미 색이 분명한 줄을 바꾸게 두면 BOM과 다른 모델을 사게 된다
  if (!colourIssue(line.color.code, line.color.name, cat)) return { error: 'This line already has a colour.' };
  if (!Number.isInteger(chosen) || chosen === MAIN_COLOUR || chosen === EDGE_COLOUR || !cat.colors[String(chosen)]) return { error: 'Pick a real colour.' };
  await db.insert(bomColorChoices).values({ userId: v.id, revisionId, part: designation, color, chosenColor: chosen })
    .onConflictDoUpdate({ target: [bomColorChoices.userId, bomColorChoices.revisionId, bomColorChoices.part, bomColorChoices.color], set: { chosenColor: chosen, updatedAt: new Date() } });
  revalidatePath(`/projects/${acc.projectId}`);
  return { ok: true, message: `Using ${cat.colors[String(chosen)]![0]} for ${line.name}.` };
}
