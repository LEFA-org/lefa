// TRANSITIONAL (Parts domains): routes move from LEGACY to MODULES as they are converted to Nest.
import type { Type } from '@nestjs/common';
import type { LegacyRoutes } from '../../legacy.js';
import { AssetsModule } from '../assets/assets.module.js';
import { PartsModule } from '../parts/parts.module.js';
import { ProcurementModule } from '../procurement/procurement.module.js';
import { RightsModule } from '../rights/rights.module.js';

export const MODULES: Type[] = [PartsModule, ProcurementModule, AssetsModule, RightsModule];
export const LEGACY: LegacyRoutes[] = [];
