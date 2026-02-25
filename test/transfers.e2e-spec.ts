import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { DatabaseModule } from '../src/database/database.module';
import { StationsModule } from '../src/stations/stations.module';
import { TransfersModule } from '../src/transfers/transfers.module';

async function buildApp(): Promise<INestApplication> {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true }),
      TypeOrmModule.forRootAsync({
        imports: [ConfigModule],
        useFactory: (config: ConfigService) => ({
          type: 'postgres',
          host: config.get('DB_HOST') ?? 'localhost',
          port: parseInt(config.get('DB_PORT') ?? '5432', 10),
          username: config.get('DB_USERNAME') ?? 'postgres',
          password: config.get('DB_PASSWORD') ?? 'postgres',
          database: config.get('DB_NAME') ?? 'transfers',
          autoLoadEntities: true,
          synchronize: true,
        }),
        inject: [ConfigService],
      }),
      DatabaseModule,
      TransfersModule,
      StationsModule,
    ],
  }).compile();

  const app = moduleFixture.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.init();
  return app;
}

async function clearTable(app: INestApplication): Promise<void> {
  const dataSource = app.get(DataSource);
  await dataSource.query('TRUNCATE TABLE transfer_events RESTART IDENTITY');
}

describe('Transfers API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await buildApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await clearTable(app);
  });

  // ── Test 1: Batch insert returns correct inserted / duplicates ─────────────
  it('Test 1: batch insert returns correct inserted/duplicates counts', async () => {
    const payload = {
      events: [
        {
          event_id: 'e1',
          station_id: 'S1',
          amount: 100,
          status: 'approved',
          created_at: '2024-01-01T00:00:00Z',
        },
        {
          event_id: 'e2',
          station_id: 'S1',
          amount: 50,
          status: 'pending',
          created_at: '2024-01-01T01:00:00Z',
        },
        {
          event_id: 'e3',
          station_id: 'S2',
          amount: 200,
          status: 'approved',
          created_at: '2024-01-01T02:00:00Z',
        },
      ],
    };

    const res = await request(app.getHttpServer())
      .post('/transfers')
      .send(payload)
      .expect(200);

    expect(res.body).toEqual({ inserted: 3, duplicates: 0 });
  });

  // ── Test 2: Duplicate event_id in same batch is deduplicated ───────────────
  it('Test 2: duplicate event_id in same batch is deduplicated', async () => {
    const payload = {
      events: [
        {
          event_id: 'dup-1',
          station_id: 'S1',
          amount: 100,
          status: 'approved',
          created_at: '2024-01-01T00:00:00Z',
        },
        {
          event_id: 'dup-1',
          station_id: 'S1',
          amount: 100,
          status: 'approved',
          created_at: '2024-01-01T00:00:00Z',
        },
        {
          event_id: 'dup-2',
          station_id: 'S1',
          amount: 50,
          status: 'pending',
          created_at: '2024-01-01T01:00:00Z',
        },
      ],
    };

    const res = await request(app.getHttpServer())
      .post('/transfers')
      .send(payload)
      .expect(200);

    expect(res.body.inserted).toBe(2);
    expect(res.body.duplicates).toBe(1);

    // Verify only 2 rows in DB
    const dataSource = app.get(DataSource);
    const rows = await dataSource.query('SELECT COUNT(*) FROM transfer_events');
    expect(parseInt(rows[0].count, 10)).toBe(2);
  });

  // ── Test 3: Duplicate across two sequential requests → no double-insert ────
  it('Test 3: duplicate across two sequential requests is not double-inserted', async () => {
    const event = {
      event_id: 'seq-dup',
      station_id: 'S1',
      amount: 75,
      status: 'approved',
      created_at: '2024-01-01T00:00:00Z',
    };

    const res1 = await request(app.getHttpServer())
      .post('/transfers')
      .send({ events: [event] })
      .expect(200);

    expect(res1.body).toEqual({ inserted: 1, duplicates: 0 });

    const res2 = await request(app.getHttpServer())
      .post('/transfers')
      .send({ events: [event] })
      .expect(200);

    expect(res2.body).toEqual({ inserted: 0, duplicates: 1 });

    // Totals unchanged
    const summaryRes = await request(app.getHttpServer())
      .get('/stations/S1/summary')
      .expect(200);

    expect(summaryRes.body.events_count).toBe(1);
    expect(parseFloat(summaryRes.body.total_approved_amount)).toBeCloseTo(
      75,
      2,
    );
  });

  // ── Test 4: Out-of-order created_at → same totals ──────────────────────────
  it('Test 4: out-of-order created_at timestamps produce same totals', async () => {
    const events = [
      {
        event_id: 'ord-3',
        station_id: 'S3',
        amount: 30,
        status: 'approved',
        created_at: '2024-03-01T00:00:00Z',
      },
      {
        event_id: 'ord-1',
        station_id: 'S3',
        amount: 10,
        status: 'approved',
        created_at: '2024-01-01T00:00:00Z',
      },
      {
        event_id: 'ord-2',
        station_id: 'S3',
        amount: 20,
        status: 'approved',
        created_at: '2024-02-01T00:00:00Z',
      },
    ];

    await request(app.getHttpServer())
      .post('/transfers')
      .send({ events })
      .expect(200);

    const summaryRes = await request(app.getHttpServer())
      .get('/stations/S3/summary')
      .expect(200);

    expect(summaryRes.body.events_count).toBe(3);
    expect(parseFloat(summaryRes.body.total_approved_amount)).toBeCloseTo(
      60,
      2,
    );
  });

  // ── Test 5: Concurrent POSTs with same event_id → no double-count ──────────
  it('Test 5: concurrent POSTs with same event_id result in exactly 1 insert', async () => {
    const event = {
      event_id: 'concurrent-1',
      station_id: 'S4',
      amount: 500,
      status: 'approved',
      created_at: '2024-01-01T00:00:00Z',
    };

    const [res1, res2] = await Promise.all([
      request(app.getHttpServer())
        .post('/transfers')
        .send({ events: [event] }),
      request(app.getHttpServer())
        .post('/transfers')
        .send({ events: [event] }),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    const totalInserted = res1.body.inserted + res2.body.inserted;
    expect(totalInserted).toBe(1);

    const summaryRes = await request(app.getHttpServer())
      .get('/stations/S4/summary')
      .expect(200);

    expect(summaryRes.body.events_count).toBe(1);
    expect(parseFloat(summaryRes.body.total_approved_amount)).toBeCloseTo(
      500,
      2,
    );
  });

  // ── Test 6: Summary correct events_count + total_approved_amount ───────────
  it('Test 6: summary returns correct events_count and total_approved_amount', async () => {
    const events = [
      {
        event_id: 's5-e1',
        station_id: 'S5',
        amount: 100.5,
        status: 'approved',
        created_at: '2024-01-01T00:00:00Z',
      },
      {
        event_id: 's5-e2',
        station_id: 'S5',
        amount: 200.25,
        status: 'approved',
        created_at: '2024-01-02T00:00:00Z',
      },
      {
        event_id: 's5-e3',
        station_id: 'S5',
        amount: 50.0,
        status: 'pending',
        created_at: '2024-01-03T00:00:00Z',
      },
    ];

    await request(app.getHttpServer())
      .post('/transfers')
      .send({ events })
      .expect(200);

    const summaryRes = await request(app.getHttpServer())
      .get('/stations/S5/summary')
      .expect(200);

    expect(summaryRes.body.station_id).toBe('S5');
    expect(summaryRes.body.events_count).toBe(3);
    expect(parseFloat(summaryRes.body.total_approved_amount)).toBeCloseTo(
      300.75,
      2,
    );
  });

  // ── Test 7: Non-approved status stored but excluded from amount ────────────
  it('Test 7: non-approved statuses are stored but excluded from total_approved_amount', async () => {
    const events = [
      {
        event_id: 's6-approved',
        station_id: 'S6',
        amount: 100,
        status: 'approved',
        created_at: '2024-01-01T00:00:00Z',
      },
      {
        event_id: 's6-pending',
        station_id: 'S6',
        amount: 50,
        status: 'pending',
        created_at: '2024-01-02T00:00:00Z',
      },
      {
        event_id: 's6-rejected',
        station_id: 'S6',
        amount: 75,
        status: 'rejected',
        created_at: '2024-01-03T00:00:00Z',
      },
      {
        event_id: 's6-pending-2',
        station_id: 'S6',
        amount: 25,
        status: 'pending',
        created_at: '2024-01-04T00:00:00Z',
      },
    ];

    const insertRes = await request(app.getHttpServer())
      .post('/transfers')
      .send({ events })
      .expect(200);

    expect(insertRes.body.inserted).toBe(4);

    const summaryRes = await request(app.getHttpServer())
      .get('/stations/S6/summary')
      .expect(200);

    expect(summaryRes.body.events_count).toBe(4);
    expect(parseFloat(summaryRes.body.total_approved_amount)).toBeCloseTo(
      100,
      2,
    );
  });

  // ── Test 8: Missing required field → 400 ──────────────────────────────────
  it('Test 8: missing required field returns 400 with error details', async () => {
    const payloadMissingField = {
      events: [
        {
          station_id: 'S1',
          amount: 100,
          status: 'approved',
          created_at: '2024-01-01T00:00:00Z',
        },
        // event_id is missing
      ],
    };

    const res = await request(app.getHttpServer())
      .post('/transfers')
      .send(payloadMissingField)
      .expect(400);

    expect(res.body.statusCode).toBe(400);
    expect(res.body.message).toBeDefined();
  });

  // ── Test 9: Unknown station → zeroed-out 200 ──────────────────────────────
  it('Test 9: unknown station returns zeroed-out 200 response', async () => {
    const res = await request(app.getHttpServer())
      .get('/stations/UNKNOWN_STATION_XYZ/summary')
      .expect(200);

    expect(res.body.station_id).toBe('UNKNOWN_STATION_XYZ');
    expect(res.body.events_count).toBe(0);
    expect(parseFloat(res.body.total_approved_amount)).toBe(0);
  });
});
