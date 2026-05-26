# Crypto Monitor — Frontend

React client (Layer 5) for the real-time cryptocurrency monitoring system.
Consumes the NestJS backend REST API and WebSocket gateway.

## Features

- Trading pair sidebar with live 24h price and change
- Candlestick chart (TradingView `lightweight-charts`) with live kline updates
- 24h ticker summary for the selected pair
- Pre-computed indicators panel (RSI, SMA20, SMA50, 24h price change)
- Backend health badges (Postgres, Redis, Binance, WebSocket)
- WebSocket reconnect with exponential backoff

## Tech stack

- React 18 + TypeScript (strict)
- Vite 5
- Tailwind CSS
- TanStack Query (REST caching)
- lightweight-charts (candlestick rendering)
- Native WebSocket (no extra client library)

## Quick start

Start the backend first (see `../backend/README.md`):

```bash
cd ../backend
docker-compose up -d
npm run migration:run
npm run start:dev
```

Then run the frontend:

```bash
cd frontend
cp .env.example .env   # optional — defaults work with Vite proxy
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

In development, Vite proxies:

| Path | Target |
|------|--------|
| `/api/*` | `http://localhost:3000` |
| `/health` | `http://localhost:3000` |
| `/ws` | `ws://localhost:3000` |

## Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_API_BASE` | _(empty)_ | REST API origin. Leave empty to use same-origin + dev proxy. |
| `VITE_WS_URL` | _(auto)_ | WebSocket URL. Auto-detects from `window.location` when unset. |

For production behind a reverse proxy, serve the built `dist/` and route
`/api`, `/health`, and `/ws` to the backend — same as the Vite dev proxy.

## Scripts

```bash
npm run dev        # dev server on :5173
npm run build      # typecheck + production bundle → dist/
npm run preview    # serve production build locally
npm run typecheck  # tsc only
npm run lint       # ESLint
```

## WebSocket protocol

The client sends NestJS-style envelopes:

```json
{ "event": "subscribe", "data": { "symbols": ["BTCUSDT"], "timeframes": ["1m"] } }
```

Server pushes typed messages:

| Type | Description |
|------|-------------|
| `connected` | Handshake with server time and client id |
| `subscribed` | Ack after room join |
| `kline.update` | Live candle for `(symbol, timeframe)` |
| `ticker.update` | 24h ticker snapshot |
| `trade.update` | Raw trade (not rendered in v1 UI) |
| `error` | Validation failure |

## Project structure

```
src/
  api/           REST client + wire types
  ws/            WebSocket hook (reconnect, subscribe)
  hooks/         TanStack Query hooks
  components/    UI (sidebar, chart, ticker, indicators, health)
  lib/           Formatting helpers
  App.tsx        State orchestration + live update merging
```

## Data flow

1. **Cold start** — REST loads pairs, historical candles, ticker, indicators.
2. **Live** — WebSocket subscribes to all pairs (tickers) and the selected
   `(symbol, timeframe)` (klines).
3. **Merge** — `ticker.update` and `kline.update` events update local React
   state; the chart uses `series.update()` for in-place candle upserts.
