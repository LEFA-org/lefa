import { Module } from '@nestjs/common';
import { CollectionsService } from './collections.service.js';
import { CollectionsController, PartDataAdminController, PartsController } from './parts.controller.js';
import { PartsService } from './parts.service.js';

@Module({ controllers: [PartsController, CollectionsController, PartDataAdminController], providers: [PartsService, CollectionsService] })
export class PartsModule {}
