import { Controller, Get, Logger, Param } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { StationSummary } from '../transfers/transfers.repository';
import { StationsService } from './stations.service';

@ApiTags('stations')
@Controller('stations')
export class StationsController {
  private readonly logger = new Logger(StationsController.name);

  constructor(private readonly stationsService: StationsService) {}

  @Get(':station_id/summary')
  @ApiOperation({ summary: 'Get reconciliation summary for a station' })
  @ApiResponse({
    status: 200,
    description: 'Returns zeroed-out totals if station has no events',
    schema: {
      example: {
        station_id: 'S1',
        total_approved_amount: 250.75,
        events_count: 5,
      },
    },
  })
  async getSummary(
    @Param('station_id') stationId: string,
  ): Promise<StationSummary> {
    this.logger.log(`Fetching summary for station ${stationId}`);
    return this.stationsService.getSummary(stationId);
  }
}
