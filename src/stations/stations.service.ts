import { Injectable } from '@nestjs/common';
import {
  StationSummary,
  TransfersRepository,
} from '../transfers/transfers.repository';

@Injectable()
export class StationsService {
  constructor(private readonly transfersRepository: TransfersRepository) {}

  async getSummary(stationId: string): Promise<StationSummary> {
    // Design decision: returns 200 with zeroed totals when no events exist for
    // the station, rather than 404. This treats "no events" and "station exists
    // with zero transfers" as semantically equivalent — appropriate for a
    // reconciliation view where absence of data is a valid, queryable state.
    return this.transfersRepository.getStationSummary(stationId);
  }
}
