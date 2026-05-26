/**
 * DI tokens for health probes. Each subsystem (Postgres, Redis, Binance) provides
 * an implementation of HealthProbe. Keeping the contract minimal lets the health
 * controller stay decoupled from any concrete client.
 */
export interface HealthProbe {
  /** Cheap, non-blocking check. Must not throw — must return false on failure. */
  isHealthy(): boolean | Promise<boolean>;
}

export const POSTGRES_HEALTH = Symbol('POSTGRES_HEALTH');
export const REDIS_HEALTH = Symbol('REDIS_HEALTH');
export const BINANCE_HEALTH = Symbol('BINANCE_HEALTH');
