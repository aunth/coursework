import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Logger, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';

import { AppModule } from './app.module';
import { APP_CONFIG } from './modules/core/config/app-config.constants';

/**
 * Application entry point.
 *
 * Architecture note: we use Fastify (not Express) per Chapter 2 of the course paper —
 * lower per-request overhead matters because the REST API serves both the React client
 * and the system's own monitoring consumers.
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ trustProxy: true }),
    { bufferLogs: true },
  );

  app.useLogger(app.get(WINSTON_MODULE_NEST_PROVIDER));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // Native `ws` driver — chosen for parity with the Binance client and lower memory
  // footprint than socket.io for the read-heavy fan-out workload.
  app.useWebSocketAdapter(new WsAdapter(app));

  app.setGlobalPrefix('api/v1', { exclude: ['health'] });
  app.enableCors({ origin: true, credentials: true });
  app.enableShutdownHooks();

  const config = app.get(APP_CONFIG);
  await app.listen(config.port, '0.0.0.0');
  Logger.log(`Crypto monitor backend listening on :${config.port}`, 'Bootstrap');
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Fatal bootstrap error', err);
  process.exit(1);
});
