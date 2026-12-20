import type { EffectiveStatus, EventLedStatus } from '../types/buildlog.ts';

export type LedTone = 'green' | 'blue' | 'amber' | 'red' | 'gray';

const TONE_CLASSES: Record<LedTone, { led: string; text: string }> = {
  green: {
    led: 'bg-success',
    text: 'text-success',
  },
  blue: {
    led: 'bg-accent',
    text: 'text-accent-ink',
  },
  amber: {
    led: 'bg-warning',
    text: 'text-warning',
  },
  red: {
    led: 'bg-danger',
    text: 'text-danger',
  },
  gray: {
    led: 'bg-faint',
    text: 'text-muted',
  },
};

export function eventLedToTone(status?: EventLedStatus): LedTone {
  if (status === 'success') return 'green';
  if (status === 'in_progress') return 'blue';
  if (status === 'failed') return 'red';
  return 'gray';
}

export function projectStatusToTone(status: EffectiveStatus): LedTone {
  if (status === 'LIVE') return 'green';
  if (status === 'BUILDING' || status === 'TESTING' || status === 'DEPLOYING') return 'blue';
  if (status === 'PAUSED') return 'amber';
  return 'gray';
}

export function LedIndicator({
  tone = 'gray',
  label,
  pulse = false,
  className = '',
}: {
  tone?: LedTone;
  label?: string;
  pulse?: boolean;
  className?: string;
}) {
  const cfg = TONE_CLASSES[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${className}`}>
      <span
        className={`h-2 w-2 rounded-none ${cfg.led} ${pulse ? 'animate-pulse' : ''}`}
        aria-hidden="true"
      />
      {label ? (
        <span className={`font-mono text-[11px] font-medium uppercase tracking-[0.1em] ${cfg.text}`}>
          {label}
        </span>
      ) : null}
    </span>
  );
}
