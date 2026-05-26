import { Logger, OnModuleInit } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { IncomingMessage } from 'http';
import WebSocket, { WebSocketServer as WSS } from 'ws';

import { PubSubService } from '@/modules/persistence/redis/pubsub.service';
import { ValidationService } from '@/modules/ingestion/validation.service';
import { MarketEvent } from '@/shared/dto/market-event.dto';
import { RedisChannels } from '@/shared/constants/redis-keys.const';

import { ClientSubscribeDto, ClientUnsubscribeDto } from './dto/client-subscribe.dto';

const MAX_VALIDATION_FAILURES = 3;

interface ClientState {
  id: string;
  ip: string;
  rooms: Set<string>;
  validationFailures: number;
}

/**
 * Layer 4 — WebSocket gateway.
 *
 * Architectural role: pure consumer of Redis Pub/Sub. Does NOT call
 * IngestionService; receives events through `RedisChannels.marketUpdates`
 * and fans out to clients subscribed to the relevant rooms.
 *
 * Rooms (no built-in rooms in the native `ws` driver — we maintain them):
 *   - `room:{symbol}:{timeframe}`  → kline.update events
 *   - `room:ticker:{symbol}`       → ticker.update events
 *   - `room:trade:{symbol}`        → trade.update events (raw trades)
 */
@WebSocketGateway({ path: '/ws' })
export class MarketGateway
  implements OnModuleInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(MarketGateway.name);

  @WebSocketServer()
  private readonly server!: WSS;

  /** room name -> set of connected sockets in that room. */
  private readonly rooms = new Map<string, Set<WebSocket>>();
  /** socket -> per-connection state (rooms it joined, malformed-message counter). */
  private readonly clients = new WeakMap<WebSocket, ClientState>();

  constructor(
    private readonly pubsub: PubSubService,
    private readonly validation: ValidationService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.pubsub.subscribe(RedisChannels.marketUpdates, (msg) =>
      this.fanOut(msg as MarketEvent),
    );
    this.logger.log('MarketGateway subscribed to market-updates');
  }

  // ----- connection lifecycle -----

  handleConnection(client: WebSocket, request: IncomingMessage): void {
    const id = randomId();
    const ip = (request.socket?.remoteAddress ?? 'unknown').toString();
    this.clients.set(client, { id, ip, rooms: new Set(), validationFailures: 0 });
    this.logger.log(`WS client connected: id=${id} ip=${ip}`);
    safeSend(client, { type: 'connected', serverTime: Date.now(), id });
  }

  handleDisconnect(client: WebSocket): void {
    const state = this.clients.get(client);
    if (state) {
      for (const room of state.rooms) this.leaveRoom(room, client);
      this.logger.log(`WS client disconnected: id=${state.id}`);
    }
    this.clients.delete(client);
  }

  // ----- client messages -----

  @SubscribeMessage('subscribe')
  async onSubscribe(
    @MessageBody() body: unknown,
    @ConnectedSocket() client: WebSocket,
  ): Promise<void> {
    const dto = await this.safeValidate(client, ClientSubscribeDto, body);
    if (!dto) return;

    const state = this.clients.get(client);
    if (!state) return;

    for (const symbol of dto.symbols) {
      const upper = symbol.toUpperCase();
      this.joinRoom(`room:ticker:${upper}`, client, state);
      this.joinRoom(`room:trade:${upper}`, client, state);
      for (const tf of dto.timeframes) {
        this.joinRoom(`room:${upper}:${tf}`, client, state);
      }
    }
    safeSend(client, {
      type: 'subscribed',
      symbols: dto.symbols,
      timeframes: dto.timeframes,
    });
  }

  @SubscribeMessage('unsubscribe')
  async onUnsubscribe(
    @MessageBody() body: unknown,
    @ConnectedSocket() client: WebSocket,
  ): Promise<void> {
    const dto = await this.safeValidate(client, ClientUnsubscribeDto, body);
    if (!dto) return;

    const state = this.clients.get(client);
    if (!state) return;

    for (const symbol of dto.symbols) {
      const upper = symbol.toUpperCase();
      this.leaveRoom(`room:ticker:${upper}`, client, state);
      this.leaveRoom(`room:trade:${upper}`, client, state);
      for (const tf of dto.timeframes) {
        this.leaveRoom(`room:${upper}:${tf}`, client, state);
      }
    }
    safeSend(client, { type: 'unsubscribed' });
  }

  // ----- pub/sub fan-out -----

  private fanOut(event: MarketEvent): void {
    switch (event.type) {
      case 'kline': {
        this.broadcast(`room:${event.symbol}:${event.timeframe}`, {
          type: 'kline.update',
          symbol: event.symbol,
          timeframe: event.timeframe,
          candle: event.candle,
        });
        return;
      }
      case 'ticker': {
        this.broadcast(`room:ticker:${event.symbol}`, {
          type: 'ticker.update',
          symbol: event.symbol,
          data: event.data,
        });
        return;
      }
      case 'trade': {
        this.broadcast(`room:trade:${event.symbol}`, {
          type: 'trade.update',
          symbol: event.symbol,
          trade: event.trade,
        });
        return;
      }
    }
  }

  private broadcast(room: string, message: object): void {
    const set = this.rooms.get(room);
    if (!set || set.size === 0) return;
    const json = JSON.stringify(message);
    for (const client of set) {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(json);
        } catch (err) {
          this.logger.warn(`broadcast send failed: ${(err as Error).message}`);
        }
      }
    }
  }

  // ----- room management -----

  private joinRoom(room: string, client: WebSocket, state: ClientState): void {
    let set = this.rooms.get(room);
    if (!set) {
      set = new Set();
      this.rooms.set(room, set);
    }
    set.add(client);
    state.rooms.add(room);
  }

  private leaveRoom(room: string, client: WebSocket, state?: ClientState): void {
    const set = this.rooms.get(room);
    if (set) {
      set.delete(client);
      if (set.size === 0) this.rooms.delete(room);
    }
    state?.rooms.delete(room);
  }

  // ----- validation with three-strikes-out policy -----

  private async safeValidate<T extends object>(
    client: WebSocket,
    cls: { new (): T },
    payload: unknown,
  ): Promise<T | null> {
    try {
      return await this.validation.validate(cls, payload);
    } catch (err) {
      const state = this.clients.get(client);
      if (state) {
        state.validationFailures += 1;
        this.logger.warn(
          `WS client ${state.id} validation failure ${state.validationFailures}/${MAX_VALIDATION_FAILURES}: ${(err as Error).message}`,
        );
        safeSend(client, { type: 'error', message: 'invalid message' });
        if (state.validationFailures >= MAX_VALIDATION_FAILURES) {
          this.logger.warn(`WS client ${state.id} kicked after ${MAX_VALIDATION_FAILURES} bad messages`);
          try {
            client.close(1008, 'Too many invalid messages');
          } catch {
            // best-effort
          }
        }
      }
      return null;
    }
  }
}

function safeSend(client: WebSocket, payload: object): void {
  if (client.readyState !== WebSocket.OPEN) return;
  try {
    client.send(JSON.stringify(payload));
  } catch {
    // best-effort
  }
}

function randomId(): string {
  // 8-byte hex id — sufficient to disambiguate logs without pulling in uuid.
  const buf = new Uint8Array(8);
  for (let i = 0; i < 8; i += 1) buf[i] = Math.floor(Math.random() * 256);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}
