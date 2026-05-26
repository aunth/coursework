import type { IndicatorBundle } from '@/api/types';
import { fmtPercent, fmtPrice } from '@/lib/format';

interface Props {
  data: IndicatorBundle | null | undefined;
  loading: boolean;
}

export function IndicatorsPanel({ data, loading }: Props) {
  if (loading && !data) {
    return <div className="panel px-3 py-1.5 text-xs text-ink-dim">Loading indicators…</div>;
  }
  if (!data) {
    return (
      <div className="panel px-3 py-1.5 text-xs text-ink-dim">
        No indicators yet — needs ~50 closed candles.
      </div>
    );
  }

  const rsi = data.rsi?.value;
  const rsiTone =
    rsi === undefined
      ? 'text-ink-dim'
      : rsi >= 70
        ? 'text-down'
        : rsi <= 30
          ? 'text-up'
          : 'text-ink';

  const pcPct = data.priceChange?.percent;
  const pcTone =
    pcPct === undefined ? 'text-ink-dim' : pcPct >= 0 ? 'text-up' : 'text-down';

  return (
    <div className="panel flex flex-wrap items-center gap-x-5 gap-y-1 px-3 py-1.5 text-xs">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-mute">
        {data.timeframe}
      </span>
      <Metric label={`RSI(${data.rsi?.period ?? 14})`}>
        <span className={`num ${rsiTone}`}>{rsi !== undefined ? rsi.toFixed(1) : '—'}</span>
      </Metric>
      <Metric label={`SMA${data.sma20?.period ?? 20}`}>
        <span className="num">{data.sma20 ? fmtPrice(data.sma20.value) : '—'}</span>
      </Metric>
      <Metric label={`SMA${data.sma50?.period ?? 50}`}>
        <span className="num">{data.sma50 ? fmtPrice(data.sma50.value) : '—'}</span>
      </Metric>
      <Metric label={`Δ${data.priceChange?.lookback ?? 24}h`}>
        <span className={`num ${pcTone}`}>
          {pcPct !== undefined ? fmtPercent(pcPct) : '—'}
        </span>
      </Metric>
    </div>
  );
}

function Metric({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="text-[10px] uppercase tracking-wide text-ink-mute">{label}</span>
      {children}
    </div>
  );
}
