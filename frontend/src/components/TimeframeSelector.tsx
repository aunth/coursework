import type { Timeframe } from '@/api/types';
import { TIMEFRAMES } from '@/api/types';

interface Props {
  value: Timeframe;
  onChange: (tf: Timeframe) => void;
}

export function TimeframeSelector({ value, onChange }: Props) {
  return (
    <div className="inline-flex items-center gap-0.5 rounded bg-bg-panel border border-edge p-0.5">
      {TIMEFRAMES.map((tf) => (
        <button
          key={tf}
          type="button"
          onClick={() => onChange(tf)}
          className={tf === value ? 'btn-active' : 'btn-ghost'}
        >
          {tf}
        </button>
      ))}
    </div>
  );
}
