// TRANSITIONAL (Ops domains): routes move from LEGACY to MODULES as they are converted to Nest.
import type { Type } from '@nestjs/common';
import type { LegacyRoutes } from '../../legacy.js';
import { AdminModule } from '../admin/admin.module.js';
import { LitorModule } from '../litor/litor.module.js';
import { ReportsModule } from '../reports/reports.module.js';

export const MODULES: Type[] = [LitorModule, ReportsModule, AdminModule];
export const LEGACY: LegacyRoutes[] = [];
