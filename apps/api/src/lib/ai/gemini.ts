// Google Gemini (generateContent, JSON 스키마로 대답받기). 키 · 모델 · 주소는 환경 변수
// GEMINI_API_KEY · GEMINI_MODEL(기본 gemini-flash-lite-latest) · GEMINI_API_BASE(테스트용 가짜 서버)
import type { AiPost, AiProvider, RawClass, RawGroup } from './provider';

const SYSTEM = `You help LEGO builders move their own posts into Lefa, a site for LEGO creations.
Only describe what the captions and photos show. Never invent piece counts, set numbers, designers, licences or dates.
Keep the builder's own words; do not translate. Answer only with JSON that matches the schema.`;

const CLASSIFY = `For each post, decide if it shows a LEGO (or compatible brick) build.
lego: true for a LEGO build, false for everything else (food, pets, holidays, people, other hobbies).
confidence: 0 to 1, how sure you are. Use below 0.6 when unsure.
stage: "finished" for a finished build, "wip" for work in progress, "other" if not a build.`;

const ORGANIZE = `Group the posts that show the same LEGO creation. Posts about different creations must stay in different groups.
Leave a post out of every group if you are not sure where it belongs.
For each group give: refs, a short title from the captions (max 60 characters), a description of one or two sentences using only facts from the captions,
up to 5 tags taken from words or hashtags in the captions, cover (the ref of the best finished photo), buildLog (refs of work-in-progress posts),
and confidence from 0 to 1 that these posts are the same creation.`;

type Schema = Record<string, unknown>;
const S = (type: string, extra: Schema = {}) => ({ type, ...extra });
const CLASS_SCHEMA = S('OBJECT', { properties: { posts: S('ARRAY', { items: S('OBJECT', { properties: { ref: S('STRING'), lego: S('BOOLEAN'), confidence: S('NUMBER'), stage: S('STRING', { enum: ['finished', 'wip', 'other'] }) }, required: ['ref', 'lego', 'confidence', 'stage'] }) }) }, required: ['posts'] });
const GROUP_SCHEMA = S('OBJECT', { properties: { groups: S('ARRAY', { items: S('OBJECT', { properties: { refs: S('ARRAY', { items: S('STRING') }), title: S('STRING'), description: S('STRING'), tags: S('ARRAY', { items: S('STRING') }), cover: S('STRING'), buildLog: S('ARRAY', { items: S('STRING') }), confidence: S('NUMBER') }, required: ['refs', 'title', 'tags', 'confidence'] }) }) }, required: ['groups'] });

/** 사진은 Gemini가 읽는 형식만 (GIF · 동영상은 글만) */
const IMAGE_MIME = /^image\/(jpeg|png|webp|heic|heif)$/;
/** 한 번에 보내는 양 — 요청 하나에 사진까지 20MB를 넘지 않게 */
export const GEMINI_LIMITS = { classifyBatch: 25, organizePhotos: 40, requestBytes: 15 * 1024 * 1024 };

function parts(posts: AiPost[], withImages: boolean) {
  const out: Record<string, unknown>[] = []; let bytes = 0;
  for (const p of posts) {
    out.push({ text: `[${p.ref}]${p.date ? ` posted ${p.date.slice(0, 10)}` : ''}\n${p.caption || '(no caption)'}` });
    if (withImages && p.image && IMAGE_MIME.test(p.image.mime) && bytes + p.image.data.length < GEMINI_LIMITS.requestBytes) {
      bytes += p.image.data.length;
      out.push({ inlineData: { mimeType: p.image.mime, data: p.image.data.toString('base64') } });
    }
  }
  return out;
}

export function geminiProvider(o: { key: string; model?: string; base?: string }): AiProvider {
  const model = o.model || 'gemini-flash-lite-latest';
  const base = (o.base || 'https://generativelanguage.googleapis.com').replace(/\/$/, '');
  async function ask<T>(task: string, body: Record<string, unknown>[], schema: Schema): Promise<T> {
    const req = JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: task }, ...body] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.2 },
    });
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': o.key }, body: req, signal: AbortSignal.timeout(90_000),
      });
      // 붐빌 때(429 · 503)는 한 번만 잠깐 기다렸다 다시
      if ((res.status === 429 || res.status === 503) && attempt === 0) { await new Promise((r) => setTimeout(r, Number(res.headers.get('retry-after')) * 1000 || 2000)); continue; }
      const json = await res.json().catch(() => null) as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; error?: { message?: string } } | null;
      if (!res.ok) throw new Error(`Gemini ${res.status}: ${json?.error?.message ?? res.statusText}`);
      const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      if (!text) throw new Error(`Gemini gave no answer (${json?.candidates?.[0]?.finishReason ?? 'blocked'}).`);
      return JSON.parse(text) as T;
    }
  }
  return {
    name: 'gemini',
    async classify(posts) {
      const out: RawClass[] = [];
      for (let i = 0; i < posts.length; i += GEMINI_LIMITS.classifyBatch) {
        const r = await ask<{ posts?: RawClass[] }>(CLASSIFY, parts(posts.slice(i, i + GEMINI_LIMITS.classifyBatch), true), CLASS_SCHEMA);
        out.push(...(r.posts ?? []));
      }
      return out;
    },
    async organize(posts) {
      const r = await ask<{ groups?: RawGroup[] }>(ORGANIZE, parts(posts, posts.length <= GEMINI_LIMITS.organizePhotos), GROUP_SCHEMA);
      return r.groups ?? [];
    },
  };
}
