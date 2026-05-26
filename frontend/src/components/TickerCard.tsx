import type { TickerData, Timeframe } from '@/api/types';
import { TimeframeSelector } from '@/components/TimeframeSelector';
import { fmtPrice, fmtPercent, fmtVolume } from '@/lib/format';

interface Props {
  symbol: string;
  ticker: TickerData | null | undefined;
  loading: boolean;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
}

export function TickerCard({
  symbol,
  ticker,
  loading,
  timeframe,
  onTimeframeChange,
}: Props) {
  if (loading && !ticker) {
    return <div className="panel px-3 py-2 text-xs text-ink-dim">Loading {symbol}…</div>;
  }
  if (!ticker) {
    return (
      <div className="panel px-3 py-2 text-xs text-ink-dim">
        No 24h data for {symbol} yet — waiting for first push.
      </div>
    );
  }

  const pct = Number(ticker.priceChangePercent);
  const isUp = pct >= 0;
  const priceTone = isUp ? 'text-up' : 'text-down';

  return (
    <div className="panel flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="text-xs font-semibold text-ink-dim">{symbol}</span>
        <span className={`num text-lg font-semibold leading-none ${priceTone}`}>
          {fmtPrice(ticker.lastPrice)}
        </span>
        <span className={`num text-xs ${priceTone}`}>
          {fmtPercent(pct)} ({fmtPrice(ticker.priceChange)})
        </span>
      </div>

      <TimeframeSelector value={timeframe} onChange={onTimeframeChange} />

      <dl className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-dim">
        <Stat label="H" value={fmtPrice(ticker.high24h)} />
        <Stat label="L" value={fmtPrice(ticker.low24h)} />
        <Stat label="Vol" value={fmtVolume(ticker.volume24h)} />
      </dl>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-1">
      <dt className="uppercase tracking-wide text-ink-mute">{label}</dt>
      <dd className="num text-ink">{value}</dd>
    </div>
  );
}
