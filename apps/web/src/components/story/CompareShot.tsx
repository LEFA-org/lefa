// 설계와 실물의 사진 한 쪽. 편집의 구도 칸 · 미리보기 · 작품 화면이 같은 틀(3:2)과 같은 compareStyle을 쓴다 — 보이는 그대로 게시된다
import type { CSSProperties } from 'react';
import type { StoryFile } from '@api/lib/story';
import type { StoryFocus } from '@api/lib/story-config';
import '@/styles/story-blocks.css';

/** 3:2 틀에 채운 사진의 (cx, cy) 자리를 고정하고 zoom배. 0 ~ 1 어느 값이어도 틀이 비지 않는다 */
export function compareStyle(focus: StoryFocus | null | undefined): CSSProperties {
  const { cx, cy, zoom } = focus ?? { cx: 0.5, cy: 0.5, zoom: 1 };
  const at = `${cx * 100}% ${cy * 100}%`;
  return { objectPosition: at, transformOrigin: at, transform: zoom > 1 ? `scale(${zoom})` : undefined };
}

export function CompareShot({ file, focus, alt }: { file: StoryFile | undefined; focus?: StoryFocus | null; alt: string }) {
  return <span className="lf-cmpshot">{file && <img src={file.url} alt={alt} loading="lazy" draggable={false} style={compareStyle(focus)} />}</span>;
}
