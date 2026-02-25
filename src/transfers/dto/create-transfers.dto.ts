import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { TransferStatus } from '../entities/transfer-event.entity';

export class TransferEventDto {
  @ApiProperty({ example: 'evt-001', description: 'Unique event identifier' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  event_id: string;

  @ApiProperty({ example: 'S1', description: 'Station identifier' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  station_id: string;

  @ApiProperty({
    example: 100.5,
    description: 'Transfer amount (non-negative)',
  })
  @IsNumber()
  @Min(0)
  amount: number;

  @ApiProperty({
    example: 'approved',
    enum: TransferStatus,
    description: 'Transfer status',
  })
  @IsEnum(TransferStatus)
  status: TransferStatus;

  @ApiProperty({
    example: '2024-01-15T10:30:00Z',
    description: 'Event creation timestamp (ISO 8601)',
  })
  @IsISO8601()
  created_at: string;
}

export class CreateTransfersDto {
  @ApiProperty({
    type: [TransferEventDto],
    description: 'Batch of transfer events',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TransferEventDto)
  events: TransferEventDto[];
}
