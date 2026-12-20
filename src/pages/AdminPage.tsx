import React, { useCallback, useEffect, useState } from 'react';
import { FolderPlus, Plus, Sparkles } from 'lucide-react';
import { AdminProjectWorkspace } from '../components/AdminProjectWorkspace.tsx';
import { StatusIndicator } from '../components/StatusIndicator.tsx';
import { apiFetch, formatRelativeTime } from '../lib/api.ts';
import { Link } from '../lib/router.tsx';
import type {
  AdminAuditLog,
  ComputedStatusInfo,
  DevelopmentEvent,
  Project,
} from '../types/buildlog.ts';

interface AdminOverviewResponse {
  stats: {
    totalProjects: number;
    activeSessions: number;
    recentEvents: number;
    failedBuilds: number;
    completedMilestones: number;
    connectedIntegrations: number;
  };
  projects: Array<
    Project & {
      status_info: ComputedStatusInfo;
      roadmap: { overallProgress: number; completedCount: number; totalCount: number };
    }
  >;
  recentEvents: Array<DevelopmentEvent & { project_name: string; project_slug: string }>;
  auditLogs: AdminAuditLog[];
  webhookEndpointUrl: string;
}

export function AdminPage({ userEmail }: { userEmail: string | null }) {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newVisibility, setNewVisibility] = useState<'public' | 'private'>('public');
  const [creating, setCreating] = useState(false);
  const [creatingStarter, setCreatingStarter] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!userEmail) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<AdminOverviewResponse>('/api/admin/overview', { auth: true });
      setOverview(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview');
    } finally {
      setLoading(false);
    }
  }, [userEmail]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await apiFetch<{ project: Project }>('/api/admin/projects', {
        method: 'POST',
        auth: true,
        body: JSON.stringify({
          name: newName.trim(),
          slug: newSlug.trim() || newName.trim(),
          description: newDesc.trim(),
          visibility: newVisibility,
          terminal_public: true,
          code_diffs_public: true,
        }),
      });
      setNewName('');
      setNewSlug('');
      setNewDesc('');
      setShowCreate(false);
      await loadOverview();
      setSelectedProjectId(res.project.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create project');
    } finally {
      setCreating(false);
    }
  };

  const handleCreateStarterTemplate = async () => {
    setCreatingStarter(true);
    setError(null);
    try {
      const res = await apiFetch<{ project: Project }>('/api/admin/projects/starter-template', {
        method: 'POST',
        auth: true,
      });
      await loadOverview();
      setSelectedProjectId(res.project.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initialize starter template');
    } finally {
      setCreatingStarter(false);
    }
  };

  if (!userEmail) {
    return (
      <main className="mx-auto max-w-[680px] px-4 py-16 text-center">
        <div className="rounded-none border border-line bg-bg-raised p-10 space-y-4">
          <h1 className="text-2xl font-semibold text-ink-strong">Admin Console Access</h1>
          <p className="text-sm text-muted">
            Sign in with your Supabase administrator account to create projects, manage roadmaps,
            write development logs, and connect GitHub or coding agents.
          </p>
          <div className="pt-2">
            <Link
              to="/adminrev"
              className="inline-block rounded-none bg-invert-bg px-6 py-2.5 text-sm font-semibold text-invert-fg hover:bg-accent hover:text-white transition-colors"
            >
              Sign in to Admin
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1400px] px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-line">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-ink-strong">Admin Dashboard</h1>
          <p className="mt-1 text-xs font-mono text-muted">Signed in as {userEmail}</p>
        </div>

        {!selectedProjectId && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleCreateStarterTemplate}
              disabled={creatingStarter}
              className="inline-flex items-center gap-1.5 rounded-none border border-accent/50 bg-bg-raised px-4 py-2 text-xs font-medium text-accent-ink hover:bg-accent-bg transition-colors cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{creatingStarter ? 'Creating...' : 'Create Starter Template'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-none bg-invert-bg px-4 py-2 text-xs font-semibold text-invert-fg hover:bg-accent hover:text-white transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>New Project</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-none border border-danger/40 bg-danger-bg p-4 text-xs text-danger">
          {error}
        </div>
      )}

      {selectedProjectId ? (
        <AdminProjectWorkspace
          projectId={selectedProjectId}
          onBack={() => {
            setSelectedProjectId(null);
            loadOverview();
          }}
          onProjectDeleted={() => {
            setSelectedProjectId(null);
            loadOverview();
          }}
        />
      ) : (
        <>
          {/* Create Project Drawer */}
          {showCreate && (
            <form
              onSubmit={handleCreateProject}
              className="rounded-none border border-accent/50 bg-bg-raised p-6 space-y-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-ink-strong">
                <FolderPlus className="h-4 w-4 text-accent-ink" />
                <span>Create New Project</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Project name"
                  className="rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
                />
                <input
                  type="text"
                  value={newSlug}
                  onChange={(e) => setNewSlug(e.target.value)}
                  placeholder="URL slug (optional)"
                  className="rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm font-mono text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
                />
                <select
                  value={newVisibility}
                  onChange={(e) => setNewVisibility(e.target.value as 'public' | 'private')}
                  className="rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong focus:border-accent focus:outline-none"
                >
                  <option value="public">Public</option>
                  <option value="private">Private</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Describe what you are building..."
                className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
              />
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-none bg-invert-bg hover:bg-accent px-5 py-2 text-sm font-semibold text-invert-fg hover:text-white transition-colors cursor-pointer"
                >
                  {creating ? 'Creating...' : 'Create Project'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-none border border-line-strong px-4 py-2 text-sm text-muted hover:text-ink-strong cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Overview KPI Grid (strictly calculated from DB) */}
          {loading ? (
            <div className="text-sm font-mono text-muted">Loading dashboard metrics...</div>
          ) : overview ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                {[
                  { label: 'Total Projects', value: overview.stats.totalProjects },
                  { label: 'Active Sessions', value: overview.stats.activeSessions },
                  { label: 'Recent Events', value: overview.stats.recentEvents },
                  { label: 'Failed Builds', value: overview.stats.failedBuilds },
                  { label: 'Completed Milestones', value: overview.stats.completedMilestones },
                  { label: 'Connected Integrations', value: overview.stats.connectedIntegrations },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-none border border-line bg-bg-raised p-4"
                  >
                    <p className="text-xs text-muted">{stat.label}</p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-ink-strong tabular-nums">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Projects List */}
              <section className="space-y-4">
                <h2 className="text-lg font-semibold text-ink-strong">Your Projects</h2>
                {overview.projects.length === 0 ? (
                  <div className="rounded-none border border-line bg-bg-raised p-10 text-center space-y-3">
                    <h3 className="text-base font-semibold text-ink-strong">No projects yet</h3>
                    <p className="text-sm text-muted max-w-md mx-auto">
                      Create a blank project or initialize an editable starter template to start
                      connecting GitHub, roadmaps, and live terminal streams.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {overview.projects.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedProjectId(p.id)}
                        className="text-left rounded-none border border-line bg-bg-raised p-5 hover:border-accent/50 hover:bg-bg-sunken transition-colors cursor-pointer space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-base font-semibold text-ink-strong truncate">
                              {p.name}
                            </h3>
                            <p className="font-mono text-xs text-muted">
                              /{p.slug} · {p.visibility}
                            </p>
                          </div>
                          <StatusIndicator
                            status={p.status_info.status}
                            isLiveStream={p.status_info.isAgentActive}
                          />
                        </div>
                        <p className="text-xs text-muted line-clamp-2">
                          {p.description || 'No description'}
                        </p>
                        <div className="flex items-center justify-between pt-2 border-t border-line font-mono text-[11px] text-muted">
                          <span>Roadmap: {p.roadmap.overallProgress}%</span>
                          <span>Updated {formatRelativeTime(p.last_activity_at || p.updated_at)}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* Recent Incoming Events & Audit Log */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="rounded-none border border-line bg-bg-raised p-5 space-y-3">
                  <h2 className="text-base font-semibold text-ink-strong">Recent Incoming Events</h2>
                  {overview.recentEvents.length === 0 ? (
                    <p className="text-sm text-muted">No incoming events yet.</p>
                  ) : (
                    <ul className="divide-y divide-line">
                      {overview.recentEvents.slice(0, 8).map((ev) => (
                        <li key={ev.id} className="py-2.5 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm text-ink-strong truncate">{ev.message}</p>
                            <p className="font-mono text-[11px] text-muted">
                              {ev.project_name} · {ev.source} · {ev.event_type}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] text-muted tabular-nums shrink-0">
                            {formatRelativeTime(ev.occurred_at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-none border border-line bg-bg-raised p-5 space-y-3">
                  <h2 className="text-base font-semibold text-ink-strong">Admin Audit Log</h2>
                  {overview.auditLogs.length === 0 ? (
                    <p className="text-sm text-muted">No administrative actions logged yet.</p>
                  ) : (
                    <ul className="divide-y divide-line">
                      {overview.auditLogs.slice(0, 8).map((log) => (
                        <li key={log.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-mono text-ink truncate">{log.action}</p>
                            <p className="font-mono text-[11px] text-muted">
                              {log.resource_type}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] text-muted tabular-nums shrink-0">
                            {formatRelativeTime(log.created_at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </>
          ) : null}
        </>
      )}
    </main>
  );
}
