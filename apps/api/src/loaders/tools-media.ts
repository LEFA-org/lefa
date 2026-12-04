import { sampleWorks } from '@api/lib/media-jobs';
import { freeLimits } from '@api/lib/media-limits';

// Media Lab 소개 (MED01): 그림은 샘플 작품 하나로. 무료 한도는 한도 어댑터에서
export async function load() {
  const [sample] = await sampleWorks();
  return { sample: sample ?? null, limits: freeLimits() };
}
