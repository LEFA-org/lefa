// TRANSITIONAL (Builds domains): routes move from LEGACY to MODULES as they are converted to Nest.
import type { Type } from '@nestjs/common';
import type { LegacyRoutes } from '../../legacy.js';
import { buildRoutes } from '../../routes/builds.js';
import { insightRoutes } from '../../routes/insights.js';
import { issueRoutes } from '../../routes/issues.js';
import { releaseRoutes } from '../../routes/releases.js';
import { sessionRoutes } from '../../routes/sessions.js';

export const MODULES: Type[] = [];
export const LEGACY: LegacyRoutes[] = [releaseRoutes, buildRoutes, sessionRoutes, issueRoutes, insightRoutes];
