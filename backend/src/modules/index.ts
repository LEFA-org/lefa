import type { Type } from '@nestjs/common';
import { AdminModule } from './admin/admin.module.js';
import { AssetsModule } from './assets/assets.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BuildsModule } from './builds/builds.module.js';
import { CommerceModule } from './commerce/commerce.module.js';
import { CommunityModule } from './community/community.module.js';
import { CreationsModule } from './creations/creations.module.js';
import { EditorialModule } from './editorial/editorial.module.js';
import { ExploreModule } from './explore/explore.module.js';
import { InsightsModule } from './insights/insights.module.js';
import { IssuesModule } from './issues/issues.module.js';
import { KitsModule } from './kits/kits.module.js';
import { LitorModule } from './litor/litor.module.js';
import { MediaModule } from './media/media.module.js';
import { PartsModule } from './parts/parts.module.js';
import { ProcurementModule } from './procurement/procurement.module.js';
import { ReleasesModule } from './releases/releases.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { RightsModule } from './rights/rights.module.js';
import { SessionsModule } from './sessions/sessions.module.js';

/** Every domain module (one per area of the API). */
export const DOMAIN_MODULES: Type[] = [
  AuthModule, ExploreModule, CreationsModule, MediaModule, CommunityModule, EditorialModule,
  ReleasesModule, BuildsModule, SessionsModule, IssuesModule, InsightsModule,
  PartsModule, ProcurementModule, AssetsModule, RightsModule,
  CommerceModule, KitsModule,
  LitorModule, ReportsModule, AdminModule,
];
