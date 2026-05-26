import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis, { RedisOptions } from 'ioredis';

import { REDIS_OPTIONS } from './redis.service';

type Handler = (message: object) => void | Promise<void>;

/**
 * Inter-service event bus over Redis Pub/Sub.
 *
 * Architectural role:
 *   IngestionService -> publish('market-updates', event)
 *   AnalyticsService, MarketGateway -> subscribe('market-updates', handler)
 *
 * Connection model: TWO ioredis instances. The Redis protocol forbids issuing
 * non-pub/sub commands on a subscribed connection, so we keep them separate:
 *   - publisher: used only for PUBLISH
 *   - subscriber: used only for SUBSCRIBE / message handling
 *
 * Reconnect: ioredis handles socket-level reconnects automatically. We re-issue
 * SUBSCRIBE commands on the 'ready' event so registered channels survive a flap.
 */
@Injectable()
export class PubSubService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PubSubService.name);
  private readonly publisher: Redis;
  private readonly subscriber: Redis;
  private readonly handlers = new Map<string, Set<Handler>>();

  constructor(@Inject(REDIS_OPTIONS) options: RedisOptions) {
    this.publisher = new Redis({ ...options, lazyConnect: true });
    this.subscriber = new Redis({ ...options, lazyConnect: true });

    this.subscriber.on('message', (channel, message) => {
      this.dispatch(channel, message).catch((err) => {
        this.logger.warn(`PubSub dispatch error on ${channel}: ${(err as Error).message}`);
      });
    });

    this.subscriber.on('ready', () => {
      // Re-subscribe to all channels in case of a reconnect.
      const channels = Array.from(this.handlers.keys());
      if (channels.length > 0) {
        this.subscriber.subscribe(...channels).catch((err) => {
          this.logger.error(`Re-subscribe failed: ${(err as Error).message}`);
        });
      }
    });

    this.publisher.on('error', (err) => {
      this.logger.warn(`PubSub publisher error: ${err.message}`);
    });
    this.subscriber.on('error', (err) => {
      this.logger.warn(`PubSub subscriber error: ${err.message}`);
    });
  }

  async onModuleInit(): Promise<void> {
    await Promise.all([
      this.publisher.connect().catch((e) => this.logger.error(`pub connect: ${e.message}`)),
      this.subscriber.connect().catch((e) => this.logger.error(`sub connect: ${e.message}`)),
    ]);
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([this.publisher.quit(), this.subscriber.quit()]);
  }

  /**
   * Publish a JSON message. Returns the number of receiving subscribers, or 0
   * on failure — callers may log the count for observability.
   */
  async publish(channel: string, message: object): Promise<number> {
    try {
      const payload = JSON.stringify(message);
      return await this.publisher.publish(channel, payload);
    } catch (err) {
      this.logger.warn(`PubSub publish ${channel} failed: ${(err as Error).message}`);
      return 0;
    }
  }

  /**
   * Subscribe a handler to a channel. Idempotent: multiple handlers on the
   * same channel each receive every message.
   */
  async subscribe(channel: string, handler: Handler): Promise<void> {
    const existing = this.handlers.get(channel);
    if (existing) {
      existing.add(handler);
      return;
    }
    this.handlers.set(channel, new Set([handler]));
    try {
      await this.subscriber.subscribe(channel);
      this.logger.log(`Subscribed to channel: ${channel}`);
    } catch (err) {
      this.logger.error(`Subscribe ${channel} failed: ${(err as Error).message}`);
    }
  }

  async unsubscribe(channel: string, handler?: Handler): Promise<void> {
    const set = this.handlers.get(channel);
    if (!set) return;
    if (handler) {
      set.delete(handler);
      if (set.size > 0) return;
    }
    this.handlers.delete(channel);
    try {
      await this.subscriber.unsubscribe(channel);
    } catch (err) {
      this.logger.warn(`Unsubscribe ${channel} failed: ${(err as Error).message}`);
    }
  }

  private async dispatch(channel: string, raw: string): Promise<void> {
    const set = this.handlers.get(channel);
    if (!set || set.size === 0) return;

    let parsed: object;
    try {
      parsed = JSON.parse(raw) as object;
    } catch (err) {
      this.logger.warn(`Bad JSON on ${channel}: ${(err as Error).message}`);
      return;
    }

    // Each handler runs independently — one failing handler must not poison the others.
    await Promise.all(
      Array.from(set).map(async (h) => {
        try {
          await h(parsed);
        } catch (err) {
          this.logger.warn(
            `Handler error on ${channel}: ${(err as Error).message}`,
          );
        }
      }),
    );
  }
}
