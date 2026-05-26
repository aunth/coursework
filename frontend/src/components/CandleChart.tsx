import { useEffect, useMemo, useRef } from 'react';
import {
  createChart,
  type IChartApi,
  type ISeriesApi,
} from 'lightweight-charts';
import type { CandleRow, KlineCandle } from '@/api/types';
import { buildChartSeries } from '@/lib/candles';

interface Props {
  candles: CandleRow[];
  live?: KlineCandle | null;
}

export function CandleChart({ candles, live }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);

  const seriesData = useMemo(() => buildChartSeries(candles, live), [candles, live]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { color: '#11151c' },
        textColor: '#8b96a9',
        fontSize: 10,
      },
      grid: {
        vertLines: { color: '#1c2230' },
        horzLines: { color: '#1c2230' },
      },
      rightPriceScale: { borderColor: '#222a39' },
      timeScale: {
        borderColor: '#222a39',
        timeVisible: true,
        secondsVisible: false,
        barSpacing: 6,
        minBarSpacing: 3,
        rightOffset: 4,
      },
      crosshair: { mode: 1 },
      autoSize: true,
    });

    const series = chart.addCandlestickSeries({
      upColor: '#26a69a',
      downColor: '#ef5350',
      borderUpColor: '#26a69a',
      borderDownColor: '#ef5350',
      wickUpColor: '#26a69a',
      wickDownColor: '#ef5350',
    });

    chartRef.current = chart;
    seriesRef.current = series;

    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart || seriesData.length === 0) return;

    series.setData(seriesData);

    // Fit by real timestamps so bars sit on a continuous time axis.
    chart.timeScale().fitContent();
  }, [seriesData]);

  return <div ref={containerRef} className="h-full w-full" />;
}
