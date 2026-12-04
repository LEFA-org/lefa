// 혜택 종류마다 "이 기간에 얼마나 썼는지"를 세는 함수 — 세는 쪽(Media Lab: 렌더 작업)이 여기에 한 줄로 꽂는다 (docs/entitlements.md).
// 없으면 Settings › Benefits는 쓴 양 없이 한도만 보인다. Media Lab이 작업을 시작할 때의 한도 검사는 lib/media-limits.ts가 같은 함수로 센다
import type { MeteredKind } from './founding-config';
import type { UsageCounter } from './entitlements';
import { countMediaJobs } from './media-limits';

export const USAGE_COUNTERS: Partial<Record<MeteredKind, UsageCounter>> = {
  media_video_monthly: countMediaJobs(),
  media_image_monthly: countMediaJobs(),
};
