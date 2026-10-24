import { Link } from '@/components/Link';
import { Button, ButtonLink, Card, Grid } from '@lefa/ui';
import { useTitle } from '@/lib/api';

const FEATURES = [
  ['제작·편집', '브릭 모델을 데스크톱에서 정밀하게 설계하고 편집합니다.'],
  ['포즈·촬영', '완성한 모델의 포즈를 잡고 작품 사진을 렌더링합니다.'],
  ['LEFA로 공개', '준비되면 Litor에서 바로 LEFA 작품 초안으로 보낼 수 있도록 연동할 예정입니다.'],
];

export function Litor() {
  useTitle('Litor');
  return (
    <>
      <section className="hero" aria-labelledby="litor-title">
        <h1 id="litor-title">Litor — 창작자를 위한 데스크톱 제작 도구</h1>
        <p className="lefa-muted">
          Litor는 LEFA와 별도로 동작하는 전문 제작 프로그램입니다. 모델링·편집은 Litor에서, 공개·커뮤니티·조립 경험은 LEFA에서 담당해요.
        </p>
        <div className="lefa-row">
          <Button disabled aria-describedby="dl-note">다운로드 (준비 중)</Button>
          <ButtonLink as={Link} href="/create" variant="secondary">웹에서 작품 올리기</ButtonLink>
        </div>
        <span id="dl-note" className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>공개 배포 일정은 추후 안내합니다.</span>
      </section>
      <Grid>
        {FEATURES.map(([t, d]) => <Card key={t} title={t}><p className="lefa-muted" style={{ margin: 0 }}>{d}</p></Card>)}
      </Grid>
    </>
  );
}
