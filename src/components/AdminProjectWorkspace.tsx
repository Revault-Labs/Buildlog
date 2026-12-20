import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  ExternalLink,
  GripVertical,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { AdminIntegrationsTab } from './AdminIntegrationsTab.tsx';
import { SafeMarkdownContent } from './DevLogsPanel.tsx';
import { StatusIndicator } from './StatusIndicator.tsx';
import { apiFetch, formatTimestamp } from '../lib/api.ts';
import { Link } from '../lib/router.tsx';
import type {
  Announcement,
  ComputedStatusInfo,
  DevelopmentEvent,
  DevelopmentLog,
  Integration,
  Milestone,
  MilestonePriority,
  MilestoneStatus,
  Project,
  ProjectApiKey,
  ProjectStatusValue,
  ProjectVisibility,
} from '../types/buildlog.ts';

interface WorkspacePayload {
  project: Project;
  status_info: ComputedStatusInfo;
  roadmap_summary: { overallProgress: number; completedCount: number; totalCount: number };
  events: DevelopmentEvent[];
  milestones: Milestone[];
  development_logs: DevelopmentLog[];
  announcements: Announcement[];
  integrations: Integration[];
  api_keys: ProjectApiKey[];
  webhook_url: string;
}

type AdminTab = 'settings' | 'roadmap' | 'logs' | 'activity' | 'announcements' | 'integrations';

export function AdminProjectWorkspace({
  projectId,
  onBack,
  onProjectDeleted,
}: {
  projectId: string;
  onBack: () => void;
  onProjectDeleted: () => void;
}) {
  const [tab, setTab] = useState<AdminTab>('settings');
  const [ws, setWs] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Project settings form
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('main');
  const [visibility, setVisibility] = useState<ProjectVisibility>('private');
  const [devStatus, setDevStatus] = useState<ProjectStatusValue>('AUTO');
  const [terminalPublic, setTerminalPublic] = useState(false);
  const [diffsPublic, setDiffsPublic] = useState(true);
  const [hbTimeout, setHbTimeout] = useState(120);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Roadmap form & drag state
  const [mTitle, setMTitle] = useState('');
  const [mDesc, setMDesc] = useState('');
  const [mPriority, setMPriority] = useState<MilestonePriority>('medium');
  const [mStatus, setMStatus] = useState<MilestoneStatus>('planned');
  const [mTargetDate, setMTargetDate] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);

  // Dev Log Editor state
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [logTitle, setLogTitle] = useState('');
  const [logSummary, setLogSummary] = useState('');
  const [logContent, setLogContent] = useState('');
  const [logTags, setLogTags] = useState('');
  const [logCommits, setLogCommits] = useState('');
  const [logStatus, setLogStatus] = useState<'draft' | 'published'>('published');

  // Activity state
  const [eventQuery, setEventQuery] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState('all');
  const [manualEventMsg, setManualEventMsg] = useState('');
  const [manualEventType, setManualEventType] = useState('custom_event');
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editingEventMsg, setEditingEventMsg] = useState('');

  // Announcements state
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [annStatus, setAnnStatus] = useState<'draft' | 'published'>('published');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const loadWorkspace = useCallback(async () => {
    try {
      const data = await apiFetch<WorkspacePayload>(
        `/api/admin/projects/${projectId}/workspace`,
        { auth: true },
      );
      setWs(data);
      setName(data.project.name);
      setSlug(data.project.slug);
      setDescription(data.project.description);
      setRepoUrl(data.project.repository_url || '');
      setBranch(data.project.default_branch || 'main');
      setVisibility(data.project.visibility);
      setDevStatus(data.project.development_status);
      setTerminalPublic(data.project.terminal_public);
      setDiffsPublic(data.project.code_diffs_public);
      setHbTimeout(data.project.heartbeat_timeout_seconds);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/admin/projects/${projectId}`, {
        method: 'PATCH',
        auth: true,
        body: JSON.stringify({
          name,
          slug,
          description,
          repository_url: repoUrl || null,
          default_branch: branch,
          visibility,
          development_status: devStatus,
          terminal_public: terminalPublic,
          code_diffs_public: diffsPublic,
          heartbeat_timeout_seconds: hbTimeout,
        }),
      });
      notify('Project settings saved.');
      loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const handleAssetUpload = (kind: 'logo' | 'cover', file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await apiFetch(`/api/admin/projects/${projectId}/assets`, {
          method: 'POST',
          auth: true,
          body: JSON.stringify({ kind, dataUrl: reader.result }),
        });
        notify(`${kind === 'logo' ? 'Logo' : 'Cover'} uploaded to Supabase Storage.`);
        loadWorkspace();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Asset upload failed');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDeleteProject = async () => {
    try {
      await apiFetch(`/api/admin/projects/${projectId}`, { method: 'DELETE', auth: true });
      onProjectDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleCreateMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim()) return;
    await apiFetch(`/api/admin/projects/${projectId}/milestones`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({
        title: mTitle.trim(),
        description: mDesc.trim(),
        priority: mPriority,
        status: mStatus,
        target_date: mTargetDate || null,
        progress: mStatus === 'completed' ? 100 : mStatus === 'in_progress' ? 25 : 0,
      }),
    });
    setMTitle('');
    setMDesc('');
    setMTargetDate('');
    notify('Milestone added.');
    loadWorkspace();
  };

  const handleUpdateMilestone = async (id: string, patch: Record<string, unknown>) => {
    await apiFetch(`/api/admin/milestones/${id}`, {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify(patch),
    });
    loadWorkspace();
  };

  const handleReorderMilestones = async (orderedIds: string[]) => {
    await apiFetch(`/api/admin/projects/${projectId}/milestones/reorder`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ orderedIds }),
    });
    notify('Roadmap order saved.');
    loadWorkspace();
  };

  const handleDropMilestone = async (targetId: string) => {
    if (!draggedId || draggedId === targetId || !ws) return;
    const list = [...ws.milestones];
    const fromIdx = list.findIndex((m) => m.id === draggedId);
    const toIdx = list.findIndex((m) => m.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    setDraggedId(null);
    await handleReorderMilestones(list.map((m) => m.id));
  };

  const handleMoveMilestone = async (idx: number, dir: -1 | 1) => {
    if (!ws) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= ws.milestones.length) return;
    const list = [...ws.milestones];
    const [item] = list.splice(idx, 1);
    list.splice(targetIdx, 0, item);
    await handleReorderMilestones(list.map((m) => m.id));
  };

  const insertSnippet = (snippet: string) => {
    setLogContent((prev) => (prev ? `${prev}\n${snippet}` : snippet));
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title: logTitle.trim(),
      summary: logSummary.trim(),
      content: logContent.trim(),
      tags: logTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      related_commits: logCommits
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      status: logStatus,
    };

    if (editingLogId) {
      await apiFetch(`/api/admin/logs/${editingLogId}`, {
        method: 'PATCH',
        auth: true,
        body: JSON.stringify(payload),
      });
      notify('Development log updated.');
    } else {
      await apiFetch(`/api/admin/projects/${projectId}/logs`, {
        method: 'POST',
        auth: true,
        body: JSON.stringify(payload),
      });
      notify('Development log saved.');
    }
    setEditingLogId(null);
    setLogTitle('');
    setLogSummary('');
    setLogContent('');
    setLogTags('');
    setLogCommits('');
    loadWorkspace();
  };

  const handleCreateManualEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualEventMsg.trim()) return;
    await apiFetch(`/api/admin/projects/${projectId}/events`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({
        message: manualEventMsg.trim(),
        event_type: manualEventType,
        is_public: true,
      }),
    });
    setManualEventMsg('');
    notify('Manual event recorded.');
    loadWorkspace();
  };

  const handleToggleEventPublic = async (ev: DevelopmentEvent) => {
    await apiFetch(`/api/admin/events/${ev.id}`, {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify({ is_public: !ev.is_public }),
    });
    loadWorkspace();
  };

  const handleSaveManualEventEdit = async (eventId: string) => {
    await apiFetch(`/api/admin/events/${eventId}`, {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify({ message: editingEventMsg }),
    });
    setEditingEventId(null);
    setEditingEventMsg('');
    notify('Event updated.');
    loadWorkspace();
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch(`/api/admin/projects/${projectId}/announcements`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({
        title: annTitle.trim(),
        content: annContent.trim(),
        status: annStatus,
      }),
    });
    setAnnTitle('');
    setAnnContent('');
    notify('Announcement saved.');
    loadWorkspace();
  };

  if (loading || !ws) {
    return (
      <div className="rounded-none border border-line bg-bg-raised p-8 font-mono text-sm text-muted">
        {error || 'Loading project workspace...'}
      </div>
    );
  }

  const filteredEvents = ws.events.filter((ev) => {
    if (eventTypeFilter !== 'all' && ev.event_type !== eventTypeFilter) return false;
    if (
      eventQuery.trim() &&
      !ev.message.toLowerCase().includes(eventQuery.trim().toLowerCase()) &&
      !ev.source.toLowerCase().includes(eventQuery.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-none border border-line bg-bg-raised p-5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="rounded-none border border-line-strong bg-bg-sunken px-3 py-1.5 text-xs text-muted hover:text-ink-strong cursor-pointer"
          >
            All Projects
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h2 className="text-xl font-semibold text-ink-strong truncate">{ws.project.name}</h2>
              <StatusIndicator
                status={ws.status_info.status}
                isLiveStream={ws.status_info.isAgentActive}
              />
            </div>
            <p className="font-mono text-xs text-muted">
              /projects/{ws.project.slug} · Visibility: {ws.project.visibility}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to={`/projects/${ws.project.slug}?preview=1`}
            className="inline-flex items-center gap-1.5 rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2 text-xs font-medium text-ink-strong hover:border-accent/50"
          >
            <Eye className="h-3.5 w-3.5 text-accent-ink" />
            <span>Visitor Preview</span>
          </Link>
          {ws.project.visibility === 'public' && (
            <Link
              to={`/projects/${ws.project.slug}`}
              className="inline-flex items-center gap-1.5 rounded-none bg-invert-bg hover:bg-accent px-3.5 py-2 text-xs font-semibold text-invert-fg hover:text-white transition-colors"
            >
              <span>Public URL</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </div>

      {toast && (
        <div className="rounded-none border border-success/40 bg-success-bg px-4 py-2.5 text-xs text-success">
          {toast}
        </div>
      )}
      {error && (
        <div className="rounded-none border border-danger/40 bg-danger-bg px-4 py-2.5 text-xs text-danger">
          {error}
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="flex items-center gap-1 rounded-none border border-line bg-bg-raised p-1 overflow-x-auto">
        {(
          [
            ['settings', 'Project & Visibility'],
            ['roadmap', `Roadmap (${ws.milestones.length})`],
            ['logs', `Dev Logs (${ws.development_logs.length})`],
            ['activity', `Activity (${ws.events.length})`],
            ['announcements', `Announcements (${ws.announcements.length})`],
            ['integrations', 'Integrations & Keys'],
          ] as Array<[AdminTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-2 rounded-none text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              tab === id
                ? 'bg-invert-bg text-invert-fg font-semibold'
                : 'text-muted hover:text-ink-strong hover:bg-bg-sunken'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: Settings & Assets */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-8 rounded-none border border-line bg-bg-raised p-6 space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-mono text-muted mb-1.5">Project Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-mono text-muted mb-1.5">Public Slug</label>
                <input
                  type="text"
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm font-mono text-ink-strong focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono text-muted mb-1.5">Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong focus:border-accent focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-mono text-muted mb-1.5">
                  GitHub Repository URL
                </label>
                <input
                  type="url"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm font-mono text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-mono text-muted mb-1.5">
                  Default Branch
                </label>
                <input
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm font-mono text-ink-strong focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-mono text-muted mb-1.5">Visibility</label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as ProjectVisibility)}
                  className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong focus:border-accent focus:outline-none"
                >
                  <option value="private">Private</option>
                  <option value="public">Public</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-mono text-muted mb-1.5">
                  Status Override
                </label>
                <select
                  value={devStatus}
                  onChange={(e) => setDevStatus(e.target.value as ProjectStatusValue)}
                  className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm font-mono text-ink-strong focus:border-accent focus:outline-none"
                >
                  <option value="AUTO">AUTO (from real events)</option>
                  <option value="LIVE">LIVE</option>
                  <option value="BUILDING">BUILDING</option>
                  <option value="TESTING">TESTING</option>
                  <option value="DEPLOYING">DEPLOYING</option>
                  <option value="PAUSED">PAUSED</option>
                  <option value="IDLE">IDLE</option>
                  <option value="OFFLINE">OFFLINE</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-mono text-muted mb-1.5">
                  Heartbeat Timeout (sec)
                </label>
                <input
                  type="number"
                  min={15}
                  max={3600}
                  value={hbTimeout}
                  onChange={(e) => setHbTimeout(Number(e.target.value))}
                  className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm font-mono text-ink-strong focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 pt-2">
              <label className="inline-flex items-center gap-2.5 text-sm text-ink-strong cursor-pointer">
                <input
                  type="checkbox"
                  checked={terminalPublic}
                  onChange={(e) => setTerminalPublic(e.target.checked)}
                  className="accent-accent h-4 w-4"
                />
                <span>Allow public terminal stream</span>
              </label>

              <label className="inline-flex items-center gap-2.5 text-sm text-ink-strong cursor-pointer">
                <input
                  type="checkbox"
                  checked={diffsPublic}
                  onChange={(e) => setDiffsPublic(e.target.checked)}
                  className="accent-accent h-4 w-4"
                />
                <span>Allow public file paths & sanitized diffs</span>
              </label>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                className="rounded-none bg-invert-bg px-6 py-2.5 text-sm font-semibold text-invert-fg hover:bg-accent hover:text-white transition-colors cursor-pointer"
              >
                Save Project Settings
              </button>
            </div>
          </form>

          {/* Right column: Logo/Cover uploads & Delete */}
          <div className="lg:col-span-4 space-y-6">
            <div className="rounded-none border border-line bg-bg-raised p-5 space-y-4">
              <h3 className="text-sm font-semibold text-ink-strong">
                Project Branding (Supabase Storage)
              </h3>

              <div>
                <p className="text-xs font-mono text-muted mb-2">Project Logo</p>
                <label className="inline-flex items-center gap-2 rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2 text-xs text-ink-strong hover:border-accent/50 cursor-pointer">
                  <Upload className="h-3.5 w-3.5 text-accent-ink" />
                  <span>Upload Logo</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={(e) => handleAssetUpload('logo', e.target.files?.[0])}
                  />
                </label>
              </div>

              <div>
                <p className="text-xs font-mono text-muted mb-2">Cover Banner</p>
                <label className="inline-flex items-center gap-2 rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2 text-xs text-ink-strong hover:border-accent/50 cursor-pointer">
                  <Upload className="h-3.5 w-3.5 text-accent-ink" />
                  <span>Upload Cover Image</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => handleAssetUpload('cover', e.target.files?.[0])}
                  />
                </label>
              </div>
            </div>

            <div className="rounded-none border border-danger/40 bg-bg-raised p-5 space-y-3">
              <h3 className="text-sm font-semibold text-danger">Danger Zone</h3>
              <p className="text-xs text-muted">
                Deleting a project permanently removes all events, milestones, logs, and builds.
              </p>
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-none border border-danger/40 px-3.5 py-2 text-xs text-danger hover:bg-danger-bg cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Project</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDeleteProject}
                    className="rounded-none bg-danger hover:opacity-90 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    Confirm Permanent Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-none border border-line-strong px-3 py-2 text-xs text-muted hover:text-ink-strong cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Roadmap Manager (Drag & Drop + Progress) */}
      {tab === 'roadmap' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateMilestone}
            className="lg:col-span-4 rounded-none border border-line bg-bg-raised p-5 space-y-4 h-fit"
          >
            <h3 className="text-base font-semibold text-ink-strong">Add Milestone</h3>
            <input
              type="text"
              required
              value={mTitle}
              onChange={(e) => setMTitle(e.target.value)}
              placeholder="Milestone title"
              className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
            />
            <textarea
              rows={3}
              value={mDesc}
              onChange={(e) => setMDesc(e.target.value)}
              placeholder="Description..."
              className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={mStatus}
                onChange={(e) => setMStatus(e.target.value as MilestoneStatus)}
                className="rounded-none border border-line-strong bg-bg-sunken px-3 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
              >
                <option value="planned">Planned</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="blocked">Blocked</option>
              </select>
              <select
                value={mPriority}
                onChange={(e) => setMPriority(e.target.value as MilestonePriority)}
                className="rounded-none border border-line-strong bg-bg-sunken px-3 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-mono text-muted mb-1">Target Date</label>
              <input
                type="date"
                value={mTargetDate}
                onChange={(e) => setMTargetDate(e.target.value)}
                className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2 text-xs font-mono text-ink-strong focus:border-accent focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-none bg-invert-bg hover:bg-accent py-2.5 text-sm font-semibold text-invert-fg hover:text-white transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Milestone</span>
            </button>
          </form>

          <div className="lg:col-span-8 space-y-3">
            <div className="flex items-center justify-between text-xs font-mono text-muted">
              <span>Drag rows or use arrows to reorder roadmap</span>
              <span>Overall Progress: {ws.roadmap_summary.overallProgress}%</span>
            </div>
            {ws.milestones.length === 0 ? (
              <div className="rounded-none border border-line bg-bg-raised p-8 text-sm text-muted">
                No milestones created yet.
              </div>
            ) : (
              ws.milestones.map((m, idx) => (
                <div
                  key={m.id}
                  draggable
                  onDragStart={() => setDraggedId(m.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropMilestone(m.id)}
                  className="rounded-none border border-line bg-bg-raised p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <GripVertical className="h-4 w-4 text-muted mt-1 cursor-grab shrink-0" />
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold text-ink-strong">{m.title}</h4>
                        {m.description && (
                          <p className="text-xs text-muted mt-0.5">{m.description}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveMilestone(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Move up"
                        className="rounded-none border border-line-strong p-1 text-muted hover:text-ink-strong disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveMilestone(idx, 1)}
                        disabled={idx === ws.milestones.length - 1}
                        aria-label="Move down"
                        className="rounded-none border border-line-strong p-1 text-muted hover:text-ink-strong disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/milestones/${m.id}`, {
                            method: 'DELETE',
                            auth: true,
                          });
                          loadWorkspace();
                        }}
                        aria-label="Delete milestone"
                        className="rounded-none border border-danger/40 p-1 text-danger hover:bg-danger-bg cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pl-6">
                    <select
                      value={m.status}
                      onChange={(e) =>
                        handleUpdateMilestone(m.id, { status: e.target.value })
                      }
                      className="rounded-none border border-line-strong bg-bg-sunken px-2.5 py-1 text-xs text-ink-strong"
                    >
                      <option value="planned">Planned</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                      <option value="blocked">Blocked</option>
                      <option value="cancelled">Cancelled</option>
                    </select>

                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={m.progress}
                        onChange={(e) =>
                          handleUpdateMilestone(m.id, { progress: Number(e.target.value) })
                        }
                        className="accent-accent w-28"
                      />
                      <span className="font-mono text-xs text-ink-strong tabular-nums w-9">
                        {m.progress}%
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Development Log Editor */}
      {tab === 'logs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveLog}
            className="lg:col-span-7 rounded-none border border-line bg-bg-raised p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink-strong">
                {editingLogId ? 'Edit Development Log' : 'Write Daily Development Log'}
              </h3>
              {editingLogId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingLogId(null);
                    setLogTitle('');
                    setLogSummary('');
                    setLogContent('');
                  }}
                  className="text-xs text-muted hover:text-ink-strong"
                >
                  New entry
                </button>
              )}
            </div>

            <input
              type="text"
              required
              value={logTitle}
              onChange={(e) => setLogTitle(e.target.value)}
              placeholder="Update title"
              className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
            />

            <input
              type="text"
              value={logSummary}
              onChange={(e) => setLogSummary(e.target.value)}
              placeholder="Short 1-line summary"
              className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2 text-sm text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
            />

            {/* Formatting Toolbar */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-none border border-line bg-bg-sunken p-1.5 font-mono text-xs">
              <button
                type="button"
                onClick={() => insertSnippet('## Section Heading')}
                className="rounded-none px-2 py-1 text-muted hover:text-ink-strong cursor-pointer"
              >
                Heading
              </button>
              <button
                type="button"
                onClick={() => insertSnippet('- Bullet item')}
                className="rounded-none px-2 py-1 text-muted hover:text-ink-strong cursor-pointer"
              >
                List
              </button>
              <button
                type="button"
                onClick={() => insertSnippet('```\n// code block\n```')}
                className="rounded-none px-2 py-1 text-muted hover:text-ink-strong cursor-pointer"
              >
                Code block
              </button>
              <button
                type="button"
                onClick={() => insertSnippet('[Link text](https://example.com)')}
                className="rounded-none px-2 py-1 text-muted hover:text-ink-strong cursor-pointer"
              >
                Link
              </button>
            </div>

            <textarea
              rows={8}
              required
              value={logContent}
              onChange={(e) => setLogContent(e.target.value)}
              placeholder="Write your engineering log with headings, lists, code blocks, and links..."
              className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-faint focus:border-accent focus:outline-none"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={logTags}
                onChange={(e) => setLogTags(e.target.value)}
                placeholder="Tags (comma-separated)"
                className="rounded-none border border-line-strong bg-bg-sunken px-3 py-2 text-xs text-ink-strong placeholder:text-faint"
              />
              <input
                type="text"
                value={logCommits}
                onChange={(e) => setLogCommits(e.target.value)}
                placeholder="Commit SHAs (comma-sep)"
                className="rounded-none border border-line-strong bg-bg-sunken px-3 py-2 font-mono text-xs text-ink-strong placeholder:text-faint"
              />
              <select
                value={logStatus}
                onChange={(e) => setLogStatus(e.target.value as 'draft' | 'published')}
                className="rounded-none border border-line-strong bg-bg-sunken px-3 py-2 text-xs text-ink-strong"
              >
                <option value="published">Published</option>
                <option value="draft">Draft</option>
              </select>
            </div>

            <button
              type="submit"
              className="rounded-none bg-invert-bg hover:bg-accent px-5 py-2.5 text-sm font-semibold text-invert-fg hover:text-white transition-colors cursor-pointer"
            >
              {logStatus === 'published' ? 'Publish Log Entry' : 'Save Draft'}
            </button>
          </form>

          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-none border border-line bg-bg-raised p-5">
              <h4 className="text-xs font-mono uppercase tracking-wider text-muted mb-3">
                Live Preview
              </h4>
              {logContent ? (
                <SafeMarkdownContent content={logContent} />
              ) : (
                <p className="text-xs text-muted">Start typing to preview formatted output.</p>
              )}
            </div>

            <div className="rounded-none border border-line bg-bg-raised p-5 space-y-3">
              <h4 className="text-xs font-mono uppercase tracking-wider text-muted">
                Saved Entries
              </h4>
              {ws.development_logs.length === 0 ? (
                <p className="text-xs text-muted">No logs yet.</p>
              ) : (
                ws.development_logs.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between gap-2 border-b border-line pb-2.5 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink-strong truncate">{l.title}</p>
                      <p className="font-mono text-[11px] text-muted">
                        {l.status} · {formatTimestamp(l.published_at || l.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLogId(l.id);
                          setLogTitle(l.title);
                          setLogSummary(l.summary);
                          setLogContent(l.content);
                          setLogTags(l.tags.join(', '));
                          setLogCommits(l.related_commits.join(', '));
                          setLogStatus(l.status);
                        }}
                        className="text-xs text-accent-ink hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/logs/${l.id}`, {
                            method: 'DELETE',
                            auth: true,
                          });
                          loadWorkspace();
                        }}
                        className="text-xs text-danger hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Activity Moderation */}
      {tab === 'activity' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateManualEvent}
            className="rounded-none border border-line bg-bg-raised p-5 flex flex-col sm:flex-row gap-3"
          >
            <select
              value={manualEventType}
              onChange={(e) => setManualEventType(e.target.value)}
              className="rounded-none border border-line-strong bg-bg-sunken px-3 py-2 text-xs font-mono text-ink-strong"
            >
              <option value="custom_event">custom_event</option>
              <option value="started_development">started_development</option>
              <option value="milestone_completed">milestone_completed</option>
            </select>
            <input
              type="text"
              value={manualEventMsg}
              onChange={(e) => setManualEventMsg(e.target.value)}
              placeholder="Record a manual development update..."
              className="flex-1 rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2 text-sm text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-none bg-invert-bg hover:bg-accent px-4 py-2 text-xs font-semibold text-invert-fg hover:text-white cursor-pointer whitespace-nowrap"
            >
              Publish Event
            </button>
          </form>

          <div className="rounded-none border border-line bg-bg-raised p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="search"
                value={eventQuery}
                onChange={(e) => setEventQuery(e.target.value)}
                placeholder="Search event history..."
                className="w-full sm:w-64 rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2 text-xs text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
              />
              <select
                value={eventTypeFilter}
                onChange={(e) => setEventTypeFilter(e.target.value)}
                className="rounded-none border border-line-strong bg-bg-sunken px-3 py-2 text-xs font-mono text-ink-strong"
              >
                <option value="all">All event types</option>
                <option value="commit_pushed">commit_pushed</option>
                <option value="file_modified">file_modified</option>
                <option value="build_started">build_started</option>
                <option value="build_completed">build_completed</option>
                <option value="agent_started">agent_started</option>
                <option value="custom_event">custom_event</option>
              </select>
            </div>

            {filteredEvents.length === 0 ? (
              <p className="text-sm text-muted py-4">No matching events.</p>
            ) : (
              <div className="divide-y divide-line">
                {filteredEvents.map((ev) => (
                  <div key={ev.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      {editingEventId === ev.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editingEventMsg}
                            onChange={(e) => setEditingEventMsg(e.target.value)}
                            className="flex-1 rounded-none border border-accent bg-bg-sunken px-3 py-1 text-sm text-ink-strong"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveManualEventEdit(ev.id)}
                            className="text-xs text-success cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingEventId(null)}
                            className="text-xs text-muted cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <p className="text-sm text-ink-strong">{ev.message}</p>
                      )}
                      <p className="font-mono text-[11px] text-muted mt-0.5">
                        {ev.source} · {ev.event_type} · {formatTimestamp(ev.occurred_at)} ·{' '}
                        {ev.is_manual ? 'Manual' : 'Immutable Source Event'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {ev.is_manual && editingEventId !== ev.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEventId(ev.id);
                            setEditingEventMsg(ev.message);
                          }}
                          className="rounded-none border border-line-strong px-2.5 py-1 text-xs text-ink-strong cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleEventPublic(ev)}
                        className={`inline-flex items-center gap-1 rounded-none border px-2.5 py-1 text-xs cursor-pointer ${
                          ev.is_public
                            ? 'border-success/40 text-success'
                            : 'border-line-strong text-muted'
                        }`}
                      >
                        {ev.is_public ? (
                          <>
                            <Eye className="h-3 w-3" />
                            <span>Public</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3 w-3" />
                            <span>Hidden</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 5: Announcements */}
      {tab === 'announcements' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateAnnouncement}
            className="lg:col-span-5 rounded-none border border-line bg-bg-raised p-5 space-y-4 h-fit"
          >
            <h3 className="text-base font-semibold text-ink-strong">New Announcement</h3>
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Announcement title"
              className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
            />
            <textarea
              rows={4}
              required
              value={annContent}
              onChange={(e) => setAnnContent(e.target.value)}
              placeholder="Share release notes, maintenance windows, or beta invites..."
              className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
            />
            <select
              value={annStatus}
              onChange={(e) => setAnnStatus(e.target.value as 'draft' | 'published')}
              className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2 text-xs text-ink-strong"
            >
              <option value="published">Published</option>
              <option value="draft">Draft</option>
            </select>
            <button
              type="submit"
              className="w-full rounded-none bg-invert-bg hover:bg-accent py-2.5 text-sm font-semibold text-invert-fg hover:text-white transition-colors cursor-pointer"
            >
              Save Announcement
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {ws.announcements.length === 0 ? (
              <div className="rounded-none border border-line bg-bg-raised p-8 text-sm text-muted">
                No announcements yet.
              </div>
            ) : (
              ws.announcements.map((a) => (
                <div
                  key={a.id}
                  className="rounded-none border border-line bg-bg-raised p-5 flex items-start justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2 font-mono text-[11px] text-muted">
                      <span className="text-accent-ink uppercase">{a.status}</span>
                      <span>·</span>
                      <span>{formatTimestamp(a.published_at || a.created_at)}</span>
                    </div>
                    <h4 className="mt-1 text-base font-semibold text-ink-strong">{a.title}</h4>
                    <p className="mt-1 text-sm text-muted whitespace-pre-wrap">{a.content}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/announcements/${a.id}`, {
                        method: 'DELETE',
                        auth: true,
                      });
                      loadWorkspace();
                    }}
                    className="text-xs text-danger hover:underline cursor-pointer shrink-0"
                  >
                    Delete
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab 6: Integrations */}
      {tab === 'integrations' && (
        <AdminIntegrationsTab
          project={ws.project}
          integrations={ws.integrations}
          apiKeys={ws.api_keys}
          webhookUrl={ws.webhook_url}
          onRefresh={loadWorkspace}
        />
      )}
    </div>
  );
}
