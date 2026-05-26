import { Injectable } from '@nestjs/common';
import { ClassConstructor, plainToInstance } from 'class-transformer';
import { validateOrReject, ValidationError } from 'class-validator';

/**
 * Structured error raised on Binance payload validation failure. Carries a
 * truncated copy of the offending payload so log output stays bounded but
 * remains debuggable.
 */
export class IngestionValidationError extends Error {
  constructor(
    public readonly dto: string,
    public readonly violations: string[],
    public readonly payloadSnippet: string,
  ) {
    super(`Validation failed for ${dto}: ${violations.join('; ')}`);
    this.name = 'IngestionValidationError';
  }
}

@Injectable()
export class ValidationService {
  /**
   * Validate an arbitrary payload against a class-validator-decorated DTO.
   * On success returns a fully-typed instance; on failure throws
   * IngestionValidationError (callers must handle and continue — must not crash).
   */
  async validate<T extends object>(
    cls: ClassConstructor<T>,
    payload: unknown,
  ): Promise<T> {
    const instance = plainToInstance(cls, payload, { enableImplicitConversion: false });
    try {
      await validateOrReject(instance as object, {
        whitelist: true,
        forbidNonWhitelisted: true,
        forbidUnknownValues: false,
        stopAtFirstError: false,
      });
      return instance;
    } catch (err) {
      const errors = Array.isArray(err) ? (err as ValidationError[]) : [err as ValidationError];
      const violations = errors.flatMap((e) => Object.values(e.constraints ?? {}));
      throw new IngestionValidationError(
        cls.name,
        violations,
        truncate(JSON.stringify(payload), 200),
      );
    }
  }
}

function truncate(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max)}...`;
}
