import type { EffectiveStatus } from '../types/buildlog.ts';

const STATUS_STYLE: Record<
  EffectiveStatus,
  { text: string; border: string; bg: string; label: string }
> = {
  LIVE: {
    text: 'text-success',
    border: 'border-success/40',
    bg: 'bg-success-bg',
    label: 'LIVE',
  },
  BUILDING: {
    text: 'text-accent-ink',
    border: 'border-accent/40',
    bg: 'bg-accent-bg',
    label: 'BUILDING',
  },
  TESTING: {
    text: 'text-accent-ink',
    border: 'border-accent/40',
    bg: 'bg-accent-bg',
    label: 'TESTING',
  },
  DEPLOYING: {
    text: 'text-accent-ink',
    border: 'border-accent/40',
    bg: 'bg-accent-bg',
    label: 'DEPLOYING',
  },
  PAUSED: {
    text: 'text-warning',
    border: 'border-warning/40',
    bg: 'bg-warning-bg',
    label: 'PAUSED',
  },
  IDLE: {
    text: 'text-muted',
    border: 'border-line',
    bg: 'bg-bg-sunken',
    label: 'IDLE',
  },
  OFFLINE: {
    text: 'text-faint',
    border: 'border-line',
    bg: 'bg-bg-sunken',
    label: 'OFFLINE',
  },
};

export function StatusIndicator({
  status,
  isLiveStream = false,
}: {
  status: EffectiveStatus;
  isLiveStream?: boolean;
}) {
  const cfg = STATUS_STYLE[status] ?? STATUS_STYLE.OFFLINE;
  const showActiveTelemetryDot = status === 'LIVE' && isLiveStream;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-none border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em] whitespace-nowrap shrink-0 ${cfg.text} ${cfg.border} ${cfg.bg}`}
    >
      {showActiveTelemetryDot && (
        <span
          className="h-1.5 w-1.5 rounded-none bg-success animate-pulse"
          aria-hidden="true"
        />
      )}
      <span>{cfg.label}</span>
    </span>
  );
}
