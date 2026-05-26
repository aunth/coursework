/**
 * Tiny REST client. No interceptor magic — all responses are JSON, all errors
 * surface as ApiError so the UI can render them uniformly.
 */

const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const url = `${API_BASE}/api/v1${path}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) {
    let body: unknown = undefined;
    try {
      body = await res.json();
    } catch {
      // ignore non-JSON error bodies
    }
    throw new ApiError(res.status, extractErrorMessage(body, res.status), body);
  }
  return res.json() as Promise<T>;
}

export type HealthStatus = 'up' | 'down' | 'unknown';

export interface HealthResponse {
  postgres: HealthStatus;
  redis: HealthStatus;
  binance: HealthStatus;
  timestamp: number;
}

function extractErrorMessage(body: unknown, status: number): string {
  if (body && typeof body === 'object' && 'message' in body) {
    const message = (body as { message: unknown }).message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) return message.join(', ');
    if (message != null) return String(message);
  }
  return `HTTP ${status}`;
}

export async function getHealth(): Promise<HealthResponse> {
  const url = `${API_BASE}/health`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  return (await res.json()) as HealthResponse;
}
