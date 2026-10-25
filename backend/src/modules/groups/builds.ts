// TRANSITIONAL (Builds domains): routes move from LEGACY to MODULES as they are converted to Nest.
import type { Type } from '@nestjs/common';
import type { LegacyRoutes } from '../../legacy.js';
import { BuildsModule } from '../builds/builds.module.js';
import { InsightsModule } from '../insights/insights.module.js';
import { IssuesModule } from '../issues/issues.module.js';
import { ReleasesModule } from '../releases/releases.module.js';
import { SessionsModule } from '../sessions/sessions.module.js';

export const MODULES: Type[] = [ReleasesModule, BuildsModule, SessionsModule, IssuesModule, InsightsModule];
export const LEGACY: LegacyRoutes[] = [];
