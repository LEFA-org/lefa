import { Module } from '@nestjs/common';
import { LitorController } from './litor.controller.js';
import { LitorService } from './litor.service.js';

@Module({ controllers: [LitorController], providers: [LitorService] })
export class LitorModule {}
