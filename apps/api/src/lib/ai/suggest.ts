// AI 제안 작업 (워커): 고르기 — 레고가 아닌 글 표시(06-13) · 묶기 — 같은 작품 묶음과 제목 · 설명 · 태그 · 역할(06-14 · 15).
// 사용자가 고른 글만 보낸다. provider의 대답은 여기서 다듬는다: 확실하지 않으면 판단하지 않고, 확실하지 않은 묶음은 만들지 않고,
// 글에 없는 숫자 · 제작자 · 저작권 이야기는 지운다. AI가 실패해도 손으로 하는 흐름은 그대로다. 워커도 이 파일을 쓰므로 상대 경로만 쓴다
import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { importGroups, importItems, importJobs, type ImportAiState, type ImportItemAi } from '@lefa/db';
import { db } from '../db';
import { firstLine, hashtags } from '../import/group';
import { readBuffer } from '../storage';
import { aiProvider, type AiPost, type AiProvider, type RawClass, type RawGroup } from './provider';
import { AI_RULES } from './rules';

export { AI_RULES, shouldUnselect } from './rules';

/** 보내기 전에 본문에서 다른 사람 계정 · 주소를 뺀다 */
export const scrub = (s: string) => s.replace(/@[\w.]{1,30}/g, '@someone').replace(/https?:\/\/\S+/g, '').trim().slice(0, 1500);
const clamp = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/** 레고인지: 확신이 sure 아래면 null(확실하지 않음). 모르는 ref는 버린다 */
export function decideClass(raw: RawClass[], refs: Set<string>): Map<string, ImportItemAi> {
  const out = new Map<string, ImportItemAi>();
  for (const r of raw) {
    if (!refs.has(r.ref) || out.has(r.ref)) continue;
    const confidence = clamp(r.confidence);
    const stage = (['finished', 'wip', 'other'] as const).find((s) => s === r.stage) ?? 'other';
    out.set(r.ref, { lego: confidence >= AI_RULES.sure ? !!r.lego : null, confidence: Math.round(confidence * 100) / 100, stage });
  }
  return out;
}

export type CleanGroup = { refs: string[]; title: string; description: string; tags: string[]; cover: string; buildLog: string[] };

/** 묶음 다듬기: 한 글은 한 묶음에만, 확신이 낮은 묶음은 풀고, 제목 · 태그 · 설명은 글에 있는 것만 */
export function decideGroups(raw: RawGroup[], posts: Pick<AiPost, 'ref' | 'caption'>[]): { groups: CleanGroup[]; ungrouped: string[] } {
  const byRef = new Map(posts.map((p) => [p.ref, p]));
  const order = new Map(posts.map((p, i) => [p.ref, i]));
  const used = new Set<string>(); const groups: CleanGroup[] = [];
  for (const g of raw) {
    if (clamp(g.confidence) < AI_RULES.groupSure) continue;
    const refs = [...new Set((g.refs ?? []).filter((r) => byRef.has(r) && !used.has(r)))].sort((a, b) => order.get(a)! - order.get(b)!);
    if (!refs.length) continue;
    refs.forEach((r) => used.add(r));
    const text = refs.map((r) => byRef.get(r)!.caption).join('\n');
    const lower = text.toLowerCase();
    const words = new Set([...hashtags(text), ...lower.split(/[^\p{L}\p{N}-]+/u).filter(Boolean)]);
    const cover = refs.includes(g.cover ?? '') ? g.cover! : refs.at(-1)!;
    const title = (g.title ?? '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || firstLine(byRef.get(cover)!.caption).slice(0, 80) || 'Untitled creation';
    const tags = [...new Set((g.tags ?? []).map((t) => t.toLowerCase().replace(/^#/, '').replace(/[^a-z0-9-]/g, '')).filter((t) => t && (words.has(t) || lower.includes(t))))].slice(0, 5);
    groups.push({ refs, title, description: honest(g.description ?? '', text), tags, cover, buildLog: (g.buildLog ?? []).filter((r) => refs.includes(r) && r !== cover) });
  }
  return { groups, ungrouped: posts.map((p) => p.ref).filter((r) => !used.has(r)) };
}

/** 설명에서 글에 없는 숫자(부품 수 · 날짜)가 들어간 문장, 제작자 · 저작권 문장을 뺀다 */
export function honest(description: string, source: string): string {
  const nums = new Set(source.match(/\d+/g) ?? []);
  return description.split(/(?<=[.!?])\s+/).filter((s) => s.trim() && !/\b(designed by|designer|copyright|licen[cs]ed?|all rights)\b|©/i.test(s) && (s.match(/\d+/g) ?? []).every((n) => nums.has(n)))
    .join(' ').replace(/\s+/g, ' ').trim().slice(0, 300);
}

type Item = typeof importItems.$inferSelect;
async function toPosts(items: Item[]): Promise<{ posts: AiPost[]; byRef: Map<string, Item> }> {
  const posts: AiPost[] = []; const byRef = new Map<string, Item>();
  for (const [i, it] of items.entries()) {
    const ref = `p${i + 1}`; byRef.set(ref, it);
    const m = it.media.find((x) => x.mime.startsWith('image/') && x.bytes <= AI_RULES.imageBytes);
    const data = m ? await readBuffer(m.key).catch(() => null) : null;
    posts.push({ ref, caption: scrub(it.caption), date: it.takenAt?.toISOString() ?? null, image: m && data ? { mime: m.mime, data } : null });
  }
  return { posts, byRef };
}

async function setAi(jobId: string, ai: ImportAiState) {
  await db.update(importJobs).set({ stats: sql`${importJobs.stats} || ${JSON.stringify({ ai })}::jsonb`, updatedAt: new Date() }).where(eq(importJobs.id, jobId));
}

/** 워커: AI에 묻고 결과를 남긴다. 실패하면 상태만 failed — 가져오기 자체는 멈추지 않는다 */
export async function runAiSuggestions(jobId: string, step: 'classify' | 'organize', ids: string[] = [], provider: AiProvider | null = aiProvider()): Promise<void> {
  const at = () => new Date().toISOString();
  try {
    if (!provider) throw new Error('AI suggestions aren’t set up.');
    const where = step === 'classify'
      ? and(eq(importItems.jobId, jobId), eq(importItems.status, 'ok'), inArray(importItems.id, ids.length ? ids : ['00000000-0000-0000-0000-000000000000']))
      : and(eq(importItems.jobId, jobId), eq(importItems.status, 'ok'), eq(importItems.selected, true));
    const items = await db.select().from(importItems).where(where).orderBy(asc(importItems.takenAt), asc(importItems.position)).limit(AI_RULES.maxPosts);
    if (!items.length) throw new Error('Select some posts first.');
    const { posts, byRef } = await toPosts(items);
    if (step === 'classify') {
      const decided = decideClass(await provider.classify(posts), new Set(byRef.keys()));
      for (const [ref, it] of byRef) await db.update(importItems).set({ ai: decided.get(ref) ?? { lego: null, confidence: 0, stage: 'other' } }).where(eq(importItems.id, it.id));
      await setAi(jobId, { step, status: 'done', at: at(), unsure: [...byRef.keys()].filter((r) => (decided.get(r)?.lego ?? null) === null).length });
      return;
    }
    const { groups, ungrouped } = decideGroups(await provider.organize(posts), posts);
    // 표지는 역할이 아니라 묶음의 coverKey, 나머지는 게시물 (폴더째 올린 사진은 글이 없어서 갤러리 사진)
    const [{ source } = { source: 'instagram' }] = await db.select({ source: importJobs.source }).from(importJobs).where(eq(importJobs.id, jobId));
    const plain = source === 'files' ? 'gallery' as const : 'post' as const;
    await db.transaction(async (tx) => {
      // 지금 묶음(아직 만들지 않은 것)을 AI 묶음으로 바꾼다
      await tx.delete(importGroups).where(and(eq(importGroups.jobId, jobId), eq(importGroups.status, 'pending')));
      await tx.update(importItems).set({ groupId: null, role: 'gallery' }).where(and(eq(importItems.jobId, jobId), eq(importItems.status, 'ok')));
      for (const [position, g] of groups.entries()) {
        const id = randomUUID();
        await tx.insert(importGroups).values({ id, jobId, title: g.title, description: g.description, tags: g.tags, position, suggested: true, ai: true, mode: 'project', coverKey: byRef.get(g.cover)!.media[0]?.key ?? null });
        for (const r of g.refs) await tx.update(importItems).set({ groupId: id, role: g.buildLog.includes(r) && r !== g.cover ? 'build_log' : plain }).where(eq(importItems.id, byRef.get(r)!.id));
      }
    });
    await setAi(jobId, { step, status: 'done', at: at(), groups: groups.length, grouped: posts.length - ungrouped.length, unsure: ungrouped.length });
  } catch (e) {
    await setAi(jobId, { step, status: 'failed', at: at(), error: (e as Error).message.slice(0, 200) });
  }
}
