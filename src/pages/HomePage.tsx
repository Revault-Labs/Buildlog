import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  Terminal,
} from 'lucide-react';
import { ContributionHeatmap } from '../components/ContributionHeatmap.tsx';
import { LedIndicator, eventLedToTone, projectStatusToTone } from '../components/LedIndicator.tsx';
import { apiFetch, formatDuration, formatRelativeTime } from '../lib/api.ts';
import { Link } from '../lib/router.tsx';
import type {
  Build,
  CodeChange,
  DevelopmentEvent,
  DevelopmentLog,
  DevelopmentSession,
  HeatmapDay,
  PublicProjectSummary,
} from '../types/buildlog.ts';

interface HomeResponse {
  configured: boolean;
  schemaReady: boolean;
  stats: {
    publicProjects: number;
    activeSessions: number;
    totalEvents: number;
    passingBuilds: number;
  };
  heatmap: HeatmapDay[];
  projects: PublicProjectSummary[];
  recentEvents: Array<
    DevelopmentEvent & {
      project_name: string;
      project_slug: string;
      repository_full_name?: string | null;
    }
  >;
  recentBuilds: Array<Build & { project_name: string; project_slug: string }>;
  activeSessions: Array<DevelopmentSession & { project_name: string; project_slug: string }>;
  recentCodeChanges: Array<CodeChange & { project_name: string; project_slug: string }>;
  latestLogs: Array<DevelopmentLog & { project_name: string; project_slug: string }>;
}

function buildTone(status: Build['status']): 'green' | 'blue' | 'red' | 'gray' {
  if (status === 'successful') return 'green';
  if (status === 'running' || status === 'queued') return 'blue';
  if (status === 'failed') return 'red';
  return 'gray';
}

export function HomePage() {
  const [data, setData] = useState<HomeResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiFetch<HomeResponse>('/api/home')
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
  }, []);

  if (loading) {
    return (
      <main className="mx-auto max-w-[1400px] px-4 sm:px-6 py-8">
        <div className="rounded-none border border-line bg-bg-raised p-8 font-mono text-xs text-muted">
          Loading development activity...
        </div>
      </main>
    );
  }

  const projects = data?.projects ?? [];
  const recentEvents = data?.recentEvents ?? [];
  const recentBuilds = data?.recentBuilds ?? [];
  const activeSessions = data?.activeSessions ?? [];
  const recentCodeChanges = data?.recentCodeChanges ?? [];
  const latestLogs = data?.latestLogs ?? [];
  const stats = data?.stats ?? {
    publicProjects: 0,
    activeSessions: 0,
    totalEvents: 0,
    passingBuilds: 0,
  };

  return (
    <main className="mx-auto max-w-[1400px] px-4 sm:px-6 py-8 space-y-6">
      {/* Compact Developer Overview Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink-strong">
            Development Overview
          </h1>
          <p className="mt-1 text-sm text-muted">
            Real-time GitHub commits, coding-agent telemetry, terminal streams, and CI runs across
            public repositories.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono shrink-0">
          <Link
            to="/activity"
            className="inline-flex items-center gap-1.5 rounded-none border border-line-strong bg-bg-raised px-3 py-1.5 text-ink-strong hover:border-accent/50 hover:bg-bg-sunken transition-colors"
          >
            <span>Activity feed</span>
            <ArrowRight className="h-3.5 w-3.5 text-accent-ink" />
          </Link>
          <Link
            to="/projects"
            className="inline-flex items-center gap-1.5 rounded-none border border-line-strong bg-bg-raised px-3 py-1.5 text-ink-strong hover:border-accent/50 hover:bg-bg-sunken transition-colors"
          >
            <span>All repositories</span>
            <ArrowRight className="h-3.5 w-3.5 text-accent-ink" />
          </Link>
        </div>
      </div>

      {/* 4 Telemetry Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-none border border-line bg-bg-raised px-4 py-3">
          <div className="text-[11px] font-mono uppercase tracking-wider text-muted">
            Public Repositories
          </div>
          <div className="mt-1 text-2xl font-semibold text-ink-strong tabular-nums">
            {stats.publicProjects}
          </div>
        </div>
        <div className="rounded-none border border-line bg-bg-raised px-4 py-3">
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-muted">
            <span>Active Agents</span>
            <LedIndicator
              tone={stats.activeSessions > 0 ? 'blue' : 'gray'}
              pulse={stats.activeSessions > 0}
            />
          </div>
          <div className="mt-1 text-2xl font-semibold text-ink-strong tabular-nums">
            {stats.activeSessions}
          </div>
        </div>
        <div className="rounded-none border border-line bg-bg-raised px-4 py-3">
          <div className="text-[11px] font-mono uppercase tracking-wider text-muted">
            Recorded Events
          </div>
          <div className="mt-1 text-2xl font-semibold text-ink-strong tabular-nums">
            {stats.totalEvents}
          </div>
        </div>
        <div className="rounded-none border border-line bg-bg-raised px-4 py-3">
          <div className="text-[11px] font-mono uppercase tracking-wider text-muted">
            Passing Builds
          </div>
          <div className="mt-1 text-2xl font-semibold text-ink-strong tabular-nums">
            {stats.passingBuilds}
          </div>
        </div>
      </section>

      {/* Contribution Activity Heatmap */}
      <ContributionHeatmap
        days={data?.heatmap ?? []}
        title="Platform development activity"
      />

      {projects.length === 0 ? (
        <section className="rounded-none border border-line bg-bg-raised p-10 text-center">
          <h2 className="text-base font-semibold text-ink-strong">
            No public development activity recorded yet
          </h2>
          <p className="mt-2 max-w-lg mx-auto text-sm text-muted">
            When repositories, GitHub webhooks, or coding-agent sessions publish activity, live
            commits, builds, and terminal output will appear here automatically.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Column: Recent Activity & Repositories */}
          <div className="lg:col-span-7 space-y-6">
            {/* Live Activity Timeline */}
            <section className="rounded-none border border-line bg-bg-raised overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-line bg-bg-sunken/70">
                <h2 className="text-xs font-mono uppercase tracking-wider text-ink-strong">
                  Recent Development Activity
                </h2>
                <Link
                  to="/activity"
                  className="font-mono text-[11px] text-accent-ink hover:underline"
                >
                  View full timeline
                </Link>
              </div>
              {recentEvents.length === 0 ? (
                <div className="p-6 font-mono text-xs text-muted">
                  No public development events recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {recentEvents.slice(0, 14).map((ev) => {
                    const sha =
                      typeof ev.metadata?.['sha'] === 'string' ? ev.metadata['sha'].slice(0, 7) : '';
                    const branch =
                      typeof ev.metadata?.['branch'] === 'string' ? ev.metadata['branch'] : '';
                    const url = typeof ev.metadata?.['url'] === 'string' ? ev.metadata['url'] : '';
                    return (
                      <div
                        key={ev.id}
                        className="px-4 py-3 flex items-start justify-between gap-3 hover:bg-bg-sunken/50 transition-colors"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="pt-1.5">
                            <LedIndicator tone={eventLedToTone(ev.led_status)} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm text-ink-strong break-words leading-snug">
                              {ev.message}
                            </p>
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
                                  className="inline-flex items-center gap-0.5 text-muted hover:text-ink-strong"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-muted whitespace-nowrap shrink-0 tabular-nums">
                          {formatRelativeTime(ev.occurred_at)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Public Repositories List */}
            <section className="rounded-none border border-line bg-bg-raised overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-line bg-bg-sunken/70">
                <h2 className="text-xs font-mono uppercase tracking-wider text-ink-strong">
                  Active Repositories
                </h2>
                <Link
                  to="/projects"
                  className="font-mono text-[11px] text-muted hover:text-ink-strong"
                >
                  {projects.length} public
                </Link>
              </div>
              <div className="divide-y divide-line">
                {projects.slice(0, 8).map((p) => (
                  <div
                    key={p.id}
                    className="px-4 py-3.5 hover:bg-bg-sunken/50 transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Link
                          to={`/projects/${p.slug}`}
                          className="text-sm font-semibold text-ink-strong hover:text-accent-ink transition-colors truncate"
                        >
                          {p.name}
                        </Link>
                        {p.is_sample && (
                          <span className="font-mono text-[10px] text-muted">[sample]</span>
                        )}
                        <LedIndicator
                          tone={projectStatusToTone(p.status_info.status)}
                          label={p.status_info.status}
                          pulse={p.status_info.isAgentActive}
                        />
                      </div>
                      <span className="font-mono text-[11px] text-muted tabular-nums">
                        {formatRelativeTime(p.status_info.lastActivityAt)}
                      </span>
                    </div>
                    {p.description && (
                      <p className="mt-1 text-xs text-muted line-clamp-2">{p.description}</p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-muted">
                      <span className="inline-flex items-center gap-1">
                        <GitBranch className="h-3 w-3" />
                        <span>{p.default_branch || 'main'}</span>
                      </span>
                      {p.repository_full_name && <span>{p.repository_full_name}</span>}
                      {p.latest_commit && (
                        <span className="inline-flex items-center gap-1 text-ink truncate max-w-[280px]">
                          <GitCommitHorizontal className="h-3 w-3 shrink-0 text-accent-ink" />
                          <span>{p.latest_commit.sha.slice(0, 7)}</span>
                          <span className="text-muted truncate">
                            {p.latest_commit.message}
                          </span>
                        </span>
                      )}
                      {p.milestones_total > 0 && (
                        <span className="tabular-nums">
                          {p.milestones_completed}/{p.milestones_total} milestones (
                          {p.overall_progress}%)
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Secondary Column: Active Terminals, Builds, Code Changes, Logs */}
          <div className="lg:col-span-5 space-y-6">
            {/* Active Sessions / Terminal Streams */}
            <section
              className={`rounded-none border bg-bg-raised overflow-hidden ${
                activeSessions.length > 0
                  ? 'border-accent/50'
                  : 'border-line'
              }`}
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-line bg-bg-sunken/70">
                <h2 className="text-xs font-mono uppercase tracking-wider text-ink-strong flex items-center gap-2">
                  <Terminal className="h-3.5 w-3.5 text-accent-ink" />
                  <span>Active Agent & Terminal Sessions</span>
                </h2>
                <LedIndicator
                  tone={activeSessions.length > 0 ? 'blue' : 'gray'}
                  label={activeSessions.length > 0 ? `${activeSessions.length} active` : 'idle'}
                  pulse={activeSessions.length > 0}
                />
              </div>
              {activeSessions.length === 0 ? (
                <div className="p-4 font-mono text-xs text-muted">
                  No active coding-agent or terminal sessions are currently streaming.
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {activeSessions.map((s) => (
                    <div key={s.id} className="px-4 py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to={`/projects/${s.project_slug}?tab=terminal`}
                          className="text-xs font-semibold text-accent-ink hover:underline"
                        >
                          {s.project_name}
                        </Link>
                        <span className="font-mono text-[11px] text-muted tabular-nums">
                          heartbeat {formatRelativeTime(s.last_heartbeat_at)}
                        </span>
                      </div>
                      <p className="text-xs text-ink-strong truncate">{s.task_description}</p>
                      <div className="font-mono text-[11px] text-muted flex flex-wrap items-center gap-x-2">
                        <span>{s.agent_name}</span>
                        <span>·</span>
                        <span>{s.branch}</span>
                        {s.cwd && (
                          <>
                            <span>·</span>
                            <span className="truncate">{s.cwd}</span>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Recent GitHub Actions / CI Builds */}
            <section className="rounded-none border border-line bg-bg-raised overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-line bg-bg-sunken/70">
                <h2 className="text-xs font-mono uppercase tracking-wider text-ink-strong">
                  Recent Builds & Workflows
                </h2>
              </div>
              {recentBuilds.length === 0 ? (
                <div className="p-4 font-mono text-xs text-muted">
                  No CI workflow runs recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {recentBuilds.slice(0, 6).map((b) => {
                    const wfName =
                      typeof b.metadata?.['workflow_name'] === 'string'
                        ? b.metadata['workflow_name']
                        : b.provider;
                    const runNum =
                      typeof b.metadata?.['run_number'] === 'number'
                        ? `#${b.metadata['run_number']}`
                        : '';
                    return (
                      <div key={b.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <LedIndicator
                              tone={buildTone(b.status)}
                              pulse={b.status === 'running'}
                            />
                            <Link
                              to={`/projects/${b.project_slug}?tab=builds`}
                              className="text-xs font-medium text-ink-strong hover:text-accent-ink truncate"
                            >
                              {wfName} {runNum}
                            </Link>
                          </div>
                          <div className="mt-0.5 pl-3.5 font-mono text-[11px] text-muted flex items-center gap-2">
                            <span>{b.project_name}</span>
                            <span>·</span>
                            <span>{b.branch}</span>
                            <span>·</span>
                            <span>{b.commit_sha.slice(0, 7)}</span>
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-muted whitespace-nowrap shrink-0 tabular-nums">
                          {formatDuration(b.started_at, b.completed_at)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Recent Code Changes */}
            <section className="rounded-none border border-line bg-bg-raised overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-line bg-bg-sunken/70">
                <h2 className="text-xs font-mono uppercase tracking-wider text-ink-strong flex items-center gap-2">
                  <FileCode2 className="h-3.5 w-3.5 text-muted" />
                  <span>Recent Code Changes</span>
                </h2>
              </div>
              {recentCodeChanges.length === 0 ? (
                <div className="p-4 font-mono text-xs text-muted">
                  No public file changes recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {recentCodeChanges.slice(0, 6).map((cc) => (
                    <div key={cc.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          to={`/projects/${cc.project_slug}?tab=changes`}
                          className="block font-mono text-xs text-ink hover:text-accent-ink truncate"
                        >
                          {cc.file_path}
                        </Link>
                        <div className="font-mono text-[10px] text-muted flex items-center gap-1.5">
                          <span>{cc.project_name}</span>
                          <span>·</span>
                          <span>{cc.change_type}</span>
                          <span>·</span>
                          <span>{cc.commit_sha.slice(0, 7)}</span>
                        </div>
                      </div>
                      <div className="font-mono text-[11px] whitespace-nowrap shrink-0 tabular-nums">
                        <span className="text-success">+{cc.additions ?? 0}</span>{' '}
                        <span className="text-danger">-{cc.deletions ?? 0}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Latest Development Logs */}
            {latestLogs.length > 0 && (
              <section className="rounded-none border border-line bg-bg-raised overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-line bg-bg-sunken/70">
                  <h2 className="text-xs font-mono uppercase tracking-wider text-ink-strong">
                    Latest Engineering Logs
                  </h2>
                  <Link
                    to="/changelog"
                    className="font-mono text-[11px] text-accent-ink hover:underline"
                  >
                    Changelog
                  </Link>
                </div>
                <div className="divide-y divide-line">
                  {latestLogs.slice(0, 4).map((l) => (
                    <div key={l.id} className="px-4 py-3">
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-muted">
                        <Link
                          to={`/projects/${l.project_slug}?tab=logs`}
                          className="text-accent-ink hover:underline"
                        >
                          {l.project_name}
                        </Link>
                        <span className="tabular-nums">
                          {formatRelativeTime(l.published_at || l.created_at)}
                        </span>
                      </div>
                      <Link
                        to={`/projects/${l.project_slug}?tab=logs`}
                        className="mt-1 block text-xs font-medium text-ink-strong hover:text-accent-ink"
                      >
                        {l.title}
                      </Link>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
