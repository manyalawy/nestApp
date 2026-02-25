import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum TransferStatus {
  APPROVED = 'approved',
  PENDING = 'pending',
  REJECTED = 'rejected',
}

@Entity('transfer_events')
export class TransferEvent {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  event_id: string;

  @Index()
  @Column()
  station_id: string;

  @Column('decimal', { precision: 12, scale: 4 })
  amount: number;

  @Column()
  status: string;

  @Column({ type: 'timestamptz' })
  created_at: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  ingested_at: Date;
}
