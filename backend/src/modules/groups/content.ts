// TRANSITIONAL (Content domains): routes move from LEGACY to MODULES as they are converted to Nest.
import type { Type } from '@nestjs/common';
import type { LegacyRoutes } from '../../legacy.js';
import { CommunityModule } from '../community/community.module.js';
import { CreationsModule } from '../creations/creations.module.js';
import { EditorialModule } from '../editorial/editorial.module.js';
import { ExploreModule } from '../explore/explore.module.js';
import { MediaModule } from '../media/media.module.js';

export const MODULES: Type[] = [CreationsModule, MediaModule, CommunityModule, ExploreModule, EditorialModule];
export const LEGACY: LegacyRoutes[] = [];
