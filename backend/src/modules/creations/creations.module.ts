import { Module } from '@nestjs/common';
import { CreationsController } from './creations.controller.js';
import { CreationsService } from './creations.service.js';

@Module({ controllers: [CreationsController], providers: [CreationsService] })
export class CreationsModule {}
