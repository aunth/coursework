# Crypto Monitor — Backend

Real-time cryptocurrency monitoring system. NestJS modular monolith implementing
the four-layer architecture from Chapter 2 of the course paper.

## Architecture

```
Layer 1: Data Source
  └─ Binance WebSocket Streams (@trade, @kline, @ticker)
                              ↓
Layer 2: Service Layer
  ├─ IngestionService — validation, normalization, routing
  │     ↓ (three parallel writes — Promise.allSettled)
  │     ├─ batch insert (buffered)  →  PostgreSQL
  │     ├─ write current state      →  Redis (cache)
  │     └─ event stream             →  Redis Pub/Sub "market-updates"
  │
  └─ AnalyticsService — subscriber to Redis Pub/Sub
        ├─ filters: closed klines only
        ├─ reads recent candles from Redis
        ├─ computes SMA(20), SMA(50), RSI(14), PriceChange(24)
        └─ writes indicators → Redis (TTL 5 min)

Layer 3: Storage
  ├─ PostgreSQL 16 — partitioned `candles` (RANGE by open_time, monthly),
  │                  `trading_pairs` (FK target), `audit_logs`
  └─ Redis 7 — three roles:
        ├─ Cache (price:{symbol}, ticker24h:{symbol}, candles:{...}:latest)
        ├─ Indicator store (indicator:{name}:{symbol}:{tf})
        └─ Pub/Sub transport ("market-updates")

Layer 4: Delivery
  ├─ WebSocket gateway (path /ws) — subscribes to Pub/Sub, broadcasts to rooms
  └─ REST API (prefix /api/v1) — reads history from PostgreSQL, indicators
                                  and live state from Redis

Layer 5: React client (separate project)
```

Key architectural rules (don't violate when contributing):

- IngestionService is the single writer to Postgres + Redis cache + Pub/Sub.
- AnalyticsService and the WS gateway are pure consumers of Redis Pub/Sub.
- No internal RxJS event bus between modules. RxJS is used only for
  in-service stream processing (e.g. candle buffering before batch insert).
- The Binance WebSocket client lives inside IngestionModule as a private
  detail — never as a top-level module.
- Indicators are precomputed by AnalyticsService and read from Redis. The
  REST controller never recomputes synchronously.

## Tech stack

- Node.js 20 LTS, TypeScript 5 (strict)
- NestJS 10 + Fastify
- TypeORM 0.3 + PostgreSQL 16 (partitioned `candles` table)
- ioredis (cache + Pub/Sub via separate connections)
- `ws` 8 for the Binance client; `@nestjs/platform-ws` for the client-facing gateway
- RxJS 7 (in-service stream buffering only)
- `technicalindicators` (RSI, SMA, Price Change)
- winston (with `nest-winston`), class-validator, Joi, throttler

## Quick start

```bash
cp .env.example .env
docker-compose up -d            # PostgreSQL + Redis with healthchecks
npm install
npm run migration:run           # apply schema + seed trading_pairs
npm run start:dev               # boots ingestion → analytics → REST/WS
```

Verify: `GET http://localhost:3000/health` should return all three subsystems
`up` after a few seconds.

### Frontend (Layer 5)

The React client lives in `../frontend`. With the backend running:

```bash
cd ../frontend
npm install
npm run dev    # http://localhost:5173 — proxies /api, /health, /ws → :3000
```

See `../frontend/README.md` for details.

## Configuration

All configuration is environment-driven and validated by Joi at boot. The
process refuses to start if any required variable is missing or malformed.

| Variable           | Default                         | Notes                              |
| ------------------ | ------------------------------- | ---------------------------------- |
| `NODE_ENV`         | `development`                   | `development \| test \| production` |
| `PORT`             | `3000`                          |                                    |
| `LOG_LEVEL`        | `info`                          | winston level                      |
| `DATABASE_URL`     | required                        | `postgres://...`                   |
| `REDIS_HOST`       | required                        |                                    |
| `REDIS_PORT`       | required                        |                                    |
| `BINANCE_WS_URL`   | required                        | `wss://stream.binance.com:9443/stream` |
| `BINANCE_REST_URL` | required                        | `https://api.binance.com`          |
| `TRADING_PAIRS`    | required                        | `BTCUSDT,ETHUSDT,...`              |
| `TIMEFRAMES`       | required                        | `1m,5m,15m,1h,4h,1d`               |
| `THROTTLE_TTL`     | `60` (seconds)                  | global rate-limit window           |
| `THROTTLE_LIMIT`   | `100`                           | requests per window per IP         |

## Useful scripts

| Script                     | Purpose                                     |
| -------------------------- | ------------------------------------------- |
| `npm run start:dev`        | Watch-mode dev server                       |
| `npm run build`            | TypeScript build to `dist/`                 |
| `npm run start:prod`       | Run compiled `dist/main.js`                 |
| `npm run lint`             | ESLint + Prettier                           |
| `npm test`                 | Unit + integration                          |
| `npm run test:unit`        | Unit only                                   |
| `npm run test:integration` | testcontainers-driven integration           |
| `npm run test:e2e`         | End-to-end (Postgres + Redis containers)    |
| `npm run test:cov`         | All suites with coverage report             |
| `npm run migration:run`    | Apply pending TypeORM migrations            |
| `npm run migration:revert` | Roll back the latest migration              |

## REST API

Base path `/api/v1`.

| Endpoint                          | Description                                                |
| --------------------------------- | ---------------------------------------------------------- |
| `GET /pairs`                      | All active trading pairs (Postgres)                        |
| `GET /candles?symbol&timeframe&limit&from&to` | OHLCV history (Postgres). limit ≤ 1000        |
| `GET /price/:symbol`              | Last tick (Redis), falls back to latest candle close       |
| `GET /ticker24h/:symbol`          | 24h ticker payload (Redis)                                 |
| `GET /indicators/:symbol?timeframe` | Pre-computed RSI/SMA20/SMA50/PriceChange (Redis)         |
| `GET /health`                     | `{ postgres, redis, binance, timestamp }`                  |

Allowed timeframes for `/candles` and `/indicators`: `1m`, `5m`, `15m`, `1h`,
`4h`, `1d`.

## WebSocket protocol (`ws://host/ws`)

Client → server messages use `{ event, data }`:

```json
{ "event": "subscribe",   "data": { "symbols": ["BTCUSDT"], "timeframes": ["1m"] } }
{ "event": "unsubscribe", "data": { "symbols": ["BTCUSDT"], "timeframes": ["1m"] } }
```

Server → client messages are flat objects with a `type` discriminator:

```json
{ "type": "connected",     "serverTime": 1716501234567, "id": "..." }
{ "type": "subscribed",    "symbols": ["BTCUSDT"], "timeframes": ["1m"] }
{ "type": "kline.update",  "symbol": "BTCUSDT", "timeframe": "1m", "candle": {...} }
{ "type": "ticker.update", "symbol": "BTCUSDT", "data": {...} }
{ "type": "trade.update",  "symbol": "BTCUSDT", "trade": {...} }
{ "type": "error",         "message": "..." }
```

Clients sending three malformed messages in a row are kicked with code `1008`.

## Data flow trace

The supervisor should be able to follow a single tick top-to-bottom by reading
exactly these methods, in order:

1. `BinanceClientService.connect()` — opens the WS, registers the message handler.
2. `IngestionService.handleRawMessage(raw)` — type detection.
3. `ValidationService.validate(BinanceXxxDto, payload)`.
4. `NormalizationService.normalizeXxx(...)` — produces the canonical `MarketEvent`.
5. `RoutingService.route(event)` — `Promise.allSettled` over:
   - `CandleRepository.bufferForBatchInsert(event)` (Postgres)
   - `RedisService.set...(...)` (Redis cache)
   - `PubSubService.publish('market-updates', event)` (Redis Pub/Sub)
6. **External consumers**:
   - `AnalyticsService.onMarketEvent(event)` (closed klines → indicators → Redis)
   - `MarketGateway.fanOut(event)` (rooms → connected clients)

## Testing

```bash
npm run test:unit            # test/unit/**/*.spec.ts — no infra
npm run test:integration     # spins up postgres:16-alpine + redis:7-alpine
npm run test:e2e             # full bootstrap minus IngestionModule
npm run test:cov             # all of the above with merged coverage report
```

The e2e suite intentionally excludes IngestionModule and publishes synthetic
events directly to `market-updates`. This is the most faithful test of the
documented architecture — it proves AnalyticsService and the WS gateway only
depend on Redis Pub/Sub, not on IngestionService.

Coverage target: **≥60% statements**. Current run: ~67% statements, ~69% lines.

## Operational notes

- **Graceful shutdown**: `SIGTERM` → `app.enableShutdownHooks()` → modules'
  `OnModuleDestroy` runs in reverse: WS connections drained, RxJS candle
  buffer completed, Binance WS terminated, Redis connections quit, TypeORM
  pool closed.
- **Reconnect**: Binance WS uses exponential backoff `1s → 2s → 4s → 8s → 16s
  → 30s` capped at 30s; the counter resets after a connection has been stable
  for 60 seconds. After every reconnect (except the first), the last 5 candles
  per pair/timeframe are pulled via REST and replayed through the same
  validate/normalize/route pipeline as live ticks.
- **Partitions**: the initial migration creates 6 monthly partitions for
  `candles` (current UTC month + 5 future months). A maintenance job (out of
  scope) should append new partitions monthly.
- **Logs**: dev = pretty Nest-like console; prod = JSON on stdout + daily-rotated
  JSON file in `logs/` (20 MB / 14 days retention).

## Project layout

```
backend/
├── src/                                 Application source (no co-located tests)
│   ├── main.ts
│   ├── app.module.ts
│   ├── modules/                         core, persistence, ingestion, analytics, api, realtime
│   └── shared/
├── test/
│   ├── unit/                            Unit tests (mirrors src/modules/*)
│   ├── integration/                     testcontainers (Postgres, Redis)
│   └── e2e/                             full app bootstrap, real WS roundtrips
└── migrations/                          TypeORM migrations
```
