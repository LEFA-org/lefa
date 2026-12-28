import { requireViewer } from '@api/lib/auth';
import { myFeedbacks } from '@api/lib/user-feedback';

// My Feedback: 내가 보낸 것만
export async function load() {
  const v = await requireViewer('/feedback');
  return { rows: await myFeedbacks(v.id) };
}
