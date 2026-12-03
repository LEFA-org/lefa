// 가져온 게시물을 작품별로 묶자고 제안한다 (규칙 기반 — AI 없이도 늘 돈다). 최종 결정은 사용자가 한다
export type GroupInput = { id: string; caption: string; takenAt: Date | string | null; folder?: string | null; photos?: number };
export type Role = 'cover' | 'gallery' | 'build_log';
export type Suggestion = { title: string; category: string; tags: string[]; items: { id: string; role: Role }[] };

// 레고 게시물이면 거의 다 붙는 태그 — 작품을 가르는 데 쓸 수 없다
const GENERIC = new Set(['lego', 'legos', 'moc', 'mocs', 'afol', 'legomoc', 'legomocs', 'brick', 'bricks', 'legobrick', 'legobricks', 'legocreator', 'legophotography', 'legostagram',
  'instalego', 'legobuild', 'legobuilding', 'legofan', 'legofans', 'toy', 'toys', 'legogram', 'legoart', 'legocommunity', 'legoideas', 'legolove', 'legomania', 'bricksonthegram',
  'legoworld', 'legolife', 'legoporn', 'ilovelego', 'legocity', 'legotechnic', 'technic', 'minifig', 'minifigs', 'minifigure', 'minifigures', 'wip', 'build', 'building', 'new', 'today']);
const STOP = new Set(['this', 'that', 'with', 'from', 'have', 'here', 'what', 'just', 'some', 'more', 'into', 'about', 'there', 'their', 'they', 'were', 'been', 'will', 'your', 'finally',
  'after', 'still', 'work', 'progress', 'part', 'update', 'first', 'last', 'week', 'today', 'built', 'made', 'make', 'build', 'building', 'lego', 'moc', 'done', 'really', 'very']);
const WIP = /\b(wip|work in progress|in progress|progress|building|update|part \d+|day \d+|stage \d+|sneak peek|teaser|preview)\b/i;
const CATEGORY: [RegExp, string][] = [
  [/castle|knight|medieval|fortress|keep\b/i, 'Castle'], [/space|spaceship|rocket|starship|astronaut|planet|galaxy/i, 'Space'],
  [/mech|mecha|robot|exosuit|gundam/i, 'Mecha'], [/car\b|cars\b|truck|vehicle|train|railway|bike|motorcycle|plane|aircraft|ship\b|boat/i, 'Vehicles'],
  [/dragon|animal|creature|bird|dinosaur|beast|elephant|insect|spider/i, 'Creatures'], [/street|house|building|modular|city|architecture|tower|temple|bridge|shop/i, 'Architecture'],
  [/game|arcade|chess|pinball|board game/i, 'Games'],
  // 아래는 위에서 안 잡힌 글만 (technic은 거의 모든 글에 나오므로 맨 뒤)
  [/star wars|marvel|batman|harry potter|anime|pokemon|superhero|mario|zelda|movie/i, 'Pop culture'], [/wizard|fantasy|magic|elf|fairy|dungeon/i, 'Fantasy'],
  [/diorama|vignette|landscape/i, 'Dioramas'], [/flower|plant|garden|botanical|bonsai|tree\b/i, 'Nature'], [/mosaic|portrait|sculpture|statue|pixel art/i, 'Art'],
  [/viking|samurai|roman\b|ancient|egypt|pirate|world war|historical/i, 'Historical'], [/minifig|brickheads|character/i, 'Minifigures'], [/technic|motorized|gearbox|pneumatic/i, 'Technic'],
];

export const hashtags = (s: string) => [...s.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]!.toLowerCase());
/** 본문에서 해시태그를 지운다 — 태그는 따로 뽑아 프로젝트 태그로 가고, 글에는 남기지 않는다.
 *  글자가 든 #태그만 (숫자뿐인 #5 · 뒤에 글자가 없는 C# · &#x27; 같은 문자 코드는 그대로). #a#b처럼 붙여 쓴 것도 지운다. 지운 자리의 빈칸 · 빈 줄은 정리한다 */
export const stripHashtags = (s: string) => s
  .replace(/(?<!&)#(?=[\p{L}\p{N}_]*\p{L})[\p{L}\p{N}_]+/gu, '')
  .split('\n').map((l) => l.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([,.!?;:])/g, '$1').trim()).join('\n')
  .replace(/\n{3,}/g, '\n\n').trim();
/** 본문 첫 줄 (해시태그 · 멘션 빼고) */
export const firstLine = (s: string) => (s.split(/\n/).map((l) => l.replace(/[#@][\p{L}\p{N}_.]+/gu, '').trim()).find(Boolean) ?? '').replace(/\s+/g, ' ');
export const isLego = (s: string) => /lego|\bmoc\b|brick|afol|minifig|technic/i.test(s);
const words = (s: string) => firstLine(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !STOP.has(w));
const keys = (s: string) => new Set([...hashtags(s).filter((t) => !GENERIC.has(t)), ...words(s)]);
const time = (d: Date | string | null) => (d ? new Date(d).getTime() : 0);
const titleCase = (s: string) => s.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());

/** 두 게시물이 같은 작품인지: 겹치는 고유 태그 · 첫 줄 단어가 충분하고 120일 안에 올렸으면 */
function same(a: Set<string>, b: Set<string>, dt: number): boolean {
  if (!a.size || !b.size || dt > 120 * 86400_000) return false;
  let both = 0; for (const k of a) if (b.has(k)) both++;
  return both >= 2 || (both >= 1 && both / Math.min(a.size, b.size) >= 0.5);
}

// 한 묶음이 너무 커지지 않게: 프로젝트 갤러리는 100장까지라 그보다 여유 있게, 그리고 사슬처럼 이어 붙어 몇 해가 한 묶음이 되지 않게 기간도 제한한다
export const MAX_GROUP_PHOTOS = 80;
export const MAX_GROUP_SPAN_DAYS = 240;

/** 묶음 제안: 같은 폴더면 같은 작품, 아니면 태그 · 단어로 잇는다. 오래된 것부터. 이어 붙인 묶음이 사진 수 · 기간 한도를 넘으면 거기서 끊는다 */
export function suggestGroups(items: GroupInput[]): Suggestion[] {
  const list = [...items].sort((a, b) => time(a.takenAt) - time(b.takenAt));
  const parent = list.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  // 묶음마다 사진 수 · 가장 이른 · 가장 늦은 시각 (합칠 때 한도를 본다)
  const stat = list.map((x) => ({ photos: x.photos ?? 1, min: time(x.takenAt), max: time(x.takenAt) }));
  const join = (i: number, j: number) => {
    const a = find(i), b = find(j); if (a === b) return;
    const m = { photos: stat[a]!.photos + stat[b]!.photos, min: Math.min(stat[a]!.min, stat[b]!.min), max: Math.max(stat[a]!.max, stat[b]!.max) };
    if (m.photos > MAX_GROUP_PHOTOS || m.max - m.min > MAX_GROUP_SPAN_DAYS * 86400_000) return; // 한도를 넘으면 따로 둔다
    parent[a] = b; stat[b] = m;
  };
  const k = list.map((x) => keys(x.caption));
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const fi = list[i]!.folder, fj = list[j]!.folder;
    if (fi || fj) { if (fi && fi === fj) join(i, j); continue; }
    if (same(k[i]!, k[j]!, Math.abs(time(list[i]!.takenAt) - time(list[j]!.takenAt)))) join(i, j);
  }
  const groups = new Map<number, number[]>();
  list.forEach((_, i) => { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), i]); });
  return [...groups.values()].map((idx) => {
    const members = idx.map((i) => list[i]!);
    const text = members.map((m) => m.caption).join('\n');
    const tagCount = new Map<string, number>();
    for (const m of members) for (const t of new Set(hashtags(m.caption).filter((x) => !GENERIC.has(x)))) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
    const tags = [...tagCount].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t]) => t);
    const last = members.at(-1)!;
    const title = (members[0]!.folder ? members[0]!.folder.split('/').pop()! : firstLine(last.caption) || firstLine(members[0]!.caption)).slice(0, 80)
      || (tags[0] ? titleCase(tags[0].replace(/_/g, ' ')) : 'Untitled creation');
    return {
      title, tags, category: CATEGORY.find(([re]) => re.test(text))?.[1] ?? '',
      // 가장 늦게 올린 게 완성작 — 표지. 그 전의 WIP 글은 제작 기록
      items: members.map((m) => ({ id: m.id, role: (m === last ? 'cover' : members.length > 1 && WIP.test(m.caption) ? 'build_log' : 'gallery') as Role })),
    };
  });
}
