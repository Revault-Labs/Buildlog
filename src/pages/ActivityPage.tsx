import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink } from 'lucide-react';
import { ContributionHeatmap } from '../components/ContributionHeatmap.tsx';
import { LedIndicator, eventLedToTone } from '../components/LedIndicator.tsx';
import { apiFetch, formatTimestamp } from '../lib/api.ts';
import { Link } from '../lib/router.tsx';
import type { DevelopmentEvent, HeatmapDay } from '../types/buildlog.ts';

type GlobalActivityEvent = DevelopmentEvent & {
  project_name: string;
  project_slug: string;
  repository_full_name?: string | null;
};

interface ActivityResponse {
  configured: boolean;
  events: GlobalActivityEvent[];
  total: number;
  heatmap: HeatmapDay[];
  projects: Array<{ id: string; name: string; slug: string }>;
}

const EVENT_TYPE_OPTIONS = [
  { value: 'all', label: 'All event types' },
  { value: 'commit_pushed', label: 'Commits pushed' },
  { value: 'build_started', label: 'Builds started' },
  { value: 'build_completed', label: 'Builds completed' },
  { value: 'deployment_started', label: 'Deployments started' },
  { value: 'deployment_completed', label: 'Deployments completed' },
  { value: 'pull_request_opened', label: 'PRs opened' },
  { value: 'pull_request_merged', label: 'PRs merged' },
  { value: 'branch_created', label: 'Branches created' },
  { value: 'agent_started', label: 'Agent started' },
  { value: 'task_started', label: 'Task started' },
  { value: 'task_completed', label: 'Task completed' },
  { value: 'file_modified', label: 'File modified' },
  { value: 'milestone_completed', label: 'Milestone completed' },
  { value: 'daily_update_published', label: 'Dev log published' },
];

const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'success', label: 'Success (green)' },
  { value: 'in_progress', label: 'In progress (blue)' },
  { value: 'failed', label: 'Failed (red)' },
  { value: 'neutral', label: 'Neutral (gray)' },
];

export function ActivityPage() {
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [projectSlug, setProjectSlug] = useState('');
  const [eventType, setEventType] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [offset, setOffset] = useState(0);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const limit = 25;

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
      event_type: eventType,
      status: statusFilter,
    });
    if (projectSlug) params.set('project', projectSlug);

    apiFetch<ActivityResponse>(`/api/activity?${params.toString()}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [projectSlug, eventType, statusFilter, offset]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, GlobalActivityEvent[]>();
    for (const ev of data?.events ?? []) {
      const dateStr = new Date(ev.occurred_at).toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      const existing = groups.get(dateStr) ?? [];
      existing.push(ev);
      groups.set(dateStr, existing);
    }
    return Array.from(groups.entries());
  }, [data?.events]);

  const total = data?.total ?? 0;

  return (
    <main className="mx-auto max-w-[1400px] px-4 sm:px-6 py-8 space-y-6">
      <div className="border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink-strong">
          Development Activity Timeline
        </h1>
        <p className="mt-1 text-sm text-muted">
          Chronological GitHub commits, pull requests, workflow runs, deployments, and coding-agent
          events across public projects.
        </p>
      </div>

      <ContributionHeatmap
        days={data?.heatmap ?? []}
        title={projectSlug ? `Activity for ${projectSlug}` : 'All public repositories activity'}
      />

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-none border border-line bg-bg-raised p-3">
        <select
          value={projectSlug}
          onChange={(e) => {
            setOffset(0);
            setProjectSlug(e.target.value);
          }}
          aria-label="Filter by repository"
          className="rounded-none border border-line-strong bg-bg-sunken px-3 py-1.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
        >
          <option value="">All public repositories</option>
          {(data?.projects ?? []).map((p) => (
            <option key={p.id} value={p.slug}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={eventType}
          onChange={(e) => {
            setOffset(0);
            setEventType(e.target.value);
          }}
          aria-label="Filter by event type"
          className="rounded-none border border-line-strong bg-bg-sunken px-3 py-1.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
        >
          {EVENT_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setOffset(0);
            setStatusFilter(e.target.value);
          }}
          aria-label="Filter by status"
          className="rounded-none border border-line-strong bg-bg-sunken px-3 py-1.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <span className="ml-auto font-mono text-xs text-muted tabular-nums">
          {total} {total === 1 ? 'event' : 'events'}
        </span>
      </div>

      {/* Chronological Timeline */}
      {loading ? (
        <div className="rounded-none border border-line bg-bg-raised p-8 font-mono text-xs text-muted">
          Loading timeline events...
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="rounded-none border border-line bg-bg-raised p-10 text-center">
          <p className="text-sm font-medium text-ink-strong">No matching activity events</p>
          <p className="mt-1 text-xs text-muted">
            Adjust your filters or wait for connected repositories and agents to publish events.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {groupedByDate.map(([dateLabel, events]) => (
            <section
              key={dateLabel}
              className="rounded-none border border-line bg-bg-raised overflow-hidden"
            >
              <div className="px-4 py-2 border-b border-line bg-bg-sunken/70 font-mono text-[11px] font-medium uppercase tracking-wider text-muted">
                {dateLabel}
              </div>
              <div className="divide-y divide-line">
                {events.map((ev) => {
                  const expanded = Boolean(expandedIds[ev.id]);
                  const hasMetadata = ev.metadata && Object.keys(ev.metadata).length > 0;
                  const url = typeof ev.metadata?.['url'] === 'string' ? ev.metadata['url'] : '';
                  const sha =
                    typeof ev.metadata?.['sha'] === 'string' ? ev.metadata['sha'].slice(0, 7) : '';
                  const branch =
                    typeof ev.metadata?.['branch'] === 'string' ? ev.metadata['branch'] : '';

                  return (
                    <div key={ev.id} className="px-4 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="pt-1.5">
                            <LedIndicator tone={eventLedToTone(ev.led_status)} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm text-ink-strong break-words">{ev.message}</p>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-muted">
                              <Link
                                to={`/projects/${ev.project_slug}`}
                                className="text-accent-ink hover:underline"
                              >
                                {ev.project_name}
                              </Link>
                              <span>·</span>
                              <span>{ev.source}</span>
                              <span>·</span>
                              <span>{ev.event_type}</span>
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
                                  className="inline-flex items-center gap-1 text-muted hover:text-accent-ink"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  <span>GitHub</span>
                                </a>
                              )}
                              {hasMetadata && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedIds((prev) => ({ ...prev, [ev.id]: !prev[ev.id] }))
                                  }
                                  className="inline-flex items-center gap-0.5 text-muted hover:text-ink-strong cursor-pointer"
                                >
                                  {expanded ? (
                                    <ChevronDown className="h-3 w-3" />
                                  ) : (
                                    <ChevronRight className="h-3 w-3" />
                                  )}
                                  <span>Payload</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-muted whitespace-nowrap shrink-0 tabular-nums">
                          {formatTimestamp(ev.occurred_at)}
                        </span>
                      </div>
                      {expanded && hasMetadata && (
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

      {/* Pagination */}
      {total > limit && (
        <div className="flex items-center justify-between pt-2 font-mono text-xs text-muted">
          <span className="tabular-nums">
            Showing {offset + 1}–{Math.min(offset + limit, total)} of {total}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset((v) => Math.max(0, v - limit))}
              className="rounded-none border border-line-strong bg-bg-raised px-3 py-1.5 text-ink-strong hover:bg-bg-sunken disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={offset + limit >= total}
              onClick={() => setOffset((v) => v + limit)}
              className="rounded-none border border-line-strong bg-bg-raised px-3 py-1.5 text-ink-strong hover:bg-bg-sunken disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
