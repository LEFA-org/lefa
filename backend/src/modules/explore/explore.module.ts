import { Module } from '@nestjs/common';
import { ExploreController } from './explore.controller.js';
import { ExploreService } from './explore.service.js';

@Module({ controllers: [ExploreController], providers: [ExploreService] })
export class ExploreModule {}
