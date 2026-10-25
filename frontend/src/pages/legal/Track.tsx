import { Link } from '@/components/Link';
import { TrackForm } from '@/components/ReportForm';
import { useTitle } from '@/lib/api';

export function Track() {
  useTitle('신고 처리 상황 조회');
  return (
    <>
      <p><Link href="/legal">← 정책과 신고</Link></p>
      <h1>신고 처리 상황 조회</h1>
      <TrackForm />
    </>
  );
}
