import { useMemo, useState } from 'react';
import { usePairs } from '@/hooks/useMarketData';
import { fmtPrice, fmtPercent } from '@/lib/format';

interface LiveTickerSnapshot {
  lastPrice?: string;
  priceChangePercent?: string;
}

interface Props {
  selected: string | null;
  onSelect: (symbol: string) => void;
  liveTickers: Record<string, LiveTickerSnapshot>;
}

export function PairsSidebar({ selected, onSelect, liveTickers }: Props) {
  const { data, isLoading, isError, error } = usePairs();
  const [filter, setFilter] = useState('');

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = filter.trim().toUpperCase();
    if (!q) return data;
    return data.filter(
      (p) =>
        p.symbol.includes(q) ||
        p.baseAsset.toUpperCase().includes(q) ||
        p.quoteAsset.toUpperCase().includes(q),
    );
  }, [data, filter]);

  return (
    <aside className="panel flex h-full w-52 shrink-0 flex-col">
      <div className="border-b border-edge p-2">
        <input
          type="text"
          placeholder="Search…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="w-full rounded bg-bg-raised border border-edge px-2 py-1 text-xs
                     placeholder:text-ink-mute focus:outline-none focus:border-accent"
        />
      </div>

      <div className="flex-1 overflow-y-auto">
        {isLoading && <SidebarMessage>Loading pairs…</SidebarMessage>}
        {isError && <SidebarMessage tone="error">{(error as Error).message}</SidebarMessage>}
        {!isLoading && !isError && filtered.length === 0 && (
          <SidebarMessage>No matches</SidebarMessage>
        )}

        <ul>
          {filtered.map((p) => {
            const live = liveTickers[p.symbol];
            const pct = live?.priceChangePercent;
            const pctNum = pct !== undefined ? Number(pct) : NaN;
            const isUp = !Number.isNaN(pctNum) && pctNum >= 0;
            const isActive = p.symbol === selected;
            return (
              <li key={p.symbol}>
                <button
                  type="button"
                  onClick={() => onSelect(p.symbol)}
                  className={`flex w-full items-center justify-between px-2 py-1.5 text-left
                              transition-colors hover:bg-bg-hover
                              ${isActive ? 'bg-bg-hover border-l-2 border-l-accent pl-[6px]' : 'border-l-2 border-l-transparent'}`}
                >
                  <span className="flex items-baseline gap-1">
                    <span className="text-xs font-medium">{p.baseAsset}</span>
                    <span className="text-[10px] text-ink-mute">/{p.quoteAsset}</span>
                  </span>
                  <span className="flex flex-col items-end leading-tight">
                    <span className="num text-[11px]">
                      {live?.lastPrice ? fmtPrice(live.lastPrice) : '—'}
                    </span>
                    <span
                      className={`num text-[10px] ${Number.isNaN(pctNum) ? 'text-ink-mute' : isUp ? 'text-up' : 'text-down'}`}
                    >
                      {Number.isNaN(pctNum) ? '—' : fmtPercent(pctNum)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}

function SidebarMessage({
  children,
  tone = 'muted',
}: {
  children: React.ReactNode;
  tone?: 'muted' | 'error';
}) {
  return (
    <div
      className={`px-2 py-2 text-xs ${tone === 'error' ? 'text-down' : 'text-ink-dim'}`}
    >
      {children}
    </div>
  );
}
