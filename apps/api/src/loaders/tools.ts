import { sampleWorks } from '@api/lib/media-jobs';

// Tools (TL01): Media Lab · Parts 소개. 그림과 "Try with a sample"은 샘플 작품 하나로
export async function load() {
  const [sample] = await sampleWorks();
  return { sample: sample ?? null };
}
