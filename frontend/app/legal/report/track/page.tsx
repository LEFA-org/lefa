import Link from 'next/link';
import { TrackForm } from '@/components/ReportForm';

export const metadata = { title: '신고 처리 상황 조회' };

export default function Track() {
  return (
    <>
      <p><Link href="/legal">← 정책과 신고</Link></p>
      <h1>신고 처리 상황 조회</h1>
      <TrackForm />
    </>
  );
}
