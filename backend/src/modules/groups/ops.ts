// TRANSITIONAL (Ops domains): routes move from LEGACY to MODULES as they are converted to Nest.
import type { Type } from '@nestjs/common';
import type { LegacyRoutes } from '../../legacy.js';
import { adminRoutes } from '../../routes/admin.js';
import { litorRoutes } from '../../routes/litor.js';
import { reportRoutes } from '../../routes/reports.js';

export const MODULES: Type[] = [];
export const LEGACY: LegacyRoutes[] = [litorRoutes, reportRoutes, adminRoutes];
