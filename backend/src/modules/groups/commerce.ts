// TRANSITIONAL (Commerce domains): routes move from LEGACY to MODULES as they are converted to Nest.
import type { Type } from '@nestjs/common';
import type { LegacyRoutes } from '../../legacy.js';
import { CommerceModule } from '../commerce/commerce.module.js';
import { KitsModule } from '../kits/kits.module.js';

export const MODULES: Type[] = [CommerceModule, KitsModule];
export const LEGACY: LegacyRoutes[] = [];
