// TRANSITIONAL (Content domains): routes move from LEGACY to MODULES as they are converted to Nest.
import type { Type } from '@nestjs/common';
import type { LegacyRoutes } from '../../legacy.js';
import { communityRoutes } from '../../routes/community.js';
import { creationRoutes } from '../../routes/creations.js';
import { editorialRoutes } from '../../routes/editorial.js';
import { exploreRoutes } from '../../routes/explore.js';
import { mediaRoutes } from '../../routes/media.js';

export const MODULES: Type[] = [];
export const LEGACY: LegacyRoutes[] = [creationRoutes, mediaRoutes, communityRoutes, exploreRoutes, editorialRoutes];
