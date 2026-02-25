import { Injectable } from '@nestjs/common';
import { TransfersRepository } from './transfers.repository';
import { CreateTransfersDto } from './dto/create-transfers.dto';

@Injectable()
export class TransfersService {
  constructor(private readonly transfersRepository: TransfersRepository) {}

  async ingest(
    dto: CreateTransfersDto,
  ): Promise<{ inserted: number; duplicates: number }> {
    return this.transfersRepository.insertMany(dto.events);
  }
}
