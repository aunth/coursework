import type { HealthStatus } from '@/api/client';
import { useHealth } from '@/hooks/useMarketData';
import type { ConnectionState } from '@/ws/useMarketStream';

interface Props {
  wsState: ConnectionState;
}

const dotColor: Record<'up' | 'down' | 'unknown', string> = {
  up: 'bg-up',
  down: 'bg-down',
  unknown: 'bg-ink-mute',
};

export function HealthBadge({ wsState }: Props) {
  const { data, isError } = useHealth();
  const checks: Record<'postgres' | 'redis' | 'binance', HealthStatus> = isError
    ? { postgres: 'unknown', redis: 'unknown', binance: 'unknown' }
    : {
        postgres: data?.postgres ?? 'unknown',
        redis: data?.redis ?? 'unknown',
        binance: data?.binance ?? 'unknown',
      };

  const wsDot =
    wsState === 'open' ? 'bg-up' : wsState === 'connecting' ? 'bg-accent' : 'bg-down';

  return (
    <div className="flex items-center gap-2 text-[10px] text-ink-dim">
      <Indicator label="ws" cls={wsDot} title={`WebSocket: ${wsState}`} />
      <Indicator label="pg" cls={dotColor[checks.postgres]} title={`Postgres: ${checks.postgres}`} />
      <Indicator label="rd" cls={dotColor[checks.redis]} title={`Redis: ${checks.redis}`} />
      <Indicator label="bn" cls={dotColor[checks.binance]} title={`Binance: ${checks.binance}`} />
    </div>
  );
}

function Indicator({ label, cls, title }: { label: string; cls: string; title: string }) {
  return (
    <span className="inline-flex items-center gap-1.5" title={title}>
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${cls}`} />
      <span className="uppercase tracking-wider">{label}</span>
    </span>
  );
}
