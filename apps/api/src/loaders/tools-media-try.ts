import { getViewer } from '@api/lib/auth';
import { sampleTries, sampleWorks } from '@api/lib/media-jobs';
import { freeLimits } from '@api/lib/media-limits';

// Media Lab › Try with a sample (MED02 · MED03 · MEDM05): 로그인 없이 샘플 작품만. 하루 횟수는 서버가 센다
export async function load() {
  const v = await getViewer();
  const [samples, tries] = await Promise.all([sampleWorks(), sampleTries(v?.id ?? null)]);
  return { samples, tries, signedIn: !!v, limits: freeLimits() };
}
