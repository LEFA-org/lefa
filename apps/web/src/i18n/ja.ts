// ja: 묶음 파일을 합친다
import type { Catalog } from '.';
import { account } from './ja/account';
import { discover } from './ja/discover';
import { importing } from './ja/import';
import { shell } from './ja/shell';
import { studio } from './ja/studio';

export const ja: Catalog = { ...shell, ...discover, ...studio, ...importing, ...account };
