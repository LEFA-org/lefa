// 실물 레고 창작자 지원 (P0 사진 · 영상 입력 안정화)의 고정값 — 숫자는 전부 TBD (사람이 정하지 않은 임시값). 컴포넌트에 박지 않고 여기서만 읽는다
// 순수 — 웹도 이 파일을 읽는다 (서버 전용 import 금지)

/** TBD: 사진을 풀 때 긴 변을 출력 긴 변의 몇 배까지 남길까 (1.5 = 내보내는 크기의 1.5배) */
export const PHOTO_DECODE_LONG_SIDE_FACTOR = 1.5;
/** TBD: 줄여 푼 그림의 가로세로 비율이 파일의 비율과 이만큼(비율) 넘게 다르면 회전을 잘못 읽은 것으로 보고 원본 크기로 다시 푼다 */
export const PHOTO_DECODE_ASPECT_TOLERANCE = 0.02;
/** TBD: 풀어 둔 사진 그림(ImageBitmap)을 한꺼번에 몇 장까지 들고 있을까 (넘으면 가장 오래 안 쓴 것부터 닫는다) */
export const PHOTOS_DECODED_MAX = 6;

/** 받지 않는 아이폰 기본 형식 (확장자 — 소문자): HEIC · HEIF 사진. MOV 영상은 받는다 — 서버는 MP4처럼 머리만 보고 그대로 두고, 푸는 것은 브라우저 (HEVC면 아래 알림) */
export const HEIC_EXTENSIONS: readonly string[] = ['heic', 'heif'];

/** TBD: MP4 · MOV 머리를 읽을 때 한 단계(같은 부모 아래)에서 볼 상자 수의 위쪽 끝. 작은 상자 수백만 개로 채운 파일이 서버 메모리 · 시간을 쓰지 않게 — 넘으면 읽지 않고 거절한다 */
export const MP4_MAX_BOXES = 4096;
/** 영상 머리(ftyp)는 있는데 영상 트랙을 읽을 수 없을 때 (moov가 없거나 · 상자가 너무 많거나 · 깨졌거나) */
export const VIDEO_UNREADABLE = '{name} looks like a video, but we can’t read it. Save or export it again as MP4 or MOV, then add that file.';

/** 브라우저가 못 푸는 일이 많은 HEVC(H.265) 코덱 이름 (MP4 hvc1 · hev1, WebM/Matroska V_MPEGH/ISO/HEVC) */
export const HEVC_CODEC = /^(hvc1|hev1|V_MPEGH\/ISO\/HEVC)$/i;
export const isHevcCodec = (codec: string | null | undefined): boolean => !!codec && HEVC_CODEC.test(codec);

/** 받을 수 없는 이유 (영어 문장이 번역 키 — 카탈로그 i18n/{ko,ja}/media-physical.ts). {name}은 화면이 채운다 */
export const HEIC_REFUSED = '{name} is a HEIC photo, which browsers can’t read. On iPhone, open Settings › Camera › Formats and choose Most Compatible, then take the photo again. Or save a copy as JPEG and add that.';
/** 올라간 영상이 HEVC일 때 (받기는 했다 — 내보내기 점검에서 막힐 수 있다) */
export const HEVC_NOTICE = '{name} uses HEVC (H.265), which many browsers can’t play. It was added, but it may not export. On iPhone, open Settings › Camera › Formats and choose Most Compatible, then record again. Or save a copy as H.264 MP4.';

const extOf = (name: string) => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '');
/** 사람에게 보일 파일 이름 (제어 문자를 빼고 80자까지) — uploadKindOf도 같은 것을 쓴다 */
export const refusedName = (name: string) => name.replace(/[\u0000-\u001f]/g, '').slice(0, 80) || 'file';

/**
 * 아이폰 기본 형식 HEIC 사진이면 받을 수 없는 이유 (영어 키 + {name}), 아니면 null.
 * accepts = 이 자리가 사진을 받는가 (음원 자리에서는 HEIC 이유를 말하지 않는다)
 * 확장자 또는 브라우저가 보낸 MIME(image/heic · image/heif)로 (이름을 .jpg로 바꿨어도 MIME이 heic이면 잡는다)
 */
export function phoneFormatRefusal(f: { name: string; type: string }, accepts: { image: boolean } = { image: true }): { error: string; params: { name: string } } | null {
  const ext = extOf(f.name); const mime = f.type.split(';')[0]!.trim().toLowerCase(); const params = { name: refusedName(f.name) };
  if (accepts.image && (HEIC_EXTENSIONS.includes(ext) || mime === 'image/heic' || mime === 'image/heif' || mime === 'image/heic-sequence' || mime === 'image/heif-sequence')) return { error: HEIC_REFUSED, params };
  return null;
}

/**
 * 같은 이유로 거절된 파일들을 한 줄로 (HEIC 40장을 고르면 알림 40개가 뜨지 않게): 이유가 같고 params가 {name}뿐이면 이름을 모은다 (앞 3개 + "(+n)").
 * 다른 params(크기 한도 {mb} 등)가 있으면 그대로 둔다
 */
export function groupRefusals<P extends Record<string, string | number>>(list: readonly { error: string; params: P }[], show = 3): { error: string; params: Record<string, string | number> }[] {
  const names = new Map<string, string[]>(); const out: { error: string; params: Record<string, string | number> }[] = [];
  for (const r of list) {
    if (Object.keys(r.params).length === 1 && typeof r.params.name === 'string') {
      const k = r.error; const l = names.get(k);
      if (l) l.push(r.params.name); else { names.set(k, [r.params.name]); out.push({ error: k, params: { name: '' } }); }
    } else out.push(r);
  }
  for (const o of out) { const l = names.get(o.error); if (l && o.params.name === '') o.params = { name: l.slice(0, show).join(', ') + (l.length > show ? ` (+${l.length - show})` : '') }; }
  return out;
}
