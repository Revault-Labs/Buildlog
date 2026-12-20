import { useMemo, useState } from 'react';
import { BarChart3, Grid3X3, X } from 'lucide-react';
import type { HeatmapDay } from '../types/buildlog.ts';

type ViewMode = 'matrix' | 'velocity';
type WindowWeeks = 12 | 26;

function getLevel(count: number, peak: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (peak <= 4) {
    if (count === 1) return 1;
    if (count === 2) return 2;
    if (count === 3) return 3;
    return 4;
  }
  const ratio = count / peak;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

const LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[var(--hm-0)] border border-line hover:border-line-strong',
  1: 'bg-[var(--hm-1)] border border-accent/20 hover:border-accent/60',
  2: 'bg-[var(--hm-2)] border border-accent/35 hover:border-accent',
  3: 'bg-[var(--hm-3)] border border-accent hover:border-ink-strong',
  4: 'bg-[var(--hm-4)] border border-line-strong hover:brightness-110',
};

const LEGEND_SWATCHES: Array<{ level: 0 | 1 | 2 | 3 | 4; label: string; cls: string }> = [
  { level: 0, label: '0 events', cls: 'bg-[var(--hm-0)] border border-line' },
  { level: 1, label: 'Low', cls: 'bg-[var(--hm-1)] border border-accent/20' },
  { level: 2, label: 'Moderate', cls: 'bg-[var(--hm-2)] border border-accent/35' },
  { level: 3, label: 'High', cls: 'bg-[var(--hm-3)] border border-accent' },
  { level: 4, label: 'Peak', cls: 'bg-[var(--hm-4)] border border-line-strong' },
];

function formatDayLabel(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatShortDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function ContributionHeatmap({
  days,
  title = 'Platform development activity',
  compact = false,
}: {
  days: HeatmapDay[];
  title?: string;
  compact?: boolean;
}) {
  const [viewMode, setViewMode] = useState<ViewMode>('matrix');
  const [windowWeeks, setWindowWeeks] = useState<WindowWeeks>(26);
  const [hovered, setHovered] = useState<{ day: HeatmapDay; col: number; row: number } | null>(null);
  const [pinnedDay, setPinnedDay] = useState<HeatmapDay | null>(null);
  const [highlightLevel, setHighlightLevel] = useState<0 | 1 | 2 | 3 | 4 | null>(null);

  const visibleDays = useMemo(() => {
    if (!days || days.length === 0) return [];
    const sliceLen = windowWeeks * 7;
    return days.length > sliceLen ? days.slice(days.length - sliceLen) : days;
  }, [days, windowWeeks]);

  const {
    weeks,
    monthLabels,
    totalCount,
    activeDays,
    peakDay,
    currentStreak,
    longestStreak,
    dailyAverage,
  } = useMemo(() => {
    if (!visibleDays || visibleDays.length === 0) {
      return {
        weeks: [] as Array<Array<HeatmapDay | null>>,
        monthLabels: [] as Array<{ col: number; label: string }>,
        totalCount: 0,
        activeDays: 0,
        peakDay: null as HeatmapDay | null,
        currentStreak: 0,
        longestStreak: 0,
        dailyAverage: '0.0',
      };
    }

    let total = 0;
    let active = 0;
    let peak: HeatmapDay | null = null;
    let runningStreak = 0;
    let maxStreak = 0;

    for (const d of visibleDays) {
      total += d.count;
      if (d.count > 0) {
        active += 1;
        runningStreak += 1;
        if (runningStreak > maxStreak) maxStreak = runningStreak;
        if (!peak || d.count > peak.count) peak = d;
      } else {
        runningStreak = 0;
      }
    }

    let curStreak = 0;
    for (let i = visibleDays.length - 1; i >= 0; i--) {
      if (visibleDays[i].count > 0) {
        curStreak += 1;
      } else if (i === visibleDays.length - 1) {
        continue;
      } else {
        break;
      }
    }

    const firstDate = new Date(`${visibleDays[0].date}T00:00:00Z`);
    const leadingBlanks = Number.isNaN(firstDate.getTime()) ? 0 : firstDate.getUTCDay();

    const padded: Array<HeatmapDay | null> = [
      ...Array.from({ length: leadingBlanks }, () => null),
      ...visibleDays,
    ];
    while (padded.length % 7 !== 0) {
      padded.push(null);
    }

    const cols: Array<Array<HeatmapDay | null>> = [];
    for (let i = 0; i < padded.length; i += 7) {
      cols.push(padded.slice(i, i + 7));
    }

    const labels: Array<{ col: number; label: string }> = [];
    let lastMonth = -1;
    cols.forEach((colDays, colIdx) => {
      const firstReal = colDays.find((d) => d !== null);
      if (!firstReal) return;
      const dt = new Date(`${firstReal.date}T00:00:00Z`);
      const m = dt.getUTCMonth();
      if (m !== lastMonth) {
        labels.push({
          col: colIdx,
          label: dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
        });
        lastMonth = m;
      }
    });

    return {
      weeks: cols,
      monthLabels: labels,
      totalCount: total,
      activeDays: active,
      peakDay: peak,
      currentStreak: curStreak,
      longestStreak: maxStreak,
      dailyAverage: (total / Math.max(1, visibleDays.length)).toFixed(1),
    };
  }, [visibleDays]);

  const peakCount = peakDay?.count ?? 0;
  const inspectedDay = hovered?.day ?? pinnedDay;

  const weeklyTotals = useMemo(() => {
    return weeks.map((week) => {
      const realDays = week.filter((d): d is HeatmapDay => d !== null);
      const sum = realDays.reduce((acc, d) => acc + d.count, 0);
      const start = realDays[0]?.date ?? '';
      const end = realDays[realDays.length - 1]?.date ?? '';
      return { sum, start, end };
    });
  }, [weeks]);

  const peakWeekSum = useMemo(
    () => weeklyTotals.reduce((m, w) => Math.max(m, w.sum), 0),
    [weeklyTotals],
  );

  return (
    <section
      aria-label={title}
      className="relative overflow-hidden border border-line bg-bg-raised"
    >
      {/* Top Header & Interactive Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 sm:px-5 py-3.5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
          <h3 className="font-display text-sm font-semibold tracking-tight text-ink-strong">{title}</h3>
          <span className="font-mono text-xs text-muted tabular-nums">
            {totalCount} {totalCount === 1 ? 'event' : 'events'} across {activeDays} active{' '}
            {activeDays === 1 ? 'day' : 'days'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Window Range Selector */}
          <div
            role="group"
            aria-label="Time window"
            className="inline-flex items-center border border-line bg-bg-sunken p-0.5 font-mono text-[11px]"
          >
            <button
              type="button"
              onClick={() => setWindowWeeks(12)}
              className={`px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                windowWeeks === 12
                  ? 'bg-invert-bg text-invert-fg'
                  : 'text-muted hover:text-ink-strong'
              }`}
            >
              12w
            </button>
            <button
              type="button"
              onClick={() => setWindowWeeks(26)}
              className={`px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                windowWeeks === 26
                  ? 'bg-invert-bg text-invert-fg'
                  : 'text-muted hover:text-ink-strong'
              }`}
            >
              26w
            </button>
          </div>

          {/* Matrix / Velocity Switcher */}
          <div
            role="group"
            aria-label="Visualization mode"
            className="inline-flex items-center border border-line bg-bg-sunken p-0.5 font-mono text-[11px]"
          >
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'matrix'
                  ? 'bg-invert-bg text-invert-fg'
                  : 'text-muted hover:text-ink-strong'
              }`}
            >
              <Grid3X3 className={`h-3 w-3 ${viewMode === 'matrix' ? '' : 'text-accent-ink'}`} />
              <span>Matrix</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('velocity')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'velocity'
                  ? 'bg-invert-bg text-invert-fg'
                  : 'text-muted hover:text-ink-strong'
              }`}
            >
              <BarChart3 className={`h-3 w-3 ${viewMode === 'velocity' ? '' : 'text-accent-ink'}`} />
              <span>Velocity</span>
            </button>
          </div>
        </div>
      </div>

      {/* Real Computed Telemetry Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-line border-b border-line bg-bg-sunken/60">
        <div className="px-4 sm:px-5 py-2.5">
          <div className="hud-label text-[10px] text-faint">Daily Average</div>
          <div className="mt-0.5 font-mono text-sm font-medium text-ink-strong tabular-nums">
            {dailyAverage} events/day
          </div>
        </div>
        <div className="px-4 sm:px-5 py-2.5">
          <div className="hud-label text-[10px] text-faint">Current Streak</div>
          <div className="mt-0.5 font-mono text-sm font-medium text-ink-strong tabular-nums">
            {currentStreak}d <span className="text-xs text-muted">(best {longestStreak}d)</span>
          </div>
        </div>
        <div className="px-4 sm:px-5 py-2.5">
          <div className="hud-label text-[10px] text-faint">Peak Day</div>
          <div className="mt-0.5 font-mono text-sm font-medium text-accent-ink tabular-nums">
            {peakDay ? `${peakDay.count} on ${formatShortDate(peakDay.date)}` : '—'}
          </div>
        </div>
        <div className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="hud-label text-[10px] text-faint">
              {pinnedDay && !hovered ? 'Pinned Date' : 'Inspected Date'}
            </div>
            <div className="mt-0.5 font-mono text-xs text-ink truncate tabular-nums">
              {inspectedDay
                ? `${inspectedDay.count} ${inspectedDay.count === 1 ? 'event' : 'events'} · ${formatDayLabel(inspectedDay.date)}`
                : 'Hover or click any cell'}
            </div>
          </div>
          {pinnedDay && (
            <button
              type="button"
              onClick={() => setPinnedDay(null)}
              aria-label="Clear pinned date"
              className="p-1 text-muted hover:text-ink-strong hover:bg-bg-sunken cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Visualization Canvas */}
      <div className="px-4 sm:px-5 py-4">
        {viewMode === 'matrix' ? (
          <div className="overflow-x-auto pb-1">
            <div className="min-w-[600px] w-full">
              {/* Month Labels Aligned to Week Columns */}
              <div
                className="grid gap-1 pl-7 mb-1.5 font-mono text-[10px] text-faint"
                style={{ gridTemplateColumns: `repeat(${Math.max(1, weeks.length)}, minmax(0, 1fr))` }}
              >
                {weeks.map((_, colIdx) => {
                  const found = monthLabels.find((m) => m.col === colIdx);
                  return (
                    <div key={colIdx} className="text-left overflow-visible whitespace-nowrap">
                      {found ? found.label : ''}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-stretch gap-2">
                {/* Weekday Axis */}
                <div className="grid grid-rows-7 gap-1 w-5 shrink-0 font-mono text-[10px] text-faint select-none">
                  {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((wd, idx) => (
                    <span
                      key={idx}
                      className={`flex items-center justify-end pr-0.5 transition-colors ${
                        hovered?.row === idx
                          ? 'text-accent-ink font-semibold'
                          : idx % 2 === 1
                            ? 'text-muted'
                            : 'text-faint'
                      }`}
                    >
                      {wd}
                    </span>
                  ))}
                </div>

                {/* Responsive Full-Width LED Cell Matrix */}
                <div
                  className="grid flex-1 gap-1"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, weeks.length)}, minmax(0, 1fr))`,
                  }}
                >
                  {weeks.map((week, colIdx) => {
                    const isColCrosshair = hovered?.col === colIdx;
                    return (
                      <div
                        key={colIdx}
                        className={`grid grid-rows-7 gap-1 transition-opacity duration-150 ${
                          isColCrosshair ? 'bg-accent-bg' : ''
                        }`}
                      >
                        {week.map((day, rowIdx) => {
                          if (!day) {
                            return (
                              <span
                                key={`blank-${colIdx}-${rowIdx}`}
                                className={compact ? 'h-3 w-full' : 'aspect-square w-full'}
                                aria-hidden="true"
                              />
                            );
                          }
                          const level = getLevel(day.count, peakCount);
                          const isPinned = pinnedDay?.date === day.date;
                          const isRowCrosshair = hovered?.row === rowIdx;
                          const dimmedByLegend =
                            highlightLevel !== null && highlightLevel !== level;

                          return (
                            <button
                              key={day.date}
                              type="button"
                              onMouseEnter={() => setHovered({ day, col: colIdx, row: rowIdx })}
                              onFocus={() => setHovered({ day, col: colIdx, row: rowIdx })}
                              onMouseLeave={() => setHovered(null)}
                              onClick={() =>
                                setPinnedDay((prev) =>
                                  prev?.date === day.date ? null : day,
                                )
                              }
                              aria-label={`${day.count} events on ${day.date}`}
                              className={`${compact ? 'h-3' : 'aspect-square'} w-full rounded-none transition-all duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent cursor-pointer ${
                                LEVEL_CLASSES[level]
                              } ${
                                isPinned
                                  ? 'ring-2 ring-ink-strong scale-105 z-10'
                                  : isRowCrosshair || isColCrosshair
                                    ? 'brightness-110'
                                    : ''
                              } ${dimmedByLegend ? 'opacity-20' : 'opacity-100'} hover:scale-110 hover:z-10`}
                            />
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Velocity & Weekly Cadence View */
          <div className="space-y-3">
            <div className="overflow-x-auto pb-1">
              <div className="min-w-[600px] w-full">
                <div className="relative h-36 flex items-end gap-[2px] border-b border-line pt-3">
                  <div
                    className="pointer-events-none absolute inset-x-0 top-1/3 border-t border-dashed border-line"
                    aria-hidden="true"
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 top-2/3 border-t border-dashed border-line"
                    aria-hidden="true"
                  />

                  {visibleDays.map((day, idx) => {
                    const heightPct =
                      peakCount > 0 ? Math.max(day.count > 0 ? 10 : 2, (day.count / peakCount) * 100) : 2;
                    const level = getLevel(day.count, peakCount);
                    const isPinned = pinnedDay?.date === day.date;
                    const barColor =
                      level === 0
                        ? 'bg-[var(--hm-0)]'
                        : level === 1
                          ? 'bg-[var(--hm-1)]'
                          : level === 2
                            ? 'bg-[var(--hm-2)]'
                            : level === 3
                              ? 'bg-[var(--hm-3)]'
                              : 'bg-[var(--hm-4)]';

                    return (
                      <button
                        key={day.date}
                        type="button"
                        onMouseEnter={() =>
                          setHovered({ day, col: Math.floor(idx / 7), row: idx % 7 })
                        }
                        onFocus={() =>
                          setHovered({ day, col: Math.floor(idx / 7), row: idx % 7 })
                        }
                        onMouseLeave={() => setHovered(null)}
                        onClick={() =>
                          setPinnedDay((prev) => (prev?.date === day.date ? null : day))
                        }
                        aria-label={`${day.count} events on ${day.date}`}
                        style={{ height: `${heightPct}%` }}
                        className={`flex-1 min-w-[2px] rounded-none transition-all duration-150 hover:brightness-110 focus-visible:outline-none cursor-pointer ${barColor} ${
                          isPinned ? 'ring-1 ring-ink-strong' : ''
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Weekly rollup strip underneath */}
                <div
                  className="mt-2 grid gap-1 font-mono text-[10px] text-faint tabular-nums"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, weeklyTotals.length)}, minmax(0, 1fr))`,
                  }}
                >
                  {weeklyTotals.map((w, idx) => (
                    <div key={idx} className="text-center">
                      <div
                        className="mx-auto h-1 bg-accent/20 mb-1 overflow-hidden"
                        title={
                          w.start ? `Week of ${formatShortDate(w.start)}: ${w.sum} events` : undefined
                        }
                      >
                        <div
                          className="h-full bg-accent"
                          style={{
                            width: `${peakWeekSum > 0 ? Math.round((w.sum / peakWeekSum) * 100) : 0}%`,
                          }}
                        />
                      </div>
                      <span className={w.sum > 0 ? 'text-ink' : 'text-faint'}>
                        {w.sum > 0 ? w.sum : '·'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Footer Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 sm:px-5 py-2.5 font-mono text-[11px] text-muted">
        <span>
          {visibleDays.length > 0
            ? `${formatShortDate(visibleDays[0].date)} — ${formatShortDate(visibleDays[visibleDays.length - 1].date)}`
            : 'No activity dates loaded'}
        </span>

        <div className="flex items-center gap-1.5">
          <span className="mr-1">Intensity</span>
          <span>Less</span>
          {LEGEND_SWATCHES.map((sw) => {
            const active = highlightLevel === sw.level;
            return (
              <button
                key={sw.level}
                type="button"
                title={`Filter cells: ${sw.label}`}
                aria-label={`Highlight ${sw.label} cells`}
                onClick={() =>
                  setHighlightLevel((prev) => (prev === sw.level ? null : sw.level))
                }
                className={`h-3 w-3 rounded-none transition-transform cursor-pointer ${sw.cls} ${
                  active ? 'ring-1 ring-ink-strong scale-125' : 'hover:scale-110'
                }`}
              />
            );
          })}
          <span>More</span>
          {highlightLevel !== null && (
            <button
              type="button"
              onClick={() => setHighlightLevel(null)}
              className="ml-2 text-accent-ink hover:underline cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
