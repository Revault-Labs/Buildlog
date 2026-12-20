import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  Hammer,
  LayoutGrid,
  MapPin,
  Megaphone,
  Terminal,
} from 'lucide-react';
import { BuildHistoryPanel } from '../components/BuildHistoryPanel.tsx';
import { CodeChangesPanel } from '../components/CodeChangesPanel.tsx';
import { CommitsPanel } from '../components/CommitsPanel.tsx';
import { ContributionHeatmap } from '../components/ContributionHeatmap.tsx';
import { DevLogsPanel } from '../components/DevLogsPanel.tsx';
import { GitHubActivityPanel } from '../components/GitHubActivityPanel.tsx';
import {
  LedIndicator,
  eventLedToTone,
  projectStatusToTone,
} from '../components/LedIndicator.tsx';
import { LiveTerminalPanel } from '../components/LiveTerminalPanel.tsx';
import {
  apiFetch,
  formatRelativeTime,
  formatTimestamp,
  getAccessToken,
  getOrCreateWatcherId,
} from '../lib/api.ts';
import { Link, useRouter } from '../lib/router.tsx';
import type {
  Announcement,
  Build,
  CodeChange,
  DevelopmentEvent,
  DevelopmentLog,
  Milestone,
  PublicProjectDetail,
} from '../types/buildlog.ts';

type RepoTabId =
  | 'overview'
  | 'terminal'
  | 'activity'
  | 'commits'
  | 'changes'
  | 'builds'
  | 'roadmap'
  | 'logs';

const VALID_TABS = new Set<RepoTabId>([
  'overview',
  'terminal',
  'activity',
  'commits',
  'changes',
  'builds',
  'roadmap',
  'logs',
]);

export function ProjectDashboardPage({ slug }: { slug: string }) {
  const { search } = useRouter();
  const queryParams = new URLSearchParams(search);
  const isPreview = queryParams.get('preview') === '1';
  const requestedTab = queryParams.get('tab') as RepoTabId | null;

  const [activeTab, setActiveTab] = useState<RepoTabId>(
    requestedTab && VALID_TABS.has(requestedTab) ? requestedTab : 'overview',
  );
  const [detail, setDetail] = useState<PublicProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [sseConnected, setSseConnected] = useState(false);

  const [events, setEvents] = useState<DevelopmentEvent[]>([]);
  const [eventsTotal, setEventsTotal] = useState(0);
  const [loadingMoreEvents, setLoadingMoreEvents] = useState(false);

  const [watching, setWatching] = useState(false);
  const [watchersCount, setWatchersCount] = useState(0);
  const [watchPending, setWatchPending] = useState(false);

  useEffect(() => {
    const nextTab = new URLSearchParams(search).get('tab') as RepoTabId | null;
    if (nextTab && VALID_TABS.has(nextTab)) {
      setActiveTab(nextTab);
    }
  }, [search]);

  const selectTab = (tab: RepoTabId) => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    if (tab === 'overview') {
      url.searchParams.delete('tab');
    } else {
      url.searchParams.set('tab', tab);
    }
    window.history.replaceState({}, '', `${url.pathname}${url.search}`);
  };

  const loadProject = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessToken();
      setAuthToken(token);
      const watcherId = getOrCreateWatcherId();
      const params = new URLSearchParams({
        watcher_id: watcherId,
        events_limit: '30',
        events_offset: '0',
      });
      if (isPreview) params.set('preview', '1');

      const data = await apiFetch<PublicProjectDetail>(
        `/api/projects/${encodeURIComponent(slug)}?${params.toString()}`,
        { auth: isPreview },
      );
      setDetail(data);
      setEvents(data.events);
      setEventsTotal(data.events_total);
      setWatching(data.is_watching);
      setWatchersCount(data.project.watchers_count);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load repository');
    } finally {
      setLoading(false);
    }
  }, [slug, isPreview]);

  useEffect(() => {
    loadProject();
  }, [loadProject]);

  // Real-time Server-Sent Events subscription
  useEffect(() => {
    const es = new EventSource(`/api/projects/${encodeURIComponent(slug)}/stream`);

    es.addEventListener('connected', () => setSseConnected(true));
    es.onerror = () => setSseConnected(false);

    es.addEventListener('event', (ev) => {
      try {
        const incoming = JSON.parse(ev.data) as DevelopmentEvent;
        setEvents((prev) => {
          if (prev.some((p) => p.id === incoming.id)) return prev;
          return [incoming, ...prev];
        });
        setEventsTotal((c) => c + 1);
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('code_change', (ev) => {
      try {
        const incoming = JSON.parse(ev.data) as CodeChange;
        setDetail((prev) => {
          if (!prev) return prev;
          if (prev.code_changes.some((c) => c.id === incoming.id)) return prev;
          return { ...prev, code_changes: [incoming, ...prev.code_changes].slice(0, 80) };
        });
      } catch {
        // Ignore
      }
    });

    es.addEventListener('build', (ev) => {
      try {
        const incoming = JSON.parse(ev.data) as Build;
        setDetail((prev) => {
          if (!prev) return prev;
          const idx = prev.builds.findIndex((b) => b.id === incoming.id);
          const nextBuilds =
            idx >= 0
              ? prev.builds.map((b, i) => (i === idx ? incoming : b))
              : [incoming, ...prev.builds];
          return { ...prev, builds: nextBuilds };
        });
      } catch {
        // Ignore
      }
    });

    es.addEventListener('milestone', () => {
      loadProject();
    });

    es.addEventListener('log', (ev) => {
      try {
        const incoming = JSON.parse(ev.data) as DevelopmentLog;
        setDetail((prev) => {
          if (!prev) return prev;
          const idx = prev.development_logs.findIndex((l) => l.id === incoming.id);
          const nextLogs =
            idx >= 0
              ? prev.development_logs.map((l, i) => (i === idx ? incoming : l))
              : [incoming, ...prev.development_logs];
          return { ...prev, development_logs: nextLogs };
        });
      } catch {
        // Ignore
      }
    });

    es.addEventListener('announcement', (ev) => {
      try {
        const incoming = JSON.parse(ev.data) as Announcement;
        setDetail((prev) => {
          if (!prev) return prev;
          const idx = prev.announcements.findIndex((a) => a.id === incoming.id);
          const nextAnn =
            idx >= 0
              ? prev.announcements.map((a, i) => (i === idx ? incoming : a))
              : [incoming, ...prev.announcements];
          return { ...prev, announcements: nextAnn };
        });
      } catch {
        // Ignore
      }
    });

    es.addEventListener('status', () => {
      loadProject();
    });

    return () => {
      es.close();
    };
  }, [slug, loadProject]);

  const handleToggleWatch = async () => {
    if (watchPending) return;
    setWatchPending(true);
    try {
      const res = await apiFetch<{ watching: boolean; watchers_count: number }>(
        `/api/projects/${encodeURIComponent(slug)}/watch`,
        {
          method: 'POST',
          body: JSON.stringify({ watcher_id: getOrCreateWatcherId() }),
        },
      );
      setWatching(res.watching);
      setWatchersCount(res.watchers_count);
    } catch {
      // Ignore watch error
    } finally {
      setWatchPending(false);
    }
  };

  const handleLoadMoreEvents = async () => {
    setLoadingMoreEvents(true);
    try {
      const params = new URLSearchParams({
        limit: '30',
        offset: String(events.length),
      });
      const res = await apiFetch<{ events: DevelopmentEvent[]; total: number }>(
        `/api/projects/${encodeURIComponent(slug)}/events?${params.toString()}`,
      );
      setEvents((prev) => {
        const ids = new Set(prev.map((p) => p.id));
        const additions = res.events.filter((e) => !ids.has(e.id));
        return [...prev, ...additions];
      });
      setEventsTotal(res.total);
    } finally {
      setLoadingMoreEvents(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-[1400px] px-4 sm:px-6 py-8">
        <div className="rounded-none border border-line bg-bg-raised p-8 font-mono text-xs text-muted">
          Loading repository workspace...
        </div>
      </main>
    );
  }

  if (error || !detail) {
    return (
      <main className="mx-auto max-w-[800px] px-4 sm:px-6 py-16 text-center">
        <div className="rounded-none border border-line bg-bg-raised p-10">
          <h1 className="text-xl font-semibold text-ink-strong">Repository unavailable</h1>
          <p className="mt-2 text-sm text-muted">
            {error || 'This repository does not exist or is set to private visibility.'}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              to="/projects"
              className="rounded-none border border-line-strong bg-bg-sunken px-4 py-2 text-xs font-mono text-ink-strong hover:border-accent/50"
            >
              Browse public repositories
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const {
    project,
    owner_name,
    status_info,
    overall_progress,
    milestones,
    commits,
    code_changes,
    development_logs,
    builds,
    announcements,
    terminal_logs,
    sessions,
    heatmap,
    latest_commit,
  } = detail;

  const tabs: Array<{
    id: RepoTabId;
    label: string;
    icon: typeof LayoutGrid;
    count?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'terminal', label: 'Terminal', icon: Terminal, count: terminal_logs.length },
    { id: 'activity', label: 'Activity', icon: Activity, count: eventsTotal },
    { id: 'commits', label: 'Commits', icon: GitCommitHorizontal, count: commits.length },
    { id: 'changes', label: 'Code Changes', icon: FileCode2, count: code_changes.length },
    { id: 'builds', label: 'Builds', icon: Hammer, count: builds.length },
    { id: 'roadmap', label: 'Roadmap', icon: MapPin, count: milestones.length },
    { id: 'logs', label: 'Development Logs', icon: BookOpen, count: development_logs.length },
  ];

  return (
    <main className="mx-auto max-w-[1400px] px-4 sm:px-6 py-6 space-y-6">
      {detail.preview_mode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-none border border-accent/50 bg-accent-bg px-4 py-2 text-xs font-mono">
          <span className="text-accent-ink">
            VISITOR PREVIEW MODE — Viewing draft/private project as authenticated owner.
          </span>
          <Link to="/admin" className="text-ink-strong underline">
            Return to Admin Workspace
          </Link>
        </div>
      )}

      {/* Repository Header & Navigation Tabs */}
      <header className="rounded-none border border-line bg-bg-raised overflow-hidden">
        {project.cover_url && (
          <div className="h-32 sm:h-40 w-full overflow-hidden border-b border-line">
            <img
              src={project.cover_url}
              alt={`${project.name} cover`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        )}

        <div className="p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
            <div className="flex items-start gap-3.5 min-w-0">
              {project.logo_url ? (
                <img
                  src={project.logo_url}
                  alt={project.name}
                  referrerPolicy="no-referrer"
                  className="h-11 w-11 rounded-none object-cover border border-line-strong shrink-0"
                />
              ) : (
                <div className="h-11 w-11 rounded-none bg-bg-sunken border border-line-strong flex items-center justify-center font-mono text-sm font-bold text-accent-ink shrink-0">
                  {project.name.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-xl sm:text-2xl font-semibold text-ink-strong truncate">
                    {project.name}
                  </h1>
                  <span className="font-mono text-xs text-muted">/{project.slug}</span>
                  {project.is_sample && (
                    <span className="font-mono text-[11px] text-muted">[sample]</span>
                  )}
                  <LedIndicator
                    tone={projectStatusToTone(status_info.status)}
                    label={status_info.status}
                    pulse={status_info.isAgentActive}
                  />
                </div>

                <p className="mt-1.5 text-sm text-muted max-w-3xl">
                  {project.description || 'No repository description configured.'}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 font-mono text-xs text-muted">
                  <span>Owner: {owner_name || 'Maintainer'}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-ink">
                    <GitBranch className="h-3.5 w-3.5 text-muted" />
                    <span>{project.default_branch || 'main'}</span>
                  </span>
                  {project.repository_url && (
                    <>
                      <span>·</span>
                      <a
                        href={project.repository_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-accent-ink hover:underline"
                      >
                        <span>{project.repository_full_name || 'GitHub Repository'}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </>
                  )}
                  {latest_commit && (
                    <>
                      <span>·</span>
                      <button
                        type="button"
                        onClick={() => selectTab('commits')}
                        className="inline-flex items-center gap-1 text-ink hover:text-accent-ink cursor-pointer truncate max-w-[320px]"
                      >
                        <GitCommitHorizontal className="h-3.5 w-3.5 text-accent-ink shrink-0" />
                        <span>{latest_commit.sha.slice(0, 7)}</span>
                        <span className="text-muted truncate">{latest_commit.message}</span>
                      </button>
                    </>
                  )}
                  <span>·</span>
                  <span className="tabular-nums">
                    Last activity{' '}
                    {formatRelativeTime(status_info.lastActivityAt || project.updated_at)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="rounded-none border border-line bg-bg-sunken px-3 py-1.5 font-mono text-[11px]">
                <div className="flex items-center gap-2 text-ink-strong">
                  <LedIndicator
                    tone={sseConnected ? 'green' : 'blue'}
                    label={sseConnected ? 'SSE connected' : 'Connecting SSE'}
                  />
                </div>
                <p className="text-muted mt-0.5 max-w-[260px] truncate">{status_info.reason}</p>
              </div>

              <button
                type="button"
                onClick={handleToggleWatch}
                disabled={watchPending}
                className={`inline-flex items-center gap-2 rounded-none border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  watching
                    ? 'border-accent/50 bg-accent-bg text-accent-ink'
                    : 'border-line-strong bg-bg-sunken text-ink-strong hover:border-accent/50'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>{watching ? 'Watching' : 'Watch'}</span>
                <span className="font-mono tabular-nums opacity-80">{watchersCount}</span>
              </button>
            </div>
          </div>
        </div>

        {/* 8 Repository Tabs */}
        <nav
          aria-label="Repository sections"
          className="flex items-center gap-1 overflow-x-auto border-t border-line bg-bg-sunken px-4"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectTab(tab.id)}
                className={`relative inline-flex items-center gap-2 px-3 py-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive ? 'text-ink-strong' : 'text-muted hover:text-ink-strong'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${isActive ? 'text-accent-ink' : ''}`} />
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span className="rounded-none bg-bg-sunken px-1.5 py-0.5 font-mono text-[10px] text-muted tabular-nums">
                    {tab.count}
                  </span>
                )}
                {isActive && (
                  <span
                    className="absolute inset-x-1 bottom-0 h-[2px] bg-accent"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Active Tab Content */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Quick Repository Telemetry Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-none border border-line bg-bg-raised px-4 py-3">
              <div className="font-mono text-[11px] uppercase tracking-wider text-muted">
                Active Agent Session
              </div>
              <div className="mt-1 text-sm font-medium text-ink-strong truncate">
                {status_info.activeSession
                  ? `${status_info.activeSession.agent_name} (${status_info.activeSession.branch})`
                  : 'No active session'}
              </div>
            </div>
            <div className="rounded-none border border-line bg-bg-raised px-4 py-3">
              <div className="font-mono text-[11px] uppercase tracking-wider text-muted">
                Commits Tracked
              </div>
              <div className="mt-1 text-xl font-semibold text-ink-strong tabular-nums">
                {commits.length}
              </div>
            </div>
            <div className="rounded-none border border-line bg-bg-raised px-4 py-3">
              <div className="font-mono text-[11px] uppercase tracking-wider text-muted">
                Workflow Runs
              </div>
              <div className="mt-1 text-xl font-semibold text-ink-strong tabular-nums">
                {builds.length}
              </div>
            </div>
            <div className="rounded-none border border-line bg-bg-raised px-4 py-3">
              <div className="font-mono text-[11px] uppercase tracking-wider text-muted">
                Roadmap Progress
              </div>
              <div className="mt-1 text-xl font-semibold text-accent-ink tabular-nums">
                {overall_progress}%
              </div>
            </div>
          </div>

          {announcements.length > 0 && (
            <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {announcements.map((a) => (
                <div
                  key={a.id}
                  className="rounded-none border border-accent/50 bg-bg-raised p-4"
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-accent-ink">
                    <span className="inline-flex items-center gap-1.5">
                      <Megaphone className="h-3.5 w-3.5" />
                      <span>Announcement</span>
                    </span>
                    <span className="text-muted tabular-nums">
                      {formatTimestamp(a.published_at)}
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-sm font-semibold text-ink-strong">{a.title}</h2>
                  <p className="mt-1 text-xs text-muted whitespace-pre-wrap">{a.content}</p>
                </div>
              ))}
            </section>
          )}

          <ContributionHeatmap days={heatmap} title="Repository activity" />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-6">
              {/* Latest Activity Snapshot */}
              <section className="rounded-none border border-line bg-bg-raised overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-line bg-bg-sunken/70">
                  <h2 className="font-mono text-xs uppercase tracking-wider text-ink-strong">
                    Latest Activity
                  </h2>
                  <button
                    type="button"
                    onClick={() => selectTab('activity')}
                    className="font-mono text-[11px] text-accent-ink hover:underline cursor-pointer"
                  >
                    All {eventsTotal} events
                  </button>
                </div>
                {events.length === 0 ? (
                  <div className="p-6 font-mono text-xs text-muted">
                    No development events recorded yet.
                  </div>
                ) : (
                  <div className="divide-y divide-line">
                    {events.slice(0, 7).map((ev) => (
                      <div key={ev.id} className="px-4 py-3 flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="pt-1.5">
                            <LedIndicator tone={eventLedToTone(ev.led_status)} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm text-ink-strong break-words">{ev.message}</p>
                            <div className="mt-0.5 font-mono text-[11px] text-muted">
                              {ev.source} · {ev.event_type}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-muted shrink-0 tabular-nums">
                          {formatRelativeTime(ev.occurred_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Latest Commits Snapshot */}
              <section className="rounded-none border border-line bg-bg-raised overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-line bg-bg-sunken/70">
                  <h2 className="font-mono text-xs uppercase tracking-wider text-ink-strong">
                    Recent Commits
                  </h2>
                  <button
                    type="button"
                    onClick={() => selectTab('commits')}
                    className="font-mono text-[11px] text-accent-ink hover:underline cursor-pointer"
                  >
                    View commits
                  </button>
                </div>
                {commits.length === 0 ? (
                  <div className="p-6 font-mono text-xs text-muted">
                    No commits recorded yet.
                  </div>
                ) : (
                  <div className="divide-y divide-line">
                    {commits.slice(0, 5).map((c) => (
                      <div key={c.sha} className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-ink-strong truncate">{c.message}</p>
                          <p className="font-mono text-[11px] text-muted">
                            {c.author} · {c.branch} · {formatRelativeTime(c.occurred_at)}
                          </p>
                        </div>
                        <span className="font-mono text-xs text-accent-ink shrink-0">
                          {c.sha.slice(0, 7)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <div className="lg:col-span-5 space-y-6">
              {/* Terminal Quick Summary */}
              <section
                className={`rounded-none border bg-bg-raised overflow-hidden ${
                  status_info.isAgentActive
                    ? 'border-accent/50'
                    : 'border-line'
                }`}
              >
                <div className="flex items-center justify-between px-4 py-3 border-b border-line bg-bg-sunken/70">
                  <h2 className="font-mono text-xs uppercase tracking-wider text-ink-strong">
                    Live Terminal
                  </h2>
                  <button
                    type="button"
                    onClick={() => selectTab('terminal')}
                    className="font-mono text-[11px] text-accent-ink hover:underline cursor-pointer"
                  >
                    Open Terminal Tab
                  </button>
                </div>
                <div className="p-4 space-y-2">
                  <LedIndicator
                    tone={status_info.isAgentActive ? 'blue' : 'gray'}
                    label={
                      status_info.isAgentActive
                        ? `Active stream: ${status_info.activeSession?.agent_name}`
                        : 'Terminal streaming is not connected'
                    }
                    pulse={status_info.isAgentActive}
                  />
                  {terminal_logs.length > 0 ? (
                    <pre className="rounded-none border border-line bg-bg-sunken p-3 font-mono text-[11px] text-ink overflow-x-auto max-h-40">
                      {terminal_logs
                        .slice(-6)
                        .map((t) => t.output.trimEnd())
                        .join('\n')}
                    </pre>
                  ) : (
                    <p className="font-mono text-xs text-muted">
                      No terminal output stored for this session yet.
                    </p>
                  )}
                </div>
              </section>

              {/* Recent Builds Snapshot */}
              <BuildHistoryPanel builds={builds.slice(0, 4)} />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'terminal' && (
        <LiveTerminalPanel
          project={project}
          statusInfo={status_info}
          initialLogs={terminal_logs}
          initialSessions={sessions}
          authToken={isPreview ? authToken : null}
        />
      )}

      {activeTab === 'activity' && (
        <GitHubActivityPanel
          events={events}
          eventsTotal={eventsTotal}
          heatmap={heatmap}
          loadingMore={loadingMoreEvents}
          onLoadMore={handleLoadMoreEvents}
        />
      )}

      {activeTab === 'commits' && (
        <CommitsPanel commits={commits} codeDiffsPublic={project.code_diffs_public} />
      )}

      {activeTab === 'changes' && (
        <CodeChangesPanel
          codeChanges={code_changes}
          codeDiffsPublic={project.code_diffs_public}
        />
      )}

      {activeTab === 'builds' && <BuildHistoryPanel builds={builds} />}

      {activeTab === 'roadmap' && (
        <section className="rounded-none border border-line bg-bg-raised p-5 space-y-5">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-line">
            <div>
              <h2 className="text-base font-semibold text-ink-strong">Project Roadmap</h2>
              <p className="text-xs text-muted">
                Milestone completion derived from persisted roadmap records.
              </p>
            </div>
            <span className="font-mono text-sm text-accent-ink tabular-nums">
              {overall_progress}% complete
            </span>
          </div>

          {milestones.length > 0 && (
            <div className="h-2 w-full rounded-none bg-bg-sunken overflow-hidden">
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${overall_progress}%` }}
              />
            </div>
          )}

          {milestones.length === 0 ? (
            <p className="py-6 font-mono text-xs text-muted">
              No roadmap milestones have been published yet.
            </p>
          ) : (
            <div className="space-y-3">
              {milestones.map((m: Milestone) => (
                <div
                  key={m.id}
                  className="rounded-none border border-line bg-bg-sunken/70 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2 min-w-0">
                      {m.status === 'completed' && (
                        <CheckCircle2 className="h-4 w-4 text-success mt-0.5 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-ink-strong">{m.title}</h3>
                        {m.description && (
                          <p className="mt-1 text-xs text-muted">{m.description}</p>
                        )}
                      </div>
                    </div>
                    <LedIndicator
                      tone={
                        m.status === 'completed'
                          ? 'green'
                          : m.status === 'in_progress'
                            ? 'blue'
                            : m.status === 'blocked'
                              ? 'red'
                              : 'gray'
                      }
                      label={m.status.replace('_', ' ').toUpperCase()}
                    />
                  </div>

                  {Array.isArray(m.related_tasks) && m.related_tasks.length > 0 && (
                    <ul className="space-y-1 pl-2 border-l border-line">
                      {m.related_tasks.map((task) => (
                        <li
                          key={task.id}
                          className="font-mono text-[11px] text-muted flex items-center gap-2"
                        >
                          <span className={task.completed ? 'text-success' : 'text-muted'}>
                            {task.completed ? '[x]' : '[ ]'}
                          </span>
                          <span className={task.completed ? 'line-through opacity-75' : 'text-ink-strong'}>
                            {task.title}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-muted tabular-nums">
                    <span>Priority: {m.priority}</span>
                    <span>
                      {m.progress}%
                      {m.target_date ? ` · Target ${m.target_date}` : ''}
                      {m.completed_at ? ` · Completed ${formatTimestamp(m.completed_at)}` : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'logs' && <DevLogsPanel logs={development_logs} />}
    </main>
  );
}
