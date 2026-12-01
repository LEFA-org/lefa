// ko: 묶음 파일을 합친다
import type { Catalog } from '.';
import { account } from './ko/account';
import { discover } from './ko/discover';
import { importing } from './ko/import';
import { project } from './ko/project';
import { shell } from './ko/shell';
import { studio } from './ko/studio';

export const ko: Catalog = { ...shell, ...discover, ...project, ...studio, ...importing, ...account };
