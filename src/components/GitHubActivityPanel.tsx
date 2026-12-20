import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink } from 'lucide-react';
import { formatTimestamp } from '../lib/api.ts';
import type { DevelopmentEvent, HeatmapDay } from '../types/buildlog.ts';
import { ContributionHeatmap } from './ContributionHeatmap.tsx';
import { LedIndicator, eventLedToTone } from './LedIndicator.tsx';

interface GitHubActivityPanelProps {
  events: DevelopmentEvent[];
  eventsTotal: number;
  heatmap: HeatmapDay[];
  loadingMore: boolean;
  onLoadMore: () => void;
}

export function GitHubActivityPanel({
  events,
  eventsTotal,
  heatmap,
  loadingMore,
  onLoadMore,
}: GitHubActivityPanelProps) {
  const [eventFilter, setEventFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (eventFilter !== 'all' && ev.event_type !== eventFilter) return false;
      if (statusFilter !== 'all' && (ev.led_status ?? 'neutral') !== statusFilter) return false;
      return true;
    });
  }, [events, eventFilter, statusFilter]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, DevelopmentEvent[]>();
    for (const ev of filteredEvents) {
      const label = new Date(ev.occurred_at).toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      const arr = groups.get(label) ?? [];
      arr.push(ev);
      groups.set(label, arr);
    }
    return Array.from(groups.entries());
  }, [filteredEvents]);

  return (
    <div className="space-y-5">
      <ContributionHeatmap days={heatmap} title="Repository activity" />

      <div className="flex flex-wrap items-center gap-3 rounded-none border border-line bg-bg-raised p-3">
        <select
          value={eventFilter}
          onChange={(e) => setEventFilter(e.target.value)}
          aria-label="Filter events by type"
          className="rounded-none border border-line-strong bg-bg-sunken px-3 py-1.5 font-mono text-xs text-ink-strong focus:border-accent focus:outline-none"
        >
          <option value="all">All event types</option>
          <option value="commit_pushed">Commit pushed</option>
          <option value="file_modified">File modified</option>
          <option value="pull_request_opened">PR opened</option>
          <option value="pull_request_merged">PR merged</option>
          <option value="branch_created">Branch created</option>
          <option value="agent_started">Agent started</option>
          <option value="task_started">Task started</option>
          <option value="task_completed">Task completed</option>
          <option value="build_started">Build started</option>
          <option value="build_completed">Build completed</option>
          <option value="test_completed">Tests completed</option>
          <option value="deployment_completed">Deployment completed</option>
          <option value="milestone_completed">Milestone completed</option>
          <option value="daily_update_published">Dev log published</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter events by status"
          className="rounded-none border border-line-strong bg-bg-sunken px-3 py-1.5 font-mono text-xs text-ink-strong focus:border-accent focus:outline-none"
        >
          <option value="all">All statuses</option>
          <option value="success">Success</option>
          <option value="in_progress">Running / In progress</option>
          <option value="failed">Failed</option>
          <option value="neutral">Neutral</option>
        </select>

        <span className="ml-auto font-mono text-xs text-muted tabular-nums">
          {filteredEvents.length} shown · {eventsTotal} total
        </span>
      </div>

      {groupedByDate.length === 0 ? (
        <div className="rounded-none border border-line bg-bg-raised p-8 text-center font-mono text-xs text-muted">
          No development activity events match the active filters.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(([dateLabel, items]) => (
            <section
              key={dateLabel}
              className="rounded-none border border-line bg-bg-raised overflow-hidden"
            >
              <div className="px-4 py-2 border-b border-line bg-bg-sunken font-mono text-[11px] uppercase tracking-wider text-muted">
                {dateLabel}
              </div>
              <div className="divide-y divide-line">
                {items.map((ev) => {
                  const expanded = Boolean(expandedIds[ev.id]);
                  const hasMeta = ev.metadata && Object.keys(ev.metadata).length > 0;
                  const url = typeof ev.metadata?.['url'] === 'string' ? ev.metadata['url'] : '';
                  const sha =
                    typeof ev.metadata?.['sha'] === 'string' ? ev.metadata['sha'].slice(0, 7) : '';
                  const branch =
                    typeof ev.metadata?.['branch'] === 'string' ? ev.metadata['branch'] : '';

                  return (
                    <div key={ev.id} className="px-4 py-3 hover:bg-bg-sunken/35 transition-colors">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="pt-1.5">
                            <LedIndicator tone={eventLedToTone(ev.led_status)} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm text-ink-strong break-words">{ev.message}</p>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-muted">
                              <span className="text-accent-ink">{ev.event_type}</span>
                              <span>·</span>
                              <span>{ev.source}</span>
                              {branch && (
                                <>
                                  <span>·</span>
                                  <span>{branch}</span>
                                </>
                              )}
                              {sha && (
                                <>
                                  <span>·</span>
                                  <span className="text-ink">{sha}</span>
                                </>
                              )}
                              {url && (
                                <a
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 hover:text-accent-ink"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  <span>GitHub</span>
                                </a>
                              )}
                              {hasMeta && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedIds((p) => ({ ...p, [ev.id]: !p[ev.id] }))
                                  }
                                  className="inline-flex items-center gap-0.5 hover:text-ink-strong cursor-pointer"
                                >
                                  {expanded ? (
                                    <ChevronDown className="h-3 w-3" />
                                  ) : (
                                    <ChevronRight className="h-3 w-3" />
                                  )}
                                  <span>Details</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-muted whitespace-nowrap shrink-0 tabular-nums">
                          {formatTimestamp(ev.occurred_at)}
                        </span>
                      </div>
                      {expanded && hasMeta && (
                        <pre className="mt-2.5 ml-4 rounded-none border border-line bg-bg-sunken p-3 font-mono text-[11px] text-ink overflow-x-auto">
                          {JSON.stringify(ev.metadata, null, 2)}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {events.length < eventsTotal && (
        <button
          type="button"
          onClick={onLoadMore}
          disabled={loadingMore}
          className="w-full rounded-none border border-line-strong bg-bg-raised py-2.5 font-mono text-xs text-ink-strong hover:border-accent/50 hover:bg-bg-sunken transition-colors cursor-pointer disabled:opacity-50"
        >
          {loadingMore ? 'Loading older events...' : 'Load older events'}
        </button>
      )}
    </div>
  );
}
