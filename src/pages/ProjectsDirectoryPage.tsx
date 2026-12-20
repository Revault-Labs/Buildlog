import { useEffect, useState } from 'react';
import { ExternalLink, Eye, GitBranch, GitCommitHorizontal, Search } from 'lucide-react';
import { LedIndicator, projectStatusToTone } from '../components/LedIndicator.tsx';
import { apiFetch, formatRelativeTime } from '../lib/api.ts';
import { Link } from '../lib/router.tsx';
import type { PublicProjectSummary } from '../types/buildlog.ts';

const STATUS_FILTERS = ['ALL', 'LIVE', 'BUILDING', 'TESTING', 'IDLE', 'OFFLINE'];

export function ProjectsDirectoryPage() {
  const [projects, setProjects] = useState<PublicProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (statusFilter !== 'ALL') params.set('status', statusFilter);

      apiFetch<{ projects: PublicProjectSummary[] }>(`/api/projects?${params.toString()}`)
        .then((res) => {
          if (active) setProjects(res.projects ?? []);
        })
        .catch(() => {
          if (active) setProjects([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 140);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, statusFilter]);

  return (
    <main className="mx-auto max-w-[1400px] px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink-strong">
            Public Repositories
          </h1>
          <p className="mt-1 text-sm text-muted">
            Browse public software projects with live commits, CI builds, coding-agent telemetry,
            and terminal streams.
          </p>
        </div>
        <span className="font-mono text-xs text-muted tabular-nums">
          {projects.length} {projects.length === 1 ? 'repository' : 'repositories'}
        </span>
      </div>

      {/* Repository Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a repository by name, slug, or owner/repo..."
            className="w-full rounded-none border border-line-strong bg-bg-raised pl-9 pr-3 py-2 text-sm text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`rounded-none border px-2.5 py-1.5 font-mono text-[11px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                statusFilter === s
                  ? 'border-accent/50 bg-accent-bg text-accent-ink'
                  : 'border-line bg-bg-raised text-muted hover:text-ink-strong hover:bg-bg-sunken'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Repository List */}
      {loading ? (
        <div className="rounded-none border border-line bg-bg-raised p-8 font-mono text-xs text-muted">
          Loading repositories...
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-none border border-line bg-bg-raised p-10 text-center">
          <h2 className="text-base font-semibold text-ink-strong">No repositories found</h2>
          <p className="mt-1 text-xs text-muted">
            {query || statusFilter !== 'ALL'
              ? 'No public projects matched your current search or status filter.'
              : 'No public repositories have been published yet.'}
          </p>
        </div>
      ) : (
        <div className="rounded-none border border-line bg-bg-raised divide-y divide-line">
          {projects.map((p) => (
            <div
              key={p.id}
              className="px-5 py-4 hover:bg-bg-sunken/50 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  {p.logo_url ? (
                    <img
                      src={p.logo_url}
                      alt={p.name}
                      className="h-6 w-6 rounded-none border border-line-strong object-cover shrink-0"
                    />
                  ) : (
                    <span className="flex h-6 w-6 items-center justify-center rounded-none border border-line-strong bg-bg-sunken font-mono text-[10px] font-bold text-accent-ink shrink-0">
                      {p.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <Link
                    to={`/projects/${p.slug}`}
                    className="text-base font-semibold text-ink-strong hover:text-accent-ink transition-colors"
                  >
                    {p.name}
                  </Link>
                  <span className="font-mono text-xs text-muted">/{p.slug}</span>
                  {p.is_sample && (
                    <span className="font-mono text-[11px] text-muted">[sample]</span>
                  )}
                  <LedIndicator
                    tone={projectStatusToTone(p.status_info.status)}
                    label={p.status_info.status}
                    pulse={p.status_info.isAgentActive}
                  />
                </div>

                {p.description && (
                  <p className="text-sm text-muted line-clamp-2">{p.description}</p>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-muted">
                  <span className="inline-flex items-center gap-1">
                    <GitBranch className="h-3.5 w-3.5" />
                    <span>{p.default_branch || 'main'}</span>
                  </span>

                  {p.repository_full_name && p.repository_url ? (
                    <a
                      href={p.repository_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-accent-ink"
                    >
                      <span>{p.repository_full_name}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : p.repository_full_name ? (
                    <span>{p.repository_full_name}</span>
                  ) : null}

                  {p.status_info.activeSession && (
                    <span>Agent: {p.status_info.activeSession.agent_name}</span>
                  )}

                  {p.latest_commit && (
                    <span className="inline-flex items-center gap-1 text-ink truncate max-w-[340px]">
                      <GitCommitHorizontal className="h-3.5 w-3.5 text-accent-ink shrink-0" />
                      <span>{p.latest_commit.sha.slice(0, 7)}</span>
                      <span className="text-muted truncate">{p.latest_commit.message}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-2 shrink-0 font-mono text-xs text-muted tabular-nums">
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1">
                    <Eye className="h-3.5 w-3.5" />
                    <span>{p.watchers_count}</span>
                  </span>
                  <span>
                    {p.milestones_completed}/{p.milestones_total} milestones ({p.overall_progress}%)
                  </span>
                </div>
                <span>Updated {formatRelativeTime(p.status_info.lastActivityAt)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
