import { Module } from '@nestjs/common';
import { ProcurementPlansController, ReleasePrepController } from './procurement.controller.js';
import { ProcurementService } from './procurement.service.js';

@Module({ controllers: [ReleasePrepController, ProcurementPlansController], providers: [ProcurementService] })
export class ProcurementModule {}
