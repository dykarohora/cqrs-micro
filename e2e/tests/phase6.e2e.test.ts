import { connect, type NatsConnection } from '@nats-io/transport-node'
import { Client as PgClient } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const runE2E = process.env.RUN_E2E === '1'
const describeE2E = runE2E ? describe : describe.skip

const apiBase = process.env.API_BASE_URL ?? 'http://127.0.0.1:3000'
const workerHttpBase = process.env.WORKER_HTTP_BASE_URL ?? 'http://127.0.0.1:4000'
const natsUrl = process.env.NATS_URL ?? 'nats://127.0.0.1:4222'
const natsSubject = process.env.NATS_SUBJECT ?? 'cqrs.events'

const pg = new PgClient({
  host: process.env.PG_HOST ?? '127.0.0.1',
  port: Number(process.env.PG_PORT ?? 5432),
  database: process.env.PG_DATABASE ?? 'cqrs_micro',
  user: process.env.PG_USER ?? 'postgres',
  password: process.env.PG_PASSWORD ?? 'postgres',
})

let nc: NatsConnection

const encodeEvent = (event: {
  eventId: string
  streamId: string
  streamVersion: number
  eventType: string
  occurredAt: string
  payload: unknown
  metadata?: unknown
}): Uint8Array => new TextEncoder().encode(JSON.stringify(event))

let lastOutboxId = 0

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve: () => void): void => {
    setTimeout(resolve, ms)
  })

const waitUntil = async (condition: () => Promise<boolean>, timeoutMs = 15000): Promise<void> => {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (await condition()) {
      return
    }
    await sleep(300)
  }
  throw new Error(`timeout waiting for condition (${timeoutMs}ms)`)
}

const parseJson = async <T>(res: Response): Promise<T> => {
  const text = await res.text()
  return (text ? JSON.parse(text) : {}) as T
}

const publishOutboxNewEvents = async (): Promise<void> => {
  const rows = await pg.query<{
    outbox_id: number
    event_id: string
    stream_id: string
    stream_version: number
    event_type: string
    payload: unknown
    occurred_at: Date
  }>(
    `
      SELECT outbox_id, event_id, stream_id, stream_version, event_type, payload, occurred_at
      FROM outbox
      WHERE outbox_id > $1
      ORDER BY outbox_id ASC
    `,
    [lastOutboxId],
  )

  for (const row of rows.rows) {
    nc.publish(
      natsSubject,
      encodeEvent({
        eventId: row.event_id,
        streamId: row.stream_id,
        streamVersion: row.stream_version,
        eventType: row.event_type,
        occurredAt: row.occurred_at.toISOString(),
        payload: row.payload,
      }),
    )
    lastOutboxId = row.outbox_id
  }
}

describeE2E('Phase6 E2E', (): void => {
  beforeAll(async (): Promise<void> => {
    await pg.connect()
    nc = await connect({ servers: natsUrl })
  })

  afterAll(async (): Promise<void> => {
    await nc?.drain()
    await pg.end()
  })

  it('正常系: 注文作成→明細追加→確定→出荷→Queryで確認', async (): Promise<void> => {
    const createRes = await fetch(`${apiBase}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ customerId: 'cust-1', orderNumber: `ORD-${Date.now()}` }),
    })
    expect(createRes.status).toBe(201)
    const createJson = await parseJson<{ streamId: string; version: number }>(createRes)
    const orderId = createJson.streamId.replace('Order-', '')

    const addLineRes = await fetch(`${apiBase}/api/orders/${orderId}/lines`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'if-match': `W/"v${createJson.version}"`,
      },
      body: JSON.stringify({
        productId: 'p-1',
        productName: 'Widget',
        quantity: 2,
        unitPrice: 1000,
      }),
    })
    expect(addLineRes.status).toBe(201)
    const addLineJson = await parseJson<{ version: number }>(addLineRes)

    const confirmRes = await fetch(`${apiBase}/api/orders/${orderId}/confirm`, {
      method: 'POST',
      headers: { 'if-match': `W/"v${addLineJson.version}"` },
    })
    expect(confirmRes.status).toBe(201)
    const confirmJson = await parseJson<{ version: number }>(confirmRes)

    const shipRes = await fetch(`${apiBase}/api/orders/${orderId}/ship`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'if-match': `W/"v${confirmJson.version}"`,
      },
      body: JSON.stringify({ trackingNumber: 'TRACK-001' }),
    })
    expect(shipRes.status).toBe(201)

    await publishOutboxNewEvents()

    await waitUntil(async (): Promise<boolean> => {
      const queryRes = await fetch(`${apiBase}/api/orders/${orderId}`)
      if (queryRes.status !== 200) {
        return false
      }
      const queryJson = await parseJson<{ status: string; version: number }>(queryRes)
      return queryJson.status === 'Shipped' && queryJson.version >= 4
    })
  })

  it('重複系: 同一イベント再送でも read model が二重反映されない', async (): Promise<void> => {
    const streamId = `Order-dup-${Date.now()}`
    const eventId = `evt-dup-${Date.now()}`
    const payload = {
      _tag: 'OrderCreated',
      orderId: streamId.replace('Order-', ''),
      customerId: 'dup-customer',
      orderNumber: `DUP-${Date.now()}`,
    }
    await pg.query(
      `
        INSERT INTO events (event_id, stream_id, stream_version, event_type, payload, metadata, occurred_at)
        VALUES ($1, $2, 1, 'OrderCreated', $3::jsonb, '{}'::jsonb, NOW())
      `,
      [eventId, streamId, JSON.stringify(payload)],
    )
    await pg.query(
      `
        INSERT INTO outbox (event_id, stream_id, stream_version, event_type, payload, occurred_at)
        VALUES ($1, $2, 1, 'OrderCreated', $3::jsonb, NOW())
      `,
      [eventId, streamId, JSON.stringify(payload)],
    )

    const envelope = {
      eventId,
      streamId,
      streamVersion: 1,
      eventType: 'OrderCreated',
      occurredAt: new Date().toISOString(),
      payload,
    }
    nc.publish(natsSubject, encodeEvent(envelope))
    nc.publish(natsSubject, encodeEvent(envelope))

    await waitUntil(async (): Promise<boolean> => {
      const rows = await pg.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM processed_events WHERE event_id = $1',
        [eventId],
      )
      return Number(rows.rows[0]?.count ?? 0) === 1
    })
  })

  it('順序乱れ: worker-http push は out-of-order で 500 を返す', async (): Promise<void> => {
    const badStreamId = `Order-oo-${Date.now()}`
    const message = {
      message: {
        messageId: `msg-${Date.now()}`,
        deliveryAttempt: 1,
        publishTime: new Date().toISOString(),
        data: Buffer.from(
          JSON.stringify({
            eventId: `evt-${Date.now()}`,
            streamId: badStreamId,
            streamVersion: 2,
            eventType: 'OrderConfirmed',
            payload: { confirmedAt: new Date().toISOString() },
          }),
        ).toString('base64'),
      },
    }

    const res = await fetch(`${workerHttpBase}/push`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(message),
    })
    expect(res.status).toBe(500)
  })

  it('DLQ系: attempts閾値到達時は 200 で完了扱い', async (): Promise<void> => {
    const badStreamId = `Order-dlq-${Date.now()}`
    const message = {
      message: {
        messageId: `msg-${Date.now()}`,
        deliveryAttempt: 10,
        publishTime: new Date().toISOString(),
        data: Buffer.from(
          JSON.stringify({
            eventId: `evt-${Date.now()}`,
            streamId: badStreamId,
            streamVersion: 2,
            eventType: 'OrderConfirmed',
            payload: { confirmedAt: new Date().toISOString() },
          }),
        ).toString('base64'),
      },
    }

    const res = await fetch(`${workerHttpBase}/push`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(message),
    })
    expect(res.status).toBe(200)
  })
})
