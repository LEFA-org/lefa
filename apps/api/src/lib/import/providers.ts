// 가져오기 provider (06-03): 압축 하나를 같은 모양의 후보(Candidate)로 읽는다. 모으기(fetchImport)는 provider를 모른다 —
// 새 provider(Flickr · Rebrickable 등)는 여기 같은 모양으로 더하면 된다. 워커도 이 파일을 쓰므로 상대 경로만 쓴다
import { createHash } from 'node:crypto';
import { fixText, IMAGE_EXT, VIDEO_EXT, ZIP_LIMITS, type Zip } from './archive';

/** 가져올 후보 하나 = 나중에 import_items 한 줄. files는 압축 안 이름(+ 이미 읽은 바이트) */
export type Candidate = {
  externalId: string;
  caption: string;
  takenAt: Date | null;
  folder: string | null;
  sourceUrl: string | null;
  files: { name: string; bytes?: Buffer }[];
};

export type ArchiveProvider = {
  stage: string;
  /** 후보가 하나도 없을 때 */
  empty: string;
  open(zip: Zip): Promise<{ account: string | null; total: number; items: AsyncGenerator<Candidate> }>;
};

const json = async <T>(zip: Zip, name: string, max = 64 * 1024 * 1024): Promise<T> => {
  const raw = await zip.read(zip.entries.get(name)!, max);
  try { return JSON.parse(raw.toString('utf8')) as T; }
  catch { throw new Error(`${base(name)} couldn’t be read as JSON — the file is damaged or was cut off. Download your information again (format: JSON) and retry.`); }
};
const base = (n: string) => n.split('/').pop() ?? n;

// ── Instagram "내 정보 다운로드" (JSON)
// 실제로 보이는 형식들 (06-04):
//   2024~ your_instagram_activity/content/posts_1.json · reels.json · igtv_videos.json
//   2021~ content/posts_1.json (맨 위 폴더 이름은 계정마다 다르다)
//   ~2020 media.json { photos: [{ path, caption, taken_at }], videos: [...] }
//   posts_N.json은 배열이거나 { media: [...] }, 사진 하나짜리 게시물은 글이 사진 쪽 title에 있다
type IgMedia = { uri?: string; creation_timestamp?: number; title?: string };
type IgPostJson = { media?: IgMedia[]; title?: string; creation_timestamp?: number };
type IgLegacy = { path?: string; caption?: string; taken_at?: string };

function igPost(p: IgPostJson): Candidate | null {
  const media = (p.media ?? []).filter((m) => m.uri);
  if (!media.length) return null;
  const ts = p.creation_timestamp ?? media[0]!.creation_timestamp;
  return {
    externalId: `ig:${ts ?? 0}:${base(media[0]!.uri!)}`,
    caption: fixText(p.title ?? media[0]!.title ?? ''),
    takenAt: ts ? new Date(ts * 1000) : null,
    folder: null, sourceUrl: null,
    files: media.slice(0, ZIP_LIMITS.mediaPerPost).map((m) => ({ name: m.uri! })),
  };
}

/** 게시물을 못 찾은 까닭을 압축 안 이름으로 가린다 — 사람이 다음에 무엇을 해야 하는지가 다르다 */
export function noPostsReason(names: string[]): string {
  const html = names.some((n) => /posts_\d+\.html$/.test(n));
  if (html) return 'This archive is in HTML format, and we read the JSON format. Download your information from Instagram again and choose JSON as the format.';
  const hasPostFiles = names.some((n) => /(^|\/)(content|media)\/posts_\d+\.json$/.test(n) || /(^|\/)content\/(reels|igtv_videos)\.json$/.test(n) || /(^|\/)media\.json$/.test(n));
  if (hasPostFiles) return 'The posts file is in this archive, but it doesn’t list any photos or videos — the posts may have been deleted, or the export was cut short. Download your information again and retry.';
  const instagram = names.some((n) => /(^|\/)(your_instagram_activity|personal_information|connections|security_and_login_information)\//.test(n));
  if (instagram) return 'This is an Instagram export, but it has no posts in it (there is no posts_1.json or reels.json). When you download your information, include Content — Posts and Reels — set the date range to “All time”, and choose JSON. If your account has no posts, there is nothing to import.';
  return 'This doesn’t look like an Instagram export — it has none of the usual Instagram folders (such as your_instagram_activity) or a posts file. Upload the ZIP from Instagram’s “Download your information”, or use the Photos source to import a folder of pictures.';
}

export async function instagramCandidates(zip: Zip): Promise<{ posts: Candidate[]; username: string | null }> {
  const names = [...zip.entries.keys()];
  const posts: Candidate[] = [];
  for (const f of names.filter((n) => /(^|\/)(content|media)\/posts_\d+\.json$/.test(n)).sort()) {
    const list = await json<IgPostJson[] | { media?: IgPostJson[] }>(zip, f);
    for (const p of Array.isArray(list) ? list : list.media ?? []) { const c = igPost(p); if (c) posts.push(c); }
  }
  // 릴스 · IGTV: 영상 게시물
  for (const [re, key] of [[/(^|\/)content\/reels\.json$/, 'ig_reels_media'], [/(^|\/)content\/igtv_videos\.json$/, 'ig_igtv_media']] as const) {
    for (const f of names.filter((n) => re.test(n))) {
      const doc = await json<Record<string, IgPostJson[]>>(zip, f);
      for (const p of doc[key] ?? []) { const c = igPost(p); if (c) posts.push(c); }
    }
  }
  // 옛 형식 (media.json)
  const legacy = names.find((n) => /(^|\/)media\.json$/.test(n));
  if (!posts.length && legacy) {
    const doc = await json<{ photos?: IgLegacy[]; videos?: IgLegacy[] }>(zip, legacy);
    for (const m of [...(doc.photos ?? []), ...(doc.videos ?? [])]) {
      if (!m.path) continue;
      const at = m.taken_at ? new Date(m.taken_at) : null;
      posts.push({ externalId: `ig:${at ? Math.floor(at.getTime() / 1000) : 0}:${base(m.path)}`, caption: fixText(m.caption ?? ''), takenAt: at && !Number.isNaN(at.getTime()) ? at : null, folder: null, sourceUrl: null, files: [{ name: m.path }] });
    }
  }
  if (!posts.length) throw new Error(noPostsReason(names));
  // 같은 게시물이 두 파일에 있으면 하나만
  const seen = new Set<string>(); const unique = posts.filter((p) => !seen.has(p.externalId) && seen.add(p.externalId));
  let username: string | null = null;
  const info = names.find((n) => /personal_information\/personal_information\.json$/.test(n));
  if (info) {
    try {
      const j = await json<{ profile_user?: { string_map_data?: Record<string, { value?: string }> }[] }>(zip, info, 4 * 1024 * 1024);
      username = fixText(j.profile_user?.[0]?.string_map_data?.['Username']?.value) || null;
    } catch { /* 없어도 된다 */ }
  }
  return { posts: unique.sort((a, b) => (a.takenAt?.getTime() ?? 0) - (b.takenAt?.getTime() ?? 0)), username };
}

export const instagram: ArchiveProvider = {
  stage: 'Collecting posts',
  empty: 'We couldn’t find any posts in this archive. Download your information from Instagram again with Posts included, in JSON format.',
  async open(zip) {
    const { posts, username } = await instagramCandidates(zip);
    return { account: username, total: posts.length, items: (async function* () { yield* posts; })() };
  },
};

// ── 사진을 모은 압축: 사진 하나 = 후보 하나, 같은 사진은 내용 해시로 알아본다, 폴더 이름으로 미리 묶는다
export const files: ArchiveProvider = {
  stage: 'Reading files',
  empty: 'There are no photos or videos we can read in this archive. We read JPEG, PNG, WebP and GIF pictures and MP4 or WebM videos — HEIC and other formats aren’t supported yet. Make sure the pictures are inside the ZIP.',
  async open(zip) {
    const names = [...zip.entries.keys()].filter((n) => (IMAGE_EXT.test(n) || VIDEO_EXT.test(n)) && !/(^|\/)(__MACOSX|\.)/.test(n)).sort();
    return {
      account: null, total: names.length,
      items: (async function* () {
        for (const n of names) {
          const bytes = await zip.read(zip.entries.get(n)!, 100 * 1024 * 1024).catch((e: Error) => e);
          const folder = n.split('/').slice(0, -1).filter((x) => x && !/^[^/]+-\d{4}/.test(x)).pop() ?? null;
          yield {
            externalId: `file:${bytes instanceof Buffer ? createHash('sha256').update(bytes).digest('hex') : n}`,
            caption: base(n).replace(/\.[^.]+$/, ''), takenAt: null, folder, sourceUrl: null,
            files: [{ name: n, ...(bytes instanceof Buffer ? { bytes } : {}) }],
          };
        }
      })(),
    };
  },
};

export const PROVIDERS = { instagram, files } satisfies Record<string, ArchiveProvider>;
