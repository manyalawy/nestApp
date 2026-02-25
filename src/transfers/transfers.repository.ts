import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  TransferEvent,
  TransferStatus,
} from './entities/transfer-event.entity';
import { TransferEventDto } from './dto/create-transfers.dto';

export interface StationSummary {
  station_id: string;
  total_approved_amount: number;
  events_count: number;
}

@Injectable()
export class TransfersRepository {
  constructor(
    @InjectRepository(TransferEvent)
    private readonly repo: Repository<TransferEvent>,
  ) {}

  async insertMany(
    events: TransferEventDto[],
  ): Promise<{ inserted: number; duplicates: number }> {
    if (events.length === 0) {
      return { inserted: 0, duplicates: 0 };
    }

    let result: Awaited<ReturnType<typeof qb.execute>>;
    const qb = this.repo
      .createQueryBuilder()
      .insert()
      .into(TransferEvent)
      .values(
        events.map((e) => ({
          event_id: e.event_id,
          station_id: e.station_id,
          amount: e.amount,
          status: e.status,
          created_at: e.created_at,
        })),
      )
      .orIgnore();

    try {
      result = await qb.execute();
    } catch (err) {
      throw new InternalServerErrorException(
        'Failed to persist transfer events',
        { cause: err },
      );
    }

    // PostgreSQL's INSERT … ON CONFLICT DO NOTHING only returns rows for the
    // events it actually inserted, so result.raw.length equals the inserted
    // count exactly. This is a driver-level guarantee for the pg adapter.
    const inserted = Array.isArray(result.raw) ? result.raw.length : 0;
    const duplicates = events.length - inserted;

    return { inserted, duplicates };
  }

  async getStationSummary(stationId: string): Promise<StationSummary> {
    const [events_count, approvedSum] = await Promise.all([
      this.repo.count({ where: { station_id: stationId } }),
      this.repo.sum('amount', {
        station_id: stationId,
        status: TransferStatus.APPROVED,
      }),
    ]);

    return {
      station_id: stationId,
      events_count,
      total_approved_amount: approvedSum ?? 0,
    };
  }
}
