import crypto from 'node:crypto';
import { Router } from 'express';
import {
  getAppUrl,
  getGitHubConfig,
  getHeartbeatTimeoutSeconds,
  getSupabaseServerConfig,
} from '../config.ts';
import { subscribeProjectStream } from '../realtime.ts';
import { redactSecrets } from '../security.ts';
import { computeProjectStatus, computeRoadmapProgress } from '../statusEngine.ts';
import { getSupabaseAdmin, verifySupabaseUser } from '../supabase.ts';
import type {
  Announcement,
  Build,
  CodeChange,
  CommitSummary,
  DevelopmentEvent,
  DevelopmentLog,
  DevelopmentSession,
  EventLedStatus,
  HeatmapDay,
  Milestone,
  Project,
  PublicProjectSummary,
} from '../../src/types/buildlog.ts';

export const publicRouter = Router();

export function deriveEventLedStatus(event: Pick<DevelopmentEvent, 'event_type' | 'metadata'>): EventLedStatus {
  const metaStatus =
    typeof event.metadata?.['status'] === 'string'
      ? event.metadata['status'].toLowerCase()
      : '';
  const type = (event.event_type || '').toLowerCase();

  if (
    metaStatus === 'failed' ||
    metaStatus === 'error' ||
    metaStatus === 'cancelled' ||
    type.includes('failed') ||
    type.includes('error')
  ) {
    return 'failed';
  }

  if (
    metaStatus === 'running' ||
    metaStatus === 'queued' ||
    metaStatus === 'pending' ||
    metaStatus === 'in_progress' ||
    ['agent_started', 'task_started', 'build_started', 'test_started', 'deployment_started'].includes(
      type,
    )
  ) {
    return 'in_progress';
  }

  if (
    metaStatus === 'successful' ||
    metaStatus === 'success' ||
    metaStatus === 'merged' ||
    [
      'commit_pushed',
      'task_completed',
      'milestone_completed',
      'daily_update_published',
      'build_completed',
      'test_completed',
      'deployment_completed',
      'pull_request_merged',
      'repo_synced',
      'branch_created',
      'tag_created',
    ].includes(type)
  ) {
    return 'success';
  }

  return 'neutral';
}

function attachLedStatus(events: DevelopmentEvent[]): DevelopmentEvent[] {
  return events.map((ev) => ({
    ...ev,
    led_status: deriveEventLedStatus(ev),
  }));
}

function buildHeatmap(events: Array<{ occurred_at: string }>, days = 182): HeatmapDay[] {
  const counts = new Map<string, number>();
  for (const ev of events) {
    if (!ev.occurred_at) continue;
    const d = new Date(ev.occurred_at);
    if (Number.isNaN(d.getTime())) continue;
    const key = d.toISOString().slice(0, 10);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const result: HeatmapDay[] = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(today.getTime() - i * 86_400_000);
    const key = day.toISOString().slice(0, 10);
    result.push({
      date: key,
      count: counts.get(key) ?? 0,
    });
  }

  return result;
}

function countDiffLines(cc: CodeChange): { additions: number; deletions: number } {
  const hasStoredAdd = typeof cc.additions === 'number' && cc.additions > 0;
  const hasStoredDel = typeof cc.deletions === 'number' && cc.deletions > 0;
  if (hasStoredAdd || hasStoredDel || !cc.diff_summary) {
    return {
      additions: typeof cc.additions === 'number' ? cc.additions : 0,
      deletions: typeof cc.deletions === 'number' ? cc.deletions : 0,
    };
  }
  let additions = 0;
  let deletions = 0;
  for (const line of cc.diff_summary.split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) additions += 1;
    else if (line.startsWith('-') && !line.startsWith('---')) deletions += 1;
  }
  return { additions, deletions };
}

function buildCommitsList(
  project: Project,
  codeChanges: CodeChange[],
  events: DevelopmentEvent[],
): CommitSummary[] {
  const map = new Map<string, CommitSummary>();
  const repoBaseUrl = project.repository_url
    ? project.repository_url.replace(/\/+$/, '')
    : project.repository_full_name
      ? `https://github.com/${project.repository_full_name}`
      : null;

  for (const ev of events) {
    if (ev.event_type !== 'commit_pushed') continue;
    const sha = typeof ev.metadata?.['sha'] === 'string' ? ev.metadata['sha'] : '';
    if (!sha) continue;
    const url =
      typeof ev.metadata?.['url'] === 'string'
        ? ev.metadata['url']
        : repoBaseUrl && /^[0-9a-f]{7,40}$/i.test(sha)
          ? `${repoBaseUrl}/commit/${sha}`
          : null;
    const rawMsg = ev.message.replace(/\s*\([0-9a-f]{7,40}\)\s*$/i, '').trim();
    if (!map.has(sha)) {
      map.set(sha, {
        sha,
        message: rawMsg || ev.message,
        author:
          typeof ev.metadata?.['author'] === 'string' ? ev.metadata['author'] : 'Developer',
        branch:
          typeof ev.metadata?.['branch'] === 'string'
            ? ev.metadata['branch']
            : project.default_branch || 'main',
        occurred_at: ev.occurred_at,
        github_url: url,
        files_count: 0,
        additions: 0,
        deletions: 0,
        files: [],
      });
    }
  }

  if (project.code_diffs_public) {
    for (const cc of codeChanges) {
      const sha = cc.commit_sha || 'working-tree';
      const { additions, deletions } = countDiffLines(cc);
      const enrichedFile: CodeChange = {
        ...cc,
        additions,
        deletions,
        diff_summary: cc.diff_summary ? redactSecrets(cc.diff_summary) : null,
      };
      const existing = map.get(sha);
      if (existing) {
        existing.files.push(enrichedFile);
        existing.files_count += 1;
        existing.additions += additions;
        existing.deletions += deletions;
        if (!existing.message && cc.commit_message) {
          existing.message = cc.commit_message;
        }
      } else {
        const url =
          repoBaseUrl && /^[0-9a-f]{7,40}$/i.test(sha) ? `${repoBaseUrl}/commit/${sha}` : null;
        map.set(sha, {
          sha,
          message: cc.commit_message || `Changes in ${cc.branch}`,
          author: cc.author_name || 'Developer',
          branch: cc.branch || project.default_branch || 'main',
          occurred_at: cc.occurred_at,
          github_url: url,
          files_count: 1,
          additions,
          deletions,
          files: [enrichedFile],
        });
      }
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime(),
  );
}

publicRouter.get('/health', (_req, res) => {
  const sb = getSupabaseServerConfig();
  const gh = getGitHubConfig();
  res.json({
    supabaseConfigured: sb.isConfigured,
    supabaseClientConfigured: sb.isClientConfigured,
    githubOAuthConfigured: gh.isOAuthConfigured,
    githubWebhookConfigured: gh.isWebhookConfigured,
    appUrl: getAppUrl(),
    heartbeatTimeoutSeconds: getHeartbeatTimeoutSeconds(),
  });
});

async function buildProjectSummaries(projects: Project[]): Promise<PublicProjectSummary[]> {
  const admin = getSupabaseAdmin();
  if (!admin || projects.length === 0) return [];

  const projectIds = projects.map((p) => p.id);
  const ownerIds = Array.from(new Set(projects.map((p) => p.owner_id)));

  const [ownersRes, sessionsRes, buildsRes, milestonesRes, eventsRes] = await Promise.all([
    admin.from('users').select('id, display_name, email').in('id', ownerIds),
    admin
      .from('development_sessions')
      .select('*')
      .in('project_id', projectIds)
      .order('last_heartbeat_at', { ascending: false }),
    admin
      .from('builds')
      .select('*')
      .in('project_id', projectIds)
      .order('started_at', { ascending: false }),
    admin.from('milestones').select('*').in('project_id', projectIds),
    admin
      .from('development_events')
      .select('*')
      .in('project_id', projectIds)
      .eq('is_public', true)
      .order('occurred_at', { ascending: false })
      .limit(300),
  ]);

  const ownerMap = new Map<string, string>();
  for (const u of ownersRes.data ?? []) {
    ownerMap.set(u.id, u.display_name || u.email.split('@')[0]);
  }

  const sessionsByProj = new Map<string, DevelopmentSession[]>();
  for (const s of (sessionsRes.data ?? []) as DevelopmentSession[]) {
    const arr = sessionsByProj.get(s.project_id) ?? [];
    arr.push(s);
    sessionsByProj.set(s.project_id, arr);
  }

  const buildsByProj = new Map<string, Build[]>();
  for (const b of (buildsRes.data ?? []) as Build[]) {
    const arr = buildsByProj.get(b.project_id) ?? [];
    arr.push(b);
    buildsByProj.set(b.project_id, arr);
  }

  const milestonesByProj = new Map<string, Milestone[]>();
  for (const m of (milestonesRes.data ?? []) as Milestone[]) {
    const arr = milestonesByProj.get(m.project_id) ?? [];
    arr.push(m);
    milestonesByProj.set(m.project_id, arr);
  }

  const latestEventByProj = new Map<string, DevelopmentEvent>();
  const latestCommitByProj = new Map<
    string,
    { sha: string; message: string; author: string; occurred_at: string }
  >();

  for (const e of (eventsRes.data ?? []) as DevelopmentEvent[]) {
    if (!latestEventByProj.has(e.project_id)) {
      latestEventByProj.set(e.project_id, {
        ...e,
        led_status: deriveEventLedStatus(e),
      });
    }
    if (e.event_type === 'commit_pushed' && !latestCommitByProj.has(e.project_id)) {
      const sha = typeof e.metadata?.['sha'] === 'string' ? e.metadata['sha'] : '';
      if (sha) {
        latestCommitByProj.set(e.project_id, {
          sha,
          message: e.message.replace(/\s*\([0-9a-f]{7,40}\)\s*$/i, '').trim(),
          author: typeof e.metadata?.['author'] === 'string' ? e.metadata['author'] : 'Developer',
          occurred_at: e.occurred_at,
        });
      }
    }
  }

  return projects.map((project) => {
    const pSessions = sessionsByProj.get(project.id) ?? [];
    const pBuilds = buildsByProj.get(project.id) ?? [];
    const pMilestones = milestonesByProj.get(project.id) ?? [];
    const latestEvent = latestEventByProj.get(project.id) ?? null;

    const statusInfo = computeProjectStatus({
      project,
      sessions: pSessions,
      builds: pBuilds,
      latestEvent,
    });
    const roadmap = computeRoadmapProgress(pMilestones);

    return {
      ...project,
      owner_name: ownerMap.get(project.owner_id) ?? null,
      status_info: statusInfo,
      overall_progress: roadmap.overallProgress,
      milestones_completed: roadmap.completedCount,
      milestones_total: roadmap.totalCount,
      latest_event: latestEvent,
      latest_commit: latestCommitByProj.get(project.id) ?? null,
    };
  });
}

publicRouter.get('/home', async (_req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.json({
      configured: false,
      schemaReady: false,
      stats: { publicProjects: 0, activeSessions: 0, totalEvents: 0, passingBuilds: 0 },
      heatmap: buildHeatmap([]),
      projects: [],
      recentEvents: [],
      recentBuilds: [],
      activeSessions: [],
      recentCodeChanges: [],
      latestLogs: [],
    });
    return;
  }

  try {
    const { data: projectsData, error: projErr } = await admin
      .from('projects')
      .select('*')
      .eq('visibility', 'public')
      .order('last_activity_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(30);

    if (projErr) {
      res.json({
        configured: true,
        schemaReady: false,
        error: projErr.message,
        stats: { publicProjects: 0, activeSessions: 0, totalEvents: 0, passingBuilds: 0 },
        heatmap: buildHeatmap([]),
        projects: [],
        recentEvents: [],
        recentBuilds: [],
        activeSessions: [],
        recentCodeChanges: [],
        latestLogs: [],
      });
      return;
    }

    const publicProjects = (projectsData ?? []) as Project[];
    const summaries = await buildProjectSummaries(publicProjects);
    const publicIds = publicProjects.map((p) => p.id);
    const diffsAllowedIds = publicProjects.filter((p) => p.code_diffs_public).map((p) => p.id);
    const projectLookup = new Map(publicProjects.map((p) => [p.id, p]));

    if (publicIds.length === 0) {
      res.json({
        configured: true,
        schemaReady: true,
        stats: { publicProjects: 0, activeSessions: 0, totalEvents: 0, passingBuilds: 0 },
        heatmap: buildHeatmap([]),
        projects: [],
        recentEvents: [],
        recentBuilds: [],
        activeSessions: [],
        recentCodeChanges: [],
        latestLogs: [],
      });
      return;
    }

    const sinceIso = new Date(Date.now() - 183 * 86_400_000).toISOString();

    const [
      recentEventsRes,
      eventsCountRes,
      heatmapEventsRes,
      buildsRes,
      sessionsRes,
      codeRes,
      logsRes,
    ] = await Promise.all([
      admin
        .from('development_events')
        .select('*')
        .in('project_id', publicIds)
        .eq('is_public', true)
        .order('occurred_at', { ascending: false })
        .limit(25),
      admin
        .from('development_events')
        .select('id', { count: 'exact', head: true })
        .in('project_id', publicIds)
        .eq('is_public', true),
      admin
        .from('development_events')
        .select('occurred_at')
        .in('project_id', publicIds)
        .eq('is_public', true)
        .gte('occurred_at', sinceIso)
        .limit(5000),
      admin
        .from('builds')
        .select('*')
        .in('project_id', publicIds)
        .order('started_at', { ascending: false })
        .limit(16),
      admin
        .from('development_sessions')
        .select('*')
        .in('project_id', publicIds)
        .eq('status', 'active')
        .order('last_heartbeat_at', { ascending: false })
        .limit(10),
      diffsAllowedIds.length > 0
        ? admin
            .from('code_changes')
            .select('*')
            .in('project_id', diffsAllowedIds)
            .eq('is_public', true)
            .order('occurred_at', { ascending: false })
            .limit(8)
        : Promise.resolve({ data: [] }),
      admin
        .from('development_logs')
        .select('*')
        .in('project_id', publicIds)
        .eq('status', 'published')
        .order('published_at', { ascending: false, nullsFirst: false })
        .limit(6),
    ]);

    const recentEvents = attachLedStatus((recentEventsRes.data ?? []) as DevelopmentEvent[]).map(
      (ev) => {
        const p = projectLookup.get(ev.project_id);
        return {
          ...ev,
          project_name: p?.name ?? 'Project',
          project_slug: p?.slug ?? '',
          repository_full_name: p?.repository_full_name ?? null,
        };
      },
    );

    const recentBuilds = ((buildsRes.data ?? []) as Build[]).slice(0, 8).map((b) => {
      const p = projectLookup.get(b.project_id);
      return {
        ...b,
        project_name: p?.name ?? 'Project',
        project_slug: p?.slug ?? '',
      };
    });

    const activeSessionsCount = summaries.filter((p) => p.status_info.isAgentActive).length;
    const passingBuilds = ((buildsRes.data ?? []) as Build[]).filter(
      (b) => b.status === 'successful',
    ).length;

    const activeSessions = ((sessionsRes.data ?? []) as DevelopmentSession[]).map((s) => {
      const p = projectLookup.get(s.project_id);
      return {
        ...s,
        project_name: p?.name ?? 'Project',
        project_slug: p?.slug ?? '',
      };
    });

    const recentCodeChanges = ((codeRes.data ?? []) as CodeChange[]).map((cc) => {
      const p = projectLookup.get(cc.project_id);
      const counts = countDiffLines(cc);
      return {
        ...cc,
        additions: counts.additions,
        deletions: counts.deletions,
        diff_summary: cc.diff_summary ? redactSecrets(cc.diff_summary) : null,
        project_name: p?.name ?? 'Project',
        project_slug: p?.slug ?? '',
      };
    });

    const latestLogs = ((logsRes.data ?? []) as DevelopmentLog[]).map((l) => {
      const p = projectLookup.get(l.project_id);
      return {
        ...l,
        project_name: p?.name ?? 'Project',
        project_slug: p?.slug ?? '',
      };
    });

    res.json({
      configured: true,
      schemaReady: true,
      stats: {
        publicProjects: publicProjects.length,
        activeSessions: activeSessionsCount,
        totalEvents: eventsCountRes.count ?? recentEvents.length,
        passingBuilds,
      },
      heatmap: buildHeatmap((heatmapEventsRes.data ?? []) as Array<{ occurred_at: string }>, 182),
      projects: summaries,
      recentEvents,
      recentBuilds,
      activeSessions,
      recentCodeChanges,
      latestLogs,
    });
  } catch (err) {
    console.error('GET /api/home error:', err);
    res.status(500).json({ error: 'Failed to load platform overview' });
  }
});

publicRouter.get('/activity', async (req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.json({
      configured: false,
      events: [],
      total: 0,
      heatmap: buildHeatmap([]),
      projects: [],
    });
    return;
  }

  try {
    const limit = Math.min(60, Math.max(10, Number(req.query['limit'] || 30)));
    const offset = Math.max(0, Number(req.query['offset'] || 0));
    const eventType =
      typeof req.query['event_type'] === 'string' ? req.query['event_type'].trim() : 'all';
    const statusFilter =
      typeof req.query['status'] === 'string' ? req.query['status'].trim().toLowerCase() : 'all';
    const projectSlug =
      typeof req.query['project'] === 'string' ? req.query['project'].trim() : '';

    const { data: pubProjects, error: projErr } = await admin
      .from('projects')
      .select('id, name, slug, repository_full_name')
      .eq('visibility', 'public')
      .order('last_activity_at', { ascending: false, nullsFirst: false });

    if (projErr) {
      res.status(500).json({ error: projErr.message });
      return;
    }

    const projects = (pubProjects ?? []) as Array<{
      id: string;
      name: string;
      slug: string;
      repository_full_name: string | null;
    }>;

    if (projects.length === 0) {
      res.json({
        configured: true,
        events: [],
        total: 0,
        heatmap: buildHeatmap([]),
        projects: [],
      });
      return;
    }

    const projectLookup = new Map(projects.map((p) => [p.id, p]));
    const filteredProjectIds = projectSlug
      ? projects.filter((p) => p.slug === projectSlug).map((p) => p.id)
      : projects.map((p) => p.id);

    if (filteredProjectIds.length === 0) {
      res.json({
        configured: true,
        events: [],
        total: 0,
        heatmap: buildHeatmap([]),
        projects: projects.map((p) => ({ id: p.id, name: p.name, slug: p.slug })),
      });
      return;
    }

    const sinceIso = new Date(Date.now() - 183 * 86_400_000).toISOString();

    let eventsQuery = admin
      .from('development_events')
      .select('*', { count: 'exact' })
      .in('project_id', filteredProjectIds)
      .eq('is_public', true)
      .order('occurred_at', { ascending: false });

    if (eventType && eventType !== 'all') {
      eventsQuery = eventsQuery.eq('event_type', eventType);
    }

    // If status filtering is requested, fetch a broader slice and filter deterministically
    const fetchRangeEnd = statusFilter !== 'all' ? Math.max(250, offset + limit * 4) : offset + limit - 1;
    const fetchRangeStart = statusFilter !== 'all' ? 0 : offset;

    const [eventsRes, heatmapRes] = await Promise.all([
      eventsQuery.range(fetchRangeStart, fetchRangeEnd),
      admin
        .from('development_events')
        .select('occurred_at')
        .in('project_id', filteredProjectIds)
        .eq('is_public', true)
        .gte('occurred_at', sinceIso)
        .limit(5000),
    ]);

    if (eventsRes.error) {
      res.status(500).json({ error: eventsRes.error.message });
      return;
    }

    let enriched = attachLedStatus((eventsRes.data ?? []) as DevelopmentEvent[]).map((ev) => {
      const p = projectLookup.get(ev.project_id);
      return {
        ...ev,
        project_name: p?.name ?? 'Project',
        project_slug: p?.slug ?? '',
        repository_full_name: p?.repository_full_name ?? null,
      };
    });

    let total = eventsRes.count ?? enriched.length;
    if (statusFilter !== 'all') {
      enriched = enriched.filter((ev) => ev.led_status === statusFilter);
      total = enriched.length;
      enriched = enriched.slice(offset, offset + limit);
    }

    res.json({
      configured: true,
      events: enriched,
      total,
      heatmap: buildHeatmap((heatmapRes.data ?? []) as Array<{ occurred_at: string }>, 182),
      projects: projects.map((p) => ({ id: p.id, name: p.name, slug: p.slug })),
    });
  } catch (err) {
    console.error('GET /api/activity error:', err);
    res.status(500).json({ error: 'Failed to load activity stream' });
  }
});

publicRouter.get('/projects', async (req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.json({ configured: false, projects: [] });
    return;
  }

  try {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().toLowerCase() : '';
    const statusFilter =
      typeof req.query['status'] === 'string' ? req.query['status'].trim().toUpperCase() : 'ALL';

    const { data, error } = await admin
      .from('projects')
      .select('*')
      .eq('visibility', 'public')
      .order('last_activity_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (error) {
      res.status(500).json({ error: 'Failed to query public projects' });
      return;
    }

    let summaries = await buildProjectSummaries((data ?? []) as Project[]);
    if (q) {
      summaries = summaries.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q) ||
          (p.repository_full_name || '').toLowerCase().includes(q),
      );
    }
    if (statusFilter !== 'ALL') {
      summaries = summaries.filter((p) => p.status_info.status === statusFilter);
    }

    res.json({ configured: true, projects: summaries });
  } catch (err) {
    console.error('GET /api/projects error:', err);
    res.status(500).json({ error: 'Failed to list projects' });
  }
});

publicRouter.get('/projects/:slug', async (req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.status(503).json({ error: 'Supabase is not configured yet.' });
    return;
  }

  try {
    const slug = req.params.slug;
    const previewRequested = req.query['preview'] === '1';
    const eventsLimit = Math.min(50, Math.max(5, Number(req.query['events_limit'] || 25)));
    const eventsOffset = Math.max(0, Number(req.query['events_offset'] || 0));

    const { data: project, error: projErr } = await admin
      .from('projects')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();

    if (projErr || !project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const caller = await verifySupabaseUser(req);
    const isOwner = Boolean(caller && caller.id === project.owner_id);

    if (project.visibility !== 'public' && !(previewRequested && isOwner)) {
      res.status(404).json({ error: 'Project not found or private' });
      return;
    }

    const watcherFp = typeof req.query['watcher_id'] === 'string' ? req.query['watcher_id'] : '';
    const sinceIso = new Date(Date.now() - 183 * 86_400_000).toISOString();

    const [
      ownerRes,
      sessionsRes,
      eventsRes,
      eventsCountRes,
      heatmapEventsRes,
      commitEventsRes,
      codeRes,
      milestonesRes,
      logsRes,
      buildsRes,
      announcementsRes,
      integrationsRes,
      terminalRes,
      watcherRes,
    ] = await Promise.all([
      admin.from('users').select('display_name, email').eq('id', project.owner_id).maybeSingle(),
      admin
        .from('development_sessions')
        .select('*')
        .eq('project_id', project.id)
        .order('last_heartbeat_at', { ascending: false })
        .limit(20),
      admin
        .from('development_events')
        .select('*')
        .eq('project_id', project.id)
        .eq('is_public', true)
        .order('occurred_at', { ascending: false })
        .range(eventsOffset, eventsOffset + eventsLimit - 1),
      admin
        .from('development_events')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', project.id)
        .eq('is_public', true),
      admin
        .from('development_events')
        .select('occurred_at')
        .eq('project_id', project.id)
        .eq('is_public', true)
        .gte('occurred_at', sinceIso)
        .limit(3000),
      admin
        .from('development_events')
        .select('*')
        .eq('project_id', project.id)
        .eq('is_public', true)
        .eq('event_type', 'commit_pushed')
        .order('occurred_at', { ascending: false })
        .limit(60),
      project.code_diffs_public
        ? admin
            .from('code_changes')
            .select('*')
            .eq('project_id', project.id)
            .eq('is_public', true)
            .order('occurred_at', { ascending: false })
            .limit(80)
        : Promise.resolve({ data: [] }),
      admin
        .from('milestones')
        .select('*')
        .eq('project_id', project.id)
        .order('sort_order', { ascending: true }),
      admin
        .from('development_logs')
        .select('*')
        .eq('project_id', project.id)
        .eq('status', 'published')
        .order('published_at', { ascending: false, nullsFirst: false })
        .limit(30),
      admin
        .from('builds')
        .select('*')
        .eq('project_id', project.id)
        .order('started_at', { ascending: false })
        .limit(30),
      admin
        .from('announcements')
        .select('*')
        .eq('project_id', project.id)
        .eq('status', 'published')
        .order('published_at', { ascending: false, nullsFirst: false })
        .limit(10),
      admin
        .from('integrations')
        .select('provider, connection_status, last_synced_at')
        .eq('project_id', project.id),
      project.terminal_public
        ? admin
            .from('terminal_logs')
            .select('*')
            .eq('project_id', project.id)
            .eq('visibility', 'public')
            .order('occurred_at', { ascending: false })
            .limit(200)
        : Promise.resolve({ data: [] }),
      watcherFp
        ? admin
            .from('project_watchers')
            .select('id')
            .eq('project_id', project.id)
            .eq('watcher_fingerprint', watcherFp)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const typedProject = project as Project;
    const sessions = (sessionsRes.data ?? []) as DevelopmentSession[];
    const builds = (buildsRes.data ?? []) as Build[];
    const rawEvents = (eventsRes.data ?? []) as DevelopmentEvent[];
    const events = attachLedStatus(rawEvents);
    const milestones = (milestonesRes.data ?? []) as Milestone[];

    const statusInfo = computeProjectStatus({
      project: typedProject,
      sessions,
      builds,
      latestEvent: events[0] ?? null,
    });
    const roadmap = computeRoadmapProgress(milestones);

    const sanitizedChanges = ((codeRes.data ?? []) as CodeChange[]).map((cc) => {
      const counts = countDiffLines(cc);
      return {
        ...cc,
        additions: counts.additions,
        deletions: counts.deletions,
        diff_summary: cc.diff_summary ? redactSecrets(cc.diff_summary) : null,
      };
    });

    const commits = buildCommitsList(
      typedProject,
      sanitizedChanges,
      (commitEventsRes.data ?? []) as DevelopmentEvent[],
    );

    const sanitizedTerminal = ((terminalRes.data ?? []) as Array<{
      id: string;
      project_id: string;
      session_id: string | null;
      output: string;
      visibility: 'public' | 'private';
      occurred_at: string;
    }>)
      .reverse()
      .map((t) => ({
        ...t,
        output: redactSecrets(t.output),
      }));

    const ownerName = ownerRes.data?.display_name || ownerRes.data?.email?.split('@')[0] || null;

    res.json({
      project: typedProject,
      owner_name: ownerName,
      status_info: statusInfo,
      overall_progress: roadmap.overallProgress,
      milestones,
      events,
      events_total: eventsCountRes.count ?? events.length,
      commits,
      code_changes: sanitizedChanges,
      development_logs: (logsRes.data ?? []) as DevelopmentLog[],
      builds,
      announcements: (announcementsRes.data ?? []) as Announcement[],
      terminal_logs: sanitizedTerminal,
      sessions,
      heatmap: buildHeatmap((heatmapEventsRes.data ?? []) as Array<{ occurred_at: string }>, 182),
      latest_commit: commits[0] ?? null,
      integrations_summary: integrationsRes.data ?? [],
      is_watching: Boolean(watcherRes.data),
      preview_mode: Boolean(previewRequested && isOwner),
    });
  } catch (err) {
    console.error('GET /api/projects/:slug error:', err);
    res.status(500).json({ error: 'Failed to load project dashboard' });
  }
});

publicRouter.get('/projects/:slug/events', async (req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.status(503).json({ error: 'Supabase not configured' });
    return;
  }

  try {
    const slug = req.params.slug;
    const limit = Math.min(50, Math.max(5, Number(req.query['limit'] || 25)));
    const offset = Math.max(0, Number(req.query['offset'] || 0));
    const eventType =
      typeof req.query['event_type'] === 'string' ? req.query['event_type'].trim() : '';
    const statusFilter =
      typeof req.query['status'] === 'string' ? req.query['status'].trim().toLowerCase() : 'all';

    const { data: project } = await admin
      .from('projects')
      .select('id, visibility, owner_id')
      .eq('slug', slug)
      .maybeSingle();

    if (!project || project.visibility !== 'public') {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    let query = admin
      .from('development_events')
      .select('*', { count: 'exact' })
      .eq('project_id', project.id)
      .eq('is_public', true)
      .order('occurred_at', { ascending: false });

    if (eventType && eventType !== 'all') {
      query = query.eq('event_type', eventType);
    }

    const fetchRangeEnd = statusFilter !== 'all' ? Math.max(250, offset + limit * 4) : offset + limit - 1;
    const fetchRangeStart = statusFilter !== 'all' ? 0 : offset;

    const { data, count, error } = await query.range(fetchRangeStart, fetchRangeEnd);
    if (error) {
      res.status(500).json({ error: 'Failed to load events' });
      return;
    }

    let events = attachLedStatus((data ?? []) as DevelopmentEvent[]);
    let total = count ?? events.length;
    if (statusFilter !== 'all') {
      events = events.filter((ev) => ev.led_status === statusFilter);
      total = events.length;
      events = events.slice(offset, offset + limit);
    }

    res.json({ events, total });
  } catch (err) {
    console.error('GET /api/projects/:slug/events error:', err);
    res.status(500).json({ error: 'Failed to load events' });
  }
});

publicRouter.post('/projects/:slug/watch', async (req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.status(503).json({ error: 'Supabase not configured' });
    return;
  }

  try {
    const slug = req.params.slug;
    const rawId =
      typeof req.body?.watcher_id === 'string' && req.body.watcher_id.trim()
        ? req.body.watcher_id.trim()
        : `${req.ip || 'anon'}:${req.headers['user-agent'] || ''}`;
    const fp = crypto.createHash('sha256').update(rawId).digest('hex').slice(0, 32);

    const { data: project } = await admin
      .from('projects')
      .select('id, visibility')
      .eq('slug', slug)
      .maybeSingle();

    if (!project || project.visibility !== 'public') {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const { data: existing } = await admin
      .from('project_watchers')
      .select('id')
      .eq('project_id', project.id)
      .eq('watcher_fingerprint', fp)
      .maybeSingle();

    let watching = false;
    if (existing) {
      await admin.from('project_watchers').delete().eq('id', existing.id);
      watching = false;
    } else {
      await admin.from('project_watchers').insert({
        project_id: project.id,
        watcher_fingerprint: fp,
      });
      watching = true;
    }

    const { count } = await admin
      .from('project_watchers')
      .select('id', { count: 'exact', head: true })
      .eq('project_id', project.id);

    const watchersCount = count ?? 0;
    await admin
      .from('projects')
      .update({ watchers_count: watchersCount })
      .eq('id', project.id);

    res.json({ watching, watchers_count: watchersCount });
  } catch (err) {
    console.error('POST /api/projects/:slug/watch error:', err);
    res.status(500).json({ error: 'Failed to update watch status' });
  }
});

publicRouter.get('/projects/:slug/stream', async (req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.status(503).json({ error: 'Supabase not configured' });
    return;
  }

  const slug = req.params.slug;
  const { data: project } = await admin
    .from('projects')
    .select('id, visibility, owner_id')
    .eq('slug', slug)
    .maybeSingle();

  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  if (project.visibility !== 'public') {
    const caller = await verifySupabaseUser(req);
    if (!caller || caller.id !== project.owner_id) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ slug, ts: new Date().toISOString() })}\n\n`);

  const unsubscribe = subscribeProjectStream(slug, res);
  req.on('close', () => {
    unsubscribe();
  });
});

publicRouter.get('/changelog', async (_req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.json({ configured: false, logs: [], announcements: [] });
    return;
  }

  try {
    const { data: pubProjects } = await admin
      .from('projects')
      .select('id, name, slug')
      .eq('visibility', 'public');

    const projects = (pubProjects ?? []) as Array<{ id: string; name: string; slug: string }>;
    if (projects.length === 0) {
      res.json({ configured: true, logs: [], announcements: [] });
      return;
    }

    const ids = projects.map((p) => p.id);
    const lookup = new Map(projects.map((p) => [p.id, p]));

    const [logsRes, annRes] = await Promise.all([
      admin
        .from('development_logs')
        .select('*')
        .in('project_id', ids)
        .eq('status', 'published')
        .order('published_at', { ascending: false, nullsFirst: false })
        .limit(40),
      admin
        .from('announcements')
        .select('*')
        .in('project_id', ids)
        .eq('status', 'published')
        .order('published_at', { ascending: false, nullsFirst: false })
        .limit(20),
    ]);

    const logs = ((logsRes.data ?? []) as DevelopmentLog[]).map((l) => ({
      ...l,
      project_name: lookup.get(l.project_id)?.name ?? 'Project',
      project_slug: lookup.get(l.project_id)?.slug ?? '',
    }));

    const announcements = ((annRes.data ?? []) as Announcement[]).map((a) => ({
      ...a,
      project_name: lookup.get(a.project_id)?.name ?? 'Project',
      project_slug: lookup.get(a.project_id)?.slug ?? '',
    }));

    res.json({ configured: true, logs, announcements });
  } catch (err) {
    console.error('GET /api/changelog error:', err);
    res.status(500).json({ error: 'Failed to load changelog' });
  }
});
