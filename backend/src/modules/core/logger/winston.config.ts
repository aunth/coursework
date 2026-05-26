import * as winston from 'winston';
import 'winston-daily-rotate-file';
import { utilities as nestWinstonUtilities } from 'nest-winston';

/**
 * Build the winston logger configuration.
 *
 * dev: pretty console output for human readability.
 * prod / non-dev: JSON line format on console + daily-rotated JSON file in `logs/`.
 *
 * The Logger contract: every NestJS `Logger` call routes here through the
 * `WINSTON_MODULE_NEST_PROVIDER`. No direct `console.log` is allowed in the codebase.
 */
export function buildWinstonConfig(opts: {
  nodeEnv: string;
  logLevel: string;
}): winston.LoggerOptions {
  const { nodeEnv, logLevel } = opts;
  const isDev = nodeEnv === 'development';

  const transports: winston.transport[] = [];

  if (isDev) {
    transports.push(
      new winston.transports.Console({
        format: winston.format.combine(
          winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
          winston.format.ms(),
          nestWinstonUtilities.format.nestLike('crypto-monitor', {
            colors: true,
            prettyPrint: true,
          }),
        ),
      }),
    );
  } else {
    transports.push(
      new winston.transports.Console({
        format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
      }),
      new winston.transports.DailyRotateFile({
        dirname: 'logs',
        filename: 'app-%DATE%.log',
        datePattern: 'YYYY-MM-DD',
        zippedArchive: true,
        maxSize: '20m',
        maxFiles: '14d',
        format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
      }),
    );
  }

  return {
    level: logLevel,
    transports,
    exitOnError: false,
  };
}
