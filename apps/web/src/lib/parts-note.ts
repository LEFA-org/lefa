// R13: 설계 참고용(미완성) 모델의 부품 목록은 실물 완성품의 정확한 구성이 아닐 수 있다고 알린다 (작품 화면의 부품 목록 자리마다)
export const PARTS_REFERENCE_NOTE = 'This model is for design reference. The parts list may not match a finished physical build.';
export const partsNote = (designReference: boolean | undefined): string | null => (designReference ? PARTS_REFERENCE_NOTE : null);
