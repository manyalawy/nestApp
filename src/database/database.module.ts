import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TransferEvent } from '../transfers/entities/transfer-event.entity';
import { TransfersRepository } from '../transfers/transfers.repository';

@Module({
  imports: [TypeOrmModule.forFeature([TransferEvent])],
  providers: [TransfersRepository],
  exports: [TransfersRepository],
})
export class DatabaseModule {}
