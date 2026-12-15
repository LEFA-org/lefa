// 한국어 후속 UI 변경 (스튜디오 · 운영): 분석 날짜 줄의 하루 기준 도움말 · 혜택 사용량 값과 단위 · 운영 Media 탭 이름
// 가져오기 실패 목록은 줄을 나누기만 해서(<ul>) 새 문구가 없다
import type { Catalog } from '..';

export const studioUiC: Catalog = {
  // 분석 · 운영 날짜 줄 끝의 ? 도움말 (날짜 줄에 이어 붙이던 문장을 뺐다)
  'Days start at midnight UTC.': '하루는 한국 시간 오전 9시(UTC 자정)에 시작해요.',
  // 설정 › 혜택: 이번 달 사용량 값은 n/total, 단위는 옆에 따로
  '{n} of {total}|meter': '{n}/{total}',
  'videos|meter unit': '영상', 'images|meter unit': '이미지', 'links|meter unit': '링크',
  // 운영 › Media: 내보내기 작업(Jobs) 탭 · 표 이름과 하루 그래프 단위. 편집 작업(Project)과 헷갈리지 않게 한다
  'Jobs|export': '내보내기 작업', 'Jobs|count': '내보내기',
};
