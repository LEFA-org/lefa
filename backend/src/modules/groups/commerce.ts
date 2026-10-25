// TRANSITIONAL (Commerce domains): routes move from LEGACY to MODULES as they are converted to Nest.
import type { Type } from '@nestjs/common';
import type { LegacyRoutes } from '../../legacy.js';
import { commerceRoutes } from '../../routes/commerce.js';
import { kitRoutes } from '../../routes/kits.js';

export const MODULES: Type[] = [];
export const LEGACY: LegacyRoutes[] = [commerceRoutes, kitRoutes];
