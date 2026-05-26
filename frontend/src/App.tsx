import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { HealthBadge } from '@/components/HealthBadge';
import { PairsSidebar } from '@/components/PairsSidebar';
import { TickerCard } from '@/components/TickerCard';
import { CandleChart } from '@/components/CandleChart';
import { IndicatorsPanel } from '@/components/IndicatorsPanel';

import {
  useCandles,
  useIndicators,
  usePairs,
  useTicker24h,
} from '@/hooks/useMarketData';
import { useMarketStream } from '@/ws/useMarketStream';
import type {
  KlineCandle,
  ServerMessage,
  TickerData,
  Timeframe,
} from '@/api/types';

/**
 * Top-level container.
 *
 * State ownership:
 *  - `selectedSymbol`, `selectedTimeframe` — UI selection.
 *  - `liveTickers` — last ticker push per symbol (powers the sidebar prices).
 *  - `liveKlines` — last kline push per (symbol, timeframe) (chart updates).
 *
 * Why two slices of "live" state instead of pushing into TanStack Query
 * caches: tick rate is high (multiple updates per second per pair), and
 * mutating QueryClient on every event would invalidate downstream
 * subscriptions unnecessarily. The split keeps re-render scope tight.
 */
export default function App() {
  const { data: pairs } = usePairs();

  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [selectedTimeframe, setSelectedTimeframe] = useState<Timeframe>('1m');

  const [liveTickers, setLiveTickers] = useState<Record<string, TickerData>>({});
  const [liveKlines, setLiveKlines] = useState<Record<string, KlineCandle>>({});

  // Auto-select the first pair once available.
  useEffect(() => {
    if (!selectedSymbol && pairs && pairs.length > 0) {
      setSelectedSymbol(pairs[0]!.symbol);
    }
  }, [pairs, selectedSymbol]);

  const queryClient = useQueryClient();

  // We subscribe to all known symbols for tickers (cheap, one push per second)
  // and only the selected (symbol, timeframe) for klines (rendered live).
  const subscribedSymbols = useMemo(() => {
    const set = new Set<string>();
    if (pairs) for (const p of pairs) set.add(p.symbol);
    if (selectedSymbol) set.add(selectedSymbol);
    return Array.from(set);
  }, [pairs, selectedSymbol]);

  const subscribedTimeframes = useMemo(
    () => [selectedTimeframe],
    [selectedTimeframe],
  );

  const handleMessage = useCallback(
    (msg: ServerMessage) => {
      switch (msg.type) {
        case 'ticker.update':
          setLiveTickers((prev) => ({ ...prev, [msg.symbol]: msg.data }));
          // Keep the REST cache for /ticker24h in sync so a remount sees fresh data.
          queryClient.setQueryData(['ticker24h', msg.symbol], msg.data);
          return;
        case 'kline.update':
          setLiveKlines((prev) => ({
            ...prev,
            [klineKey(msg.symbol, msg.timeframe)]: msg.candle,
          }));
          return;
        // connected / subscribed / unsubscribed / error / trade.update — no-op.
        default:
          return;
      }
    },
    [queryClient],
  );

  const wsState = useMarketStream({
    symbols: subscribedSymbols,
    timeframes: subscribedTimeframes,
    onMessage: handleMessage,
  });

  const liveTickersForSidebar = useMemo(() => {
    const out: Record<string, { lastPrice?: string; priceChangePercent?: string }> = {};
    for (const [sym, t] of Object.entries(liveTickers)) {
      out[sym] = { lastPrice: t.lastPrice, priceChangePercent: t.priceChangePercent };
    }
    return out;
  }, [liveTickers]);

  return (
    <div className="flex h-screen flex-col">
      <Header wsState={wsState} />
      <main className="flex flex-1 gap-2 overflow-hidden p-2">
        <PairsSidebar
          selected={selectedSymbol}
          onSelect={setSelectedSymbol}
          liveTickers={liveTickersForSidebar}
        />
        <Workspace
          symbol={selectedSymbol}
          timeframe={selectedTimeframe}
          onTimeframeChange={setSelectedTimeframe}
          liveTicker={selectedSymbol ? liveTickers[selectedSymbol] ?? null : null}
          liveKline={
            selectedSymbol
              ? liveKlines[klineKey(selectedSymbol, selectedTimeframe)] ?? null
              : null
          }
        />
      </main>
    </div>
  );
}

function Header({ wsState }: { wsState: ReturnType<typeof useMarketStream> }) {
  return (
    <header className="flex items-center justify-between border-b border-edge bg-bg-panel px-3 py-1.5">
      <div className="flex items-center gap-1.5">
        <span className="text-accent text-sm font-bold">◆</span>
        <h1 className="text-sm font-semibold tracking-tight">Crypto Monitor</h1>
        <span className="pill bg-bg-raised text-ink-mute">live</span>
      </div>
      <HealthBadge wsState={wsState} />
    </header>
  );
}

interface WorkspaceProps {
  symbol: string | null;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  liveTicker: TickerData | null;
  liveKline: KlineCandle | null;
}

function Workspace({
  symbol,
  timeframe,
  onTimeframeChange,
  liveTicker,
  liveKline,
}: WorkspaceProps) {
  const candlesQ = useCandles(symbol, timeframe);
  const tickerQ = useTicker24h(symbol);
  const indicatorsQ = useIndicators(symbol, timeframe);

  if (!symbol) {
    return (
      <section className="panel flex flex-1 items-center justify-center text-ink-dim">
        Select a trading pair to begin.
      </section>
    );
  }

  const ticker = liveTicker ?? tickerQ.data ?? null;
  const candles = candlesQ.data?.candles ?? [];

  return (
    <section className="flex flex-1 flex-col gap-2 overflow-hidden">
      <TickerCard
        symbol={symbol}
        ticker={ticker}
        loading={tickerQ.isLoading}
        timeframe={timeframe}
        onTimeframeChange={onTimeframeChange}
      />

      <div className="panel min-h-0 flex-1 overflow-hidden">
        {candlesQ.isLoading && (
          <div className="flex h-full items-center justify-center text-sm text-ink-dim">
            Loading candles…
          </div>
        )}
        {candlesQ.isError && (
          <div className="flex h-full items-center justify-center text-sm text-down">
            {(candlesQ.error as Error).message}
          </div>
        )}
        {!candlesQ.isLoading && !candlesQ.isError && candles.length === 0 && (
          <div className="flex h-full items-center justify-center text-sm text-ink-dim">
            No candles yet for {symbol} {timeframe}.
          </div>
        )}
        {candles.length > 0 && <CandleChart candles={candles} live={liveKline} />}
      </div>

      <IndicatorsPanel data={indicatorsQ.data} loading={indicatorsQ.isLoading} />
    </section>
  );
}

function klineKey(symbol: string, tf: string): string {
  return `${symbol}:${tf}`;
}
