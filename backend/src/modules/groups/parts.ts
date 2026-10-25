// TRANSITIONAL (Parts domains): routes move from LEGACY to MODULES as they are converted to Nest.
import type { Type } from '@nestjs/common';
import type { LegacyRoutes } from '../../legacy.js';
import { assetRoutes } from '../../routes/assets.js';
import { partRoutes } from '../../routes/parts.js';
import { procurementRoutes } from '../../routes/procurement.js';
import { rightsRoutes } from '../../routes/rights.js';

export const MODULES: Type[] = [];
export const LEGACY: LegacyRoutes[] = [partRoutes, procurementRoutes, assetRoutes, rightsRoutes];
