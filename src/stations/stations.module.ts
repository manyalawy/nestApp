import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { StationsController } from './stations.controller';
import { StationsService } from './stations.service';

@Module({
  imports: [DatabaseModule],
  controllers: [StationsController],
  providers: [StationsService],
})
export class StationsModule {}
