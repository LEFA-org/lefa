// 동영상 메타데이터 지우기 (S1 · IMP-02) — 사진(strip-meta)처럼 위치(GPS) · 기기 · 찍은 때를 저장 전에 뺀다 (의존성 없이, 다시 인코딩하지 않는다).
// 조각을 잘라 내면 뒤의 바이트 위치(MP4 stco · co64)가 어긋나 영상이 깨진다. 그래서 크기는 그대로 두고 그 자리를 빈 조각으로 바꾼다:
//   MP4: moov · trak 안의 udta · meta, 맨 위의 meta · XMP uuid → 'free' (속은 0), mvhd · tkhd · mdhd의 만든 · 고친 때 → 0
//   WebM: Segment의 Tags → Void, Info의 DateUTC → 0
// 받은 버퍼를 그 자리에서 고친다 (100 MB 영상을 두 벌 들지 않게). 고칠 때마다 크기가 그대로라 중간에 모르는 모양을 만나 멈춰도 파일은 깨지지 않는다
// 한 단계에서 보는 상자 수에는 머리 읽기(media-files)와 같은 위쪽 끝이 있다 — 넘으면 멈추고 남긴다 (저장하는 쪽은 그 전에 머리 읽기로 거절한다)
import { MP4_MAX_BOXES } from './media-physical-config';

const XMP_UUID = 'be7acfcb97a942e89c71999491e3afac';

export function stripVideoMetadata(b: Buffer, format: 'mp4' | 'webm'): Buffer {
  try {
    if (format === 'mp4') stripMp4(b); else stripWebm(b);
  } catch (e) { console.warn(`strip-video: stopped early (${format}): ${e instanceof Error ? e.message : String(e)}`); /* 그때까지 고친 것만 */ }
  return b;
}

type Box = { type: string; start: number; body: number; end: number };
function* boxes(b: Buffer, from: number, to: number): Generator<Box> {
  let i = from; let n = 0;
  while (i + 8 <= to) {
    if (++n > MP4_MAX_BOXES) throw new Error('too many boxes');
    let size = b.readUInt32BE(i); const type = b.toString('latin1', i + 4, i + 8); let body = i + 8;
    if (size === 1) { size = Number(b.readBigUInt64BE(i + 8)); body = i + 16; } else if (size === 0) size = to - i;
    if (size < 8 || i + size > to) return;
    yield { type, start: i, body, end: i + size };
    i += size;
  }
}

/** 크기는 그대로, 종류만 'free'로 바꾸고 속을 비운다 (64비트 크기 조각도 머리 그대로) */
function blank(b: Buffer, x: Box) {
  b.write('free', x.start + 4, 'latin1');
  b.fill(0, x.body, x.end);
}

/** mvhd · tkhd · mdhd: 버전(1) · 플래그(3) 뒤 만든 때 · 고친 때 (버전 0은 4바이트씩, 1은 8바이트씩) */
function zeroTimes(b: Buffer, x: Box | undefined) {
  if (!x) return;
  const n = b[x.body] === 1 ? 8 : 4;
  b.fill(0, x.body + 4, Math.min(x.end, x.body + 4 + 2 * n));
}

function stripMp4(b: Buffer) {
  for (const top of boxes(b, 0, b.length)) {
    if (top.type === 'meta') blank(b, top);
    else if (top.type === 'uuid' && b.toString('hex', top.body, top.body + 16) === XMP_UUID) blank(b, top);
    else if (top.type === 'moov') {
      for (const m of boxes(b, top.body, top.end)) {
        if (m.type === 'udta' || m.type === 'meta') blank(b, m);
        else if (m.type === 'mvhd') zeroTimes(b, m);
        else if (m.type === 'trak') {
          for (const tr of boxes(b, m.body, m.end)) {
            if (tr.type === 'udta' || tr.type === 'meta') blank(b, tr);
            else if (tr.type === 'tkhd') zeroTimes(b, tr);
            else if (tr.type === 'mdia') { for (const x of boxes(b, tr.body, tr.end)) if (x.type === 'mdhd') { zeroTimes(b, x); break; } }
          }
        }
      }
    }
  }
}

// ── WebM (EBML)
const SEGMENT = 0x18538067, INFO = 0x1549a966, TAGS = 0x1254c367, DATE_UTC = 0x4461, VOID = 0xec;

function vint(b: Buffer, i: number, keepMarker: boolean): { value: number; len: number; unknown: boolean } {
  const first = b[i]!;
  let len = 1; while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++;
  if (len > 8) throw new Error('bad vint');
  let value = keepMarker ? first : first & (0xff >> len); let ones = value === (0xff >> len);
  for (let k = 1; k < len; k++) { value = value * 256 + b[i + k]!; if (b[i + k] !== 0xff) ones = false; }
  return { value, len, unknown: !keepMarker && ones };
}

/** start ~ end 자리를 Void 요소 하나로 (머리 1 + 크기 m바이트 + 속). 속은 0 */
function toVoid(b: Buffer, start: number, end: number) {
  const total = end - start; const m = Math.min(8, total - 1); const body = total - 1 - m;
  b[start] = VOID;
  let v = body;
  for (let k = m - 1; k >= 0; k--) { b[start + 1 + k] = v & 0xff; v = Math.floor(v / 256); }
  b[start + 1] = b[start + 1]! | (0x80 >> (m - 1)); // 크기 표시 비트
  b.fill(0, start + 1 + m, end);
}

function stripWebm(b: Buffer) {
  // 맨 위: EBML 머리 → Segment. 크기를 모르는 Segment(MediaRecorder)도 안으로 들어간다
  let i = 0;
  while (i < b.length) {
    const id = vint(b, i, true); const size = vint(b, i + id.len, false); const body = i + id.len + size.len;
    if (id.value === SEGMENT) { walkSegment(b, body, size.unknown ? b.length : Math.min(b.length, body + size.value)); return; }
    if (size.unknown) return;
    i = body + size.value;
  }
}

function walkSegment(b: Buffer, from: number, to: number) {
  let i = from;
  while (i < to) {
    const id = vint(b, i, true); const size = vint(b, i + id.len, false); const body = i + id.len + size.len;
    if (size.unknown) return; // 크기를 모르는 Cluster 뒤로는 건너뛸 수 없다 (MediaRecorder는 Tags를 쓰지 않는다)
    const end = body + size.value;
    if (end > to) return;
    if (id.value === TAGS && end - i >= 2) toVoid(b, i, end);
    else if (id.value === INFO) {
      let j = body;
      while (j < end) {
        const cid = vint(b, j, true); const cs = vint(b, j + cid.len, false); const cb = j + cid.len + cs.len;
        if (cs.unknown) break;
        if (cid.value === DATE_UTC) b.fill(0, cb, Math.min(end, cb + cs.value));
        j = cb + cs.value;
      }
    }
    i = end; // Cluster(영상 자료)도 크기만큼 건너뛴다
  }
}
