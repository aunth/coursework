import { useEffect, useRef, useState } from 'react';
import type { ServerMessage, Timeframe } from '@/api/types';

/**
 * WebSocket client for the realtime gateway.
 *
 * Design constraints (mirrored from the server):
 *  - Native `ws` driver expects `{ event, data }` envelope on send.
 *  - Server pushes already-parsed JSON objects with discriminating `type`.
 *
 * Reliability:
 *  - Exponential backoff reconnect with jitter (capped at 30s).
 *  - On every reconnect, the last desired (symbols × timeframes) selection is
 *    re-sent, so the room membership is restored without UI involvement.
 *  - `onMessage` callback is held in a ref so callers don't need to memoize.
 */

export type ConnectionState = 'connecting' | 'open' | 'closed';

const WS_URL =
  (import.meta.env.VITE_WS_URL as string | undefined) ||
  (() => {
    if (typeof window === 'undefined') return 'ws://localhost:3000/ws';
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  })();

interface UseMarketStreamArgs {
  symbols: string[];
  timeframes: Timeframe[];
  onMessage: (msg: ServerMessage) => void;
}

const MAX_BACKOFF_MS = 30_000;
const BASE_BACKOFF_MS = 500;

export function useMarketStream({
  symbols,
  timeframes,
  onMessage,
}: UseMarketStreamArgs): ConnectionState {
  const [state, setState] = useState<ConnectionState>('connecting');
  const wsRef = useRef<WebSocket | null>(null);
  const desiredRef = useRef<{ symbols: string[]; timeframes: Timeframe[] }>({
    symbols: [],
    timeframes: [],
  });
  const onMessageRef = useRef(onMessage);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const closedByCallerRef = useRef(false);

  // Keep the latest onMessage without forcing parents to memoize.
  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  // Push the latest desired subscription when it (or the connection) changes.
  // The native gateway has only an additive `subscribe`; to avoid leaking room
  // memberships across selection changes we send an explicit `unsubscribe` for
  // the previous set first.
  useEffect(() => {
    const prev = desiredRef.current;
    const next = { symbols, timeframes };
    desiredRef.current = next;
    sendUnsubscribe(wsRef.current, prev);
    sendSubscribe(wsRef.current, next);
  }, [symbols, timeframes]);

  useEffect(() => {
    closedByCallerRef.current = false;

    const connect = () => {
      setState('connecting');
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.addEventListener('open', () => {
        reconnectAttemptRef.current = 0;
        setState('open');
        sendSubscribe(ws, desiredRef.current);
      });

      ws.addEventListener('message', (ev: MessageEvent<string | Blob>) => {
        if (typeof ev.data !== 'string') return;
        try {
          const msg = JSON.parse(ev.data) as ServerMessage;
          onMessageRef.current(msg);
        } catch {
          // Server is the only producer here — malformed JSON would be a bug,
          // not something the client can recover from.
        }
      });

      ws.addEventListener('close', () => {
        setState('closed');
        wsRef.current = null;
        if (closedByCallerRef.current) return;
        scheduleReconnect();
      });

      ws.addEventListener('error', () => {
        // Browsers don't expose useful detail here; rely on the close event
        // to drive reconnect. Avoid logging spam in tight reconnect loops.
        try {
          ws.close();
        } catch {
          // best-effort
        }
      });
    };

    const scheduleReconnect = () => {
      const attempt = reconnectAttemptRef.current + 1;
      reconnectAttemptRef.current = attempt;
      const exp = Math.min(BASE_BACKOFF_MS * 2 ** (attempt - 1), MAX_BACKOFF_MS);
      const jitter = Math.random() * exp * 0.2;
      const delay = Math.min(exp + jitter, MAX_BACKOFF_MS);
      reconnectTimerRef.current = window.setTimeout(connect, delay);
    };

    connect();

    return () => {
      closedByCallerRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws && ws.readyState <= WebSocket.OPEN) {
        try {
          ws.close(1000, 'client unmount');
        } catch {
          // best-effort
        }
      }
    };
    // We intentionally do not depend on `symbols`/`timeframes` here:
    // the connection lifecycle is independent of the subscription set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return state;
}

function sendSubscribe(
  ws: WebSocket | null,
  desired: { symbols: string[]; timeframes: Timeframe[] },
): void {
  sendEnvelope(ws, 'subscribe', desired);
}

function sendUnsubscribe(
  ws: WebSocket | null,
  desired: { symbols: string[]; timeframes: Timeframe[] },
): void {
  sendEnvelope(ws, 'unsubscribe', desired);
}

function sendEnvelope(
  ws: WebSocket | null,
  event: 'subscribe' | 'unsubscribe',
  desired: { symbols: string[]; timeframes: Timeframe[] },
): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (desired.symbols.length === 0 || desired.timeframes.length === 0) return;
  ws.send(
    JSON.stringify({
      event,
      data: { symbols: desired.symbols, timeframes: desired.timeframes },
    }),
  );
}
