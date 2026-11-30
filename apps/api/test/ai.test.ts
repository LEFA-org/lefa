// 06-13 · 14 · 15: AI 대답 다듬기(신뢰도 · 없는 정보 지우기) · provider 고르기 · Gemini 요청과 대답 (가짜 서버 — 키 없이)
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { geminiProvider, GEMINI_LIMITS } from '../src/lib/ai/gemini';
import { aiProvider } from '../src/lib/ai/provider';
import { shouldUnselect } from '../src/lib/ai/rules';
import { decideClass, decideGroups, honest, scrub } from '../src/lib/ai/suggest';

describe('decideClass', () => {
  it('only calls something LEGO or not when sure, and ignores unknown posts', () => {
    const d = decideClass([
      { ref: 'p1', lego: true, confidence: 0.93, stage: 'finished' },
      { ref: 'p2', lego: false, confidence: 0.97, stage: 'other' },
      { ref: 'p3', lego: false, confidence: 0.55, stage: 'other' },
      { ref: 'p4', lego: true, confidence: 7, stage: 'weird' },
      { ref: 'zz', lego: true, confidence: 1, stage: 'finished' },
      { ref: 'p1', lego: false, confidence: 1, stage: 'other' },
    ], new Set(['p1', 'p2', 'p3', 'p4']));
    expect([...d]).toEqual([
      ['p1', { lego: true, confidence: 0.93, stage: 'finished' }],
      ['p2', { lego: false, confidence: 0.97, stage: 'other' }],
      ['p3', { lego: null, confidence: 0.55, stage: 'other' }],
      ['p4', { lego: true, confidence: 1, stage: 'other' }],
    ]);
    expect(shouldUnselect(d.get('p2'))).toBe(true);
    expect(shouldUnselect({ lego: false, confidence: 0.7, stage: 'other' })).toBe(false); // 레고 아님이 덜 확실하면 고른 채로
    expect(shouldUnselect(d.get('p3'))).toBe(false);
  });
});

describe('decideGroups', () => {
  const posts = [
    { ref: 'p1', caption: 'Castle gatehouse WIP #castlemoc' },
    { ref: 'p2', caption: 'Castle keep is up #castlemoc' },
    { ref: 'p3', caption: 'Medieval Castle finished! 2400 pieces #castlemoc #medieval' },
    { ref: 'p4', caption: 'Japanese street corner' },
    { ref: 'p5', caption: 'Sunday market haul' },
  ];
  it('keeps each post in one group, drops unsure groups, and keeps only what the captions say', () => {
    const { groups, ungrouped } = decideGroups([
      { refs: ['p3', 'p1', 'p2', 'p9'], title: '"Medieval Castle"', description: 'A castle with 2400 pieces. It has 5000 bricks inside. Designed by Bob.', tags: ['#CastleMOC', 'medieval', 'starwars'], confidence: 0.9, cover: 'p3', buildLog: ['p1', 'p3', 'p4'] },
      { refs: ['p2', 'p4'], title: 'Street', tags: ['street'], confidence: 0.8 },
      { refs: ['p5'], title: 'Market', tags: [], confidence: 0.3 },
    ], posts);
    expect(groups).toEqual([
      { refs: ['p1', 'p2', 'p3'], title: 'Medieval Castle', description: 'A castle with 2400 pieces.', tags: ['castlemoc', 'medieval'], cover: 'p3', buildLog: ['p1'] },
      { refs: ['p4'], title: 'Street', description: '', tags: ['street'], cover: 'p4', buildLog: [] },
    ]);
    expect(ungrouped).toEqual(['p5']); // 확실하지 않은 글은 묶지 않는다
  });
  it('falls back to the caption when the title is empty, and the latest post when the cover is unknown', () => {
    const { groups } = decideGroups([{ refs: ['p4'], title: '  ', tags: [], confidence: 0.7, cover: 'p1' }], posts);
    expect(groups[0]).toMatchObject({ title: 'Japanese street corner', cover: 'p4' });
  });
  it('honest() removes invented numbers, designers and licences', () => {
    expect(honest('Built over 6 weeks. About 900 parts. © Lego Group. Licensed under CC.', 'six weeks… really 6 of them')).toBe('Built over 6 weeks.');
  });
  it('scrub() removes other people’s accounts and links before sending', () => {
    expect(scrub('Thanks @brick.fan for the idea! https://example.com/x #moc')).toBe('Thanks @someone for the idea!  #moc');
  });
});

describe('aiProvider', () => {
  it('is off unless asked, and Gemini needs a key', () => {
    expect(aiProvider({})).toBeNull();
    expect(aiProvider({ AI_PROVIDER: 'none' })).toBeNull();
    expect(aiProvider({ AI_PROVIDER: 'gemini' })).toBeNull();
    expect(aiProvider({ AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'k' })?.name).toBe('gemini');
    expect(aiProvider({ AI_PROVIDER: 'fake' })?.name).toBe('fake');
  });
});

describe('Gemini adapter (fake server)', () => {
  let server: Server; let base = '';
  const seen: { path: string; key: string | undefined; body: { systemInstruction: { parts: { text: string }[] }; contents: { parts: Record<string, unknown>[] }[]; generationConfig: Record<string, unknown> } }[] = [];
  let reply: (n: number) => [number, unknown, Record<string, string>?] = () => [200, {}];
  beforeAll(async () => {
    server = createServer(async (req: IncomingMessage, res) => {
      let raw = ''; for await (const c of req) raw += c;
      seen.push({ path: req.url ?? '', key: req.headers['x-goog-api-key'] as string | undefined, body: JSON.parse(raw) });
      const [status, body, headers] = reply(seen.length);
      res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());
  const answer = (obj: unknown) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] }, finishReason: 'STOP' }] });
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

  it('asks for JSON with a schema, sends the key in a header and photos inline, in batches', async () => {
    seen.length = 0;
    reply = () => [200, answer({ posts: [{ ref: 'p1', lego: true, confidence: 0.9, stage: 'finished' }] })];
    const g = geminiProvider({ key: 'test-key', model: 'gemini-test', base });
    const posts = Array.from({ length: GEMINI_LIMITS.classifyBatch + 1 }, (_, i) => ({ ref: `p${i + 1}`, caption: `post ${i}`, date: '2023-09-02T10:00:00.000Z', image: i === 0 ? { mime: 'image/jpeg', data: jpeg } : i === 1 ? { mime: 'image/gif', data: jpeg } : null }));
    const out = await g.classify(posts);
    expect(seen).toHaveLength(2); // 25 + 1
    expect(out).toHaveLength(2);
    const first = seen[0]!;
    expect(first.path).toBe('/v1beta/models/gemini-test:generateContent');
    expect(first.key).toBe('test-key');
    expect(first.body.generationConfig).toMatchObject({ responseMimeType: 'application/json', responseSchema: { type: 'OBJECT' } });
    expect(first.body.systemInstruction.parts[0]!.text).toMatch(/Never invent piece counts/);
    const parts = first.body.contents[0]!.parts;
    expect(parts.filter((p) => p.inlineData)).toEqual([{ inlineData: { mimeType: 'image/jpeg', data: jpeg.toString('base64') } }]); // GIF는 보내지 않는다
    expect(parts[1]).toEqual({ text: '[p1] posted 2023-09-02\npost 0' });
  });

  it('organize leaves photos out for big imports', async () => {
    seen.length = 0;
    reply = () => [200, answer({ groups: [{ refs: ['p1'], title: 'A', tags: [], confidence: 0.9 }] })];
    const g = geminiProvider({ key: 'k', base });
    const posts = Array.from({ length: GEMINI_LIMITS.organizePhotos + 1 }, (_, i) => ({ ref: `p${i + 1}`, caption: 'x', date: null, image: { mime: 'image/jpeg', data: jpeg } }));
    expect(await g.organize(posts)).toHaveLength(1);
    expect(seen[0]!.path).toBe('/v1beta/models/gemini-flash-lite-latest:generateContent');
    expect(seen[0]!.body.contents[0]!.parts.some((p) => p.inlineData)).toBe(false);
  });

  it('waits and retries once when busy, then reports errors and empty answers', async () => {
    seen.length = 0;
    reply = (n) => (n === 1 ? [429, { error: { message: 'slow down' } }, { 'retry-after': '0' }] : [200, answer({ posts: [] })]);
    const g = geminiProvider({ key: 'k', base });
    await expect(g.classify([{ ref: 'p1', caption: 'x', date: null, image: null }])).resolves.toEqual([]);
    expect(seen).toHaveLength(2);
    reply = () => [400, { error: { message: 'API key not valid' } }];
    await expect(g.classify([{ ref: 'p1', caption: 'x', date: null, image: null }])).rejects.toThrow('Gemini 400: API key not valid');
    reply = () => [200, { candidates: [{ finishReason: 'SAFETY' }] }];
    await expect(g.organize([{ ref: 'p1', caption: 'x', date: null, image: null }])).rejects.toThrow(/no answer \(SAFETY\)/);
  });
});
