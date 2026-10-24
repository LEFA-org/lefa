import Link from 'next/link';
import { ButtonLink, Card, Grid } from '@lefa/ui';
import { LEGAL_DOCS } from '@/lib/labels';

export const metadata = { title: '정책' };

export default function Legal() {
  return (
    <>
      <div className="page-head">
        <h1>정책과 신고</h1>
        <div className="lefa-row">
          <ButtonLink as={Link} href="/legal/report">신고하기</ButtonLink>
          <ButtonLink as={Link} href="/legal/report/track" variant="secondary">처리 상황 조회</ButtonLink>
        </div>
      </div>
      <Grid>
        {LEGAL_DOCS.map((d) => (
          <Card key={d.slug} as={Link} href={`/legal/${d.slug}`} title={d.title} meta={d.summary} />
        ))}
      </Grid>
    </>
  );
}
