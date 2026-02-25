import { Body, Controller, HttpCode, Logger, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CreateTransfersDto } from './dto/create-transfers.dto';
import { TransfersService } from './transfers.service';

@ApiTags('transfers')
@Controller('transfers')
export class TransfersController {
  private readonly logger = new Logger(TransfersController.name);

  constructor(private readonly transfersService: TransfersService) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Ingest a batch of transfer events (idempotent)' })
  @ApiResponse({
    status: 200,
    description: 'Returns count of inserted and duplicate events',
    schema: {
      example: { inserted: 3, duplicates: 1 },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Validation error — batch rejected',
  })
  async ingest(
    @Body() dto: CreateTransfersDto,
  ): Promise<{ inserted: number; duplicates: number }> {
    this.logger.log(`Ingesting batch of ${dto.events.length} event(s)`);
    const result = await this.transfersService.ingest(dto);
    this.logger.log(
      `Inserted: ${result.inserted}, Duplicates: ${result.duplicates}`,
    );
    return result;
  }
}
