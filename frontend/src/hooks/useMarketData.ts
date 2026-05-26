import { useQuery } from '@tanstack/react-query';
import { apiGet, getHealth } from '@/api/client';
import type {
  CandlesResponse,
  IndicatorBundle,
  PriceResponse,
  TickerData,
  TradingPair,
  Timeframe,
} from '@/api/types';

export function usePairs() {
  return useQuery({
    queryKey: ['pairs'],
    queryFn: ({ signal }) => apiGet<TradingPair[]>('/pairs', signal),
    staleTime: 60_000,
  });
}

export function useCandles(symbol: string | null, timeframe: Timeframe, limit = 500) {
  return useQuery({
    enabled: !!symbol,
    queryKey: ['candles', symbol, timeframe, limit],
    queryFn: ({ signal }) =>
      apiGet<CandlesResponse>(
        `/candles?symbol=${symbol}&timeframe=${timeframe}&limit=${limit}`,
        signal,
      ),
    // Live updates flow over WS — REST is the cold-start snapshot only.
    staleTime: Infinity,
  });
}

export function useTicker24h(symbol: string | null) {
  return useQuery({
    enabled: !!symbol,
    queryKey: ['ticker24h', symbol],
    queryFn: ({ signal }) => apiGet<TickerData>(`/ticker24h/${symbol}`, signal),
    staleTime: 30_000,
  });
}

export function usePrice(symbol: string | null) {
  return useQuery({
    enabled: !!symbol,
    queryKey: ['price', symbol],
    queryFn: ({ signal }) => apiGet<PriceResponse>(`/price/${symbol}`, signal),
    staleTime: 5_000,
  });
}

export function useIndicators(symbol: string | null, timeframe: Timeframe) {
  return useQuery({
    enabled: !!symbol,
    queryKey: ['indicators', symbol, timeframe],
    queryFn: ({ signal }) =>
      apiGet<IndicatorBundle>(`/indicators/${symbol}?timeframe=${timeframe}`, signal),
    refetchInterval: 15_000,
  });
}

export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: getHealth,
    refetchInterval: 10_000,
    staleTime: 5_000,
  });
}
