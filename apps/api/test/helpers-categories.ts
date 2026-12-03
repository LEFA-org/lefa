import { suggestGroups } from '../src/lib/import/group';
/** 글 하나로 묶음 제안을 받아 그 분류를 본다 */
export const groupCategoryGuess = (caption: string): string => suggestGroups([{ id: 'a', caption, takenAt: new Date('2023-01-01') }])[0]!.category;
