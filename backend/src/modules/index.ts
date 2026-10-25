import type { Type } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import * as builds from './groups/builds.js';
import * as commerce from './groups/commerce.js';
import * as content from './groups/content.js';
import * as ops from './groups/ops.js';
import * as parts from './groups/parts.js';

const GROUPS = [content, builds, parts, commerce, ops];

/** Every domain module. */
export const DOMAIN_MODULES: Type[] = [AuthModule, ...GROUPS.flatMap((g) => g.MODULES)];
/** TRANSITIONAL: route plugins not yet converted. */
export const LEGACY_ROUTES = GROUPS.flatMap((g) => g.LEGACY);
