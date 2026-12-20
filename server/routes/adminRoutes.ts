import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import { isAdminEmailAllowed } from '../config.ts';
import { GITHUB_SESSION_COOKIE_NAME, getGitHubSession } from '../oauthHelpers.ts';
import { broadcastProjectUpdate } from '../realtime.ts';
import {
  decryptSecret,
  encryptSecret,
  generateProjectApiKey,
  isSafeHttpUrl,
  redactSecrets,
  sanitizeSlug,
} from '../security.ts';
import { computeProjectStatus, computeRoadmapProgress } from '../statusEngine.ts';
import { getSupabaseAdmin, recordAuditLog, verifySupabaseUser, type AuthenticatedUser } from '../supabase.ts';
import type { Build, DevelopmentEvent, DevelopmentSession, Milestone, Project } from '../../src/types/buildlog.ts';
import { getWebhookEndpointUrl, syncGitHubRepository } from './githubRoutes.ts';

export const adminRouter = Router();

interface AuthedRequest extends Request {
  authUser?: AuthenticatedUser;
}

async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.status(503).json({ error: 'Supabase is not configured.' });
    return;
  }
  const user = await verifySupabaseUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (!isAdminEmailAllowed(user.email)) {
    res.status(403).json({
      error: 'Access denied. This account is not listed in ADMIN_EMAILS.',
    });
    return;
  }
  req.authUser = user;
  next();
}

adminRouter.use(requireAdmin);

async function requireOwnedProject(projectId: string, ownerId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  const { data } = await admin
    .from('projects')
    .select('*')
    .eq('id', projectId)
    .eq('owner_id', ownerId)
    .maybeSingle();
  return data as Project | null;
}

adminRouter.get('/overview', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;

  try {
    const { data: projectsData, error } = await admin
      .from('projects')
      .select('*')
      .eq('owner_id', user.id)
      .order('updated_at', { ascending: false });

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    const projects = (projectsData ?? []) as Project[];
    const ids = projects.map((p) => p.id);

    if (ids.length === 0) {
      res.json({
        stats: {
          totalProjects: 0,
          activeSessions: 0,
          recentEvents: 0,
          failedBuilds: 0,
          completedMilestones: 0,
          connectedIntegrations: 0,
        },
        projects: [],
        recentEvents: [],
        auditLogs: [],
        webhookEndpointUrl: getWebhookEndpointUrl(),
      });
      return;
    }

    const [sessionsRes, eventsRes, buildsRes, milestonesRes, integrationsRes, auditRes] =
      await Promise.all([
        admin.from('development_sessions').select('*').in('project_id', ids),
        admin
          .from('development_events')
          .select('*')
          .in('project_id', ids)
          .order('occurred_at', { ascending: false })
          .limit(30),
        admin
          .from('builds')
          .select('*')
          .in('project_id', ids)
          .order('started_at', { ascending: false }),
        admin.from('milestones').select('*').in('project_id', ids),
        admin.from('integrations').select('*').in('project_id', ids),
        admin
          .from('admin_audit_logs')
          .select('*')
          .eq('actor_id', user.id)
          .order('created_at', { ascending: false })
          .limit(20),
      ]);

    const sessions = (sessionsRes.data ?? []) as DevelopmentSession[];
    const events = (eventsRes.data ?? []) as DevelopmentEvent[];
    const builds = (buildsRes.data ?? []) as Build[];
    const milestones = (milestonesRes.data ?? []) as Milestone[];
    const integrations = integrationsRes.data ?? [];

    const enrichedProjects = projects.map((project) => {
      const pSessions = sessions.filter((s) => s.project_id === project.id);
      const pBuilds = builds.filter((b) => b.project_id === project.id);
      const pMilestones = milestones.filter((m) => m.project_id === project.id);
      const latestEvent = events.find((e) => e.project_id === project.id) ?? null;

      return {
        ...project,
        status_info: computeProjectStatus({
          project,
          sessions: pSessions,
          builds: pBuilds,
          latestEvent,
        }),
        roadmap: computeRoadmapProgress(pMilestones),
      };
    });

    const activeSessions = enrichedProjects.filter((p) => p.status_info.isAgentActive).length;
    const failedBuilds = builds.filter((b) => b.status === 'failed').length;
    const completedMilestones = milestones.filter((m) => m.status === 'completed').length;
    const connectedIntegrations = integrations.filter(
      (i) => i.connection_status === 'connected',
    ).length;

    const projMap = new Map(projects.map((p) => [p.id, p]));

    res.json({
      stats: {
        totalProjects: projects.length,
        activeSessions,
        recentEvents: events.length,
        failedBuilds,
        completedMilestones,
        connectedIntegrations,
      },
      projects: enrichedProjects,
      recentEvents: events.map((e) => ({
        ...e,
        project_name: projMap.get(e.project_id)?.name ?? 'Project',
        project_slug: projMap.get(e.project_id)?.slug ?? '',
      })),
      auditLogs: auditRes.data ?? [],
      webhookEndpointUrl: getWebhookEndpointUrl(),
    });
  } catch (err) {
    console.error('GET /api/admin/overview error:', err);
    res.status(500).json({ error: 'Failed to load admin overview' });
  }
});

adminRouter.post('/projects', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const rawSlug = typeof req.body?.slug === 'string' ? req.body.slug : name;
  const slug = sanitizeSlug(rawSlug);
  const description =
    typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const repositoryUrl =
    typeof req.body?.repository_url === 'string' ? req.body.repository_url.trim() || null : null;
  const visibility =
    req.body?.visibility === 'public' || req.body?.visibility === 'archived'
      ? req.body.visibility
      : 'private';

  if (!name || !slug) {
    res.status(400).json({ error: 'Project name and valid slug are required.' });
    return;
  }
  if (!isSafeHttpUrl(repositoryUrl)) {
    res.status(400).json({ error: 'Repository URL must use http:// or https://' });
    return;
  }

  try {
    const { data, error } = await admin
      .from('projects')
      .insert({
        owner_id: user.id,
        name,
        slug,
        description,
        repository_url: repositoryUrl,
        visibility,
        development_status: 'AUTO',
        terminal_public: Boolean(req.body?.terminal_public),
        code_diffs_public: req.body?.code_diffs_public !== false,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        res.status(409).json({ error: 'A project with that slug already exists.' });
        return;
      }
      res.status(500).json({ error: error.message });
      return;
    }

    await recordAuditLog({
      projectId: data.id,
      actorId: user.id,
      action: 'project.created',
      resourceType: 'project',
      resourceId: data.id,
      details: { slug: data.slug, visibility: data.visibility },
    });

    res.status(201).json({ project: data });
  } catch (err) {
    console.error('POST /api/admin/projects error:', err);
    res.status(500).json({ error: 'Failed to create project' });
  }
});

// Explicit Admin Starter Template button (creates real editable DB records, zero fake LIVE status or fake commits)
adminRouter.post('/projects/starter-template', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;

  try {
    const suffix = crypto.randomBytes(2).toString('hex');
    const slug = `starter-project-${suffix}`;
    const nowIso = new Date().toISOString();

    const baseStarter = {
      owner_id: user.id,
      name: 'Starter Workspace Project',
      slug,
      description:
        '[Sample Project] Editable starter project ready for your GitHub repository, coding-agent webhook, and live terminal stream.',
      visibility: 'public',
      development_status: 'AUTO',
      terminal_public: true,
      code_diffs_public: true,
      last_activity_at: nowIso,
    };

    let insertRes = await admin
      .from('projects')
      .insert({ ...baseStarter, is_sample: true })
      .select('*')
      .single();
    if (insertRes.error) {
      insertRes = await admin.from('projects').insert(baseStarter).select('*').single();
    }
    const { data: project, error } = insertRes;

    if (error || !project) {
      res.status(500).json({ error: error?.message || 'Could not create starter project' });
      return;
    }

    await Promise.all([
      admin.from('milestones').insert([
        {
          project_id: project.id,
          title: 'Connect GitHub Repository & Webhooks',
          description: 'Link your repository in Admin > Integrations to start capturing real commits and Actions builds.',
          status: 'in_progress',
          priority: 'high',
          progress: 25,
          sort_order: 0,
        },
        {
          project_id: project.id,
          title: 'Enable Coding Agent & Terminal Stream',
          description: 'Mint a scoped API key and stream real terminal output or agent task events.',
          status: 'planned',
          priority: 'medium',
          progress: 0,
          sort_order: 1,
        },
      ]),
      admin.from('development_logs').insert({
        project_id: project.id,
        author_id: user.id,
        author_name: user.displayName,
        title: 'Project Workspace Initialized',
        summary: 'Created the BUILDLOG workspace and configured initial roadmap milestones.',
        content:
          'This starter entry was created in your Supabase database so you can immediately inspect the public layout and edit or replace it from the Admin Development Log Editor.',
        tags: ['setup', 'milestone'],
        status: 'published',
        published_at: nowIso,
      }),
      admin.from('development_events').insert({
        project_id: project.id,
        source: 'admin',
        event_type: 'custom_event',
        message: 'Project workspace initialized by owner',
        metadata: { template: 'starter' },
        is_manual: true,
        is_public: true,
        occurred_at: nowIso,
      }),
    ]);

    await recordAuditLog({
      projectId: project.id,
      actorId: user.id,
      action: 'project.starter_template_created',
      resourceType: 'project',
      resourceId: project.id,
    });

    res.status(201).json({ project });
  } catch (err) {
    console.error('Starter template error:', err);
    res.status(500).json({ error: 'Failed to initialize starter project' });
  }
});

adminRouter.get('/projects/:id/workspace', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const project = await requireOwnedProject(req.params.id, req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  try {
    const [
      sessionsRes,
      eventsRes,
      codeRes,
      milestonesRes,
      logsRes,
      buildsRes,
      announcementsRes,
      integrationsRes,
      keysRes,
    ] = await Promise.all([
      admin
        .from('development_sessions')
        .select('*')
        .eq('project_id', project.id)
        .order('last_heartbeat_at', { ascending: false })
        .limit(15),
      admin
        .from('development_events')
        .select('*')
        .eq('project_id', project.id)
        .order('occurred_at', { ascending: false })
        .limit(100),
      admin
        .from('code_changes')
        .select('*')
        .eq('project_id', project.id)
        .order('occurred_at', { ascending: false })
        .limit(60),
      admin
        .from('milestones')
        .select('*')
        .eq('project_id', project.id)
        .order('sort_order', { ascending: true }),
      admin
        .from('development_logs')
        .select('*')
        .eq('project_id', project.id)
        .order('created_at', { ascending: false }),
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
        .order('created_at', { ascending: false }),
      admin
        .from('integrations')
        .select('id, project_id, provider, configuration, connection_status, last_synced_at, created_at, encrypted_credentials')
        .eq('project_id', project.id),
      admin
        .from('project_api_keys')
        .select('id, project_id, name, key_prefix, scopes, last_used_at, revoked_at, created_at')
        .eq('project_id', project.id)
        .order('created_at', { ascending: false }),
    ]);

    const sessions = (sessionsRes.data ?? []) as DevelopmentSession[];
    const builds = (buildsRes.data ?? []) as Build[];
    const events = (eventsRes.data ?? []) as DevelopmentEvent[];
    const milestones = (milestonesRes.data ?? []) as Milestone[];

    const integrations = (integrationsRes.data ?? []).map((row) => ({
      id: row.id,
      project_id: row.project_id,
      provider: row.provider,
      configuration: row.configuration,
      connection_status: row.connection_status,
      last_synced_at: row.last_synced_at,
      created_at: row.created_at,
      has_credentials: Boolean(row.encrypted_credentials),
    }));

    res.json({
      project,
      status_info: computeProjectStatus({
        project,
        sessions,
        builds,
        latestEvent: events[0] ?? null,
      }),
      roadmap_summary: computeRoadmapProgress(milestones),
      sessions,
      events,
      code_changes: codeRes.data ?? [],
      milestones,
      development_logs: logsRes.data ?? [],
      builds,
      announcements: announcementsRes.data ?? [],
      integrations,
      api_keys: keysRes.data ?? [],
      webhook_url: getWebhookEndpointUrl(),
    });
  } catch (err) {
    console.error('GET /api/admin/projects/:id/workspace error:', err);
    res.status(500).json({ error: 'Failed to load project workspace' });
  }
});

adminRouter.patch('/projects/:id', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;
  const project = await requireOwnedProject(req.params.id, user.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (typeof req.body?.name === 'string' && req.body.name.trim()) {
    updates['name'] = req.body.name.trim();
  }
  if (typeof req.body?.slug === 'string' && sanitizeSlug(req.body.slug)) {
    updates['slug'] = sanitizeSlug(req.body.slug);
  }
  if (typeof req.body?.description === 'string') {
    updates['description'] = req.body.description;
  }
  if (req.body?.repository_url !== undefined) {
    const repoUrl = typeof req.body.repository_url === 'string' ? req.body.repository_url.trim() || null : null;
    if (!isSafeHttpUrl(repoUrl)) {
      res.status(400).json({ error: 'Invalid repository URL' });
      return;
    }
    updates['repository_url'] = repoUrl;
  }
  if (typeof req.body?.default_branch === 'string' && req.body.default_branch.trim()) {
    updates['default_branch'] = req.body.default_branch.trim();
  }
  if (['public', 'private', 'archived'].includes(req.body?.visibility)) {
    updates['visibility'] = req.body.visibility;
  }
  if (
    ['AUTO', 'LIVE', 'BUILDING', 'TESTING', 'DEPLOYING', 'PAUSED', 'IDLE', 'OFFLINE'].includes(
      req.body?.development_status,
    )
  ) {
    updates['development_status'] = req.body.development_status;
  }
  if (typeof req.body?.terminal_public === 'boolean') {
    updates['terminal_public'] = req.body.terminal_public;
  }
  if (typeof req.body?.code_diffs_public === 'boolean') {
    updates['code_diffs_public'] = req.body.code_diffs_public;
  }
  if (typeof req.body?.heartbeat_timeout_seconds === 'number') {
    updates['heartbeat_timeout_seconds'] = Math.max(
      15,
      Math.min(3600, Math.round(req.body.heartbeat_timeout_seconds)),
    );
  }
  if (req.body?.logo_url !== undefined) {
    if (!isSafeHttpUrl(req.body.logo_url)) {
      res.status(400).json({ error: 'Invalid logo URL' });
      return;
    }
    updates['logo_url'] = req.body.logo_url || null;
  }
  if (req.body?.cover_url !== undefined) {
    if (!isSafeHttpUrl(req.body.cover_url)) {
      res.status(400).json({ error: 'Invalid cover URL' });
      return;
    }
    updates['cover_url'] = req.body.cover_url || null;
  }

  try {
    const { data, error } = await admin
      .from('projects')
      .update(updates)
      .eq('id', project.id)
      .select('*')
      .single();

    if (error) {
      res.status(error.code === '23505' ? 409 : 500).json({ error: error.message });
      return;
    }

    await recordAuditLog({
      projectId: project.id,
      actorId: user.id,
      action: 'project.updated',
      resourceType: 'project',
      resourceId: project.id,
      details: { fields: Object.keys(updates) },
    });

    broadcastProjectUpdate(data.slug, { type: 'status', data: { project: data } });
    res.json({ project: data });
  } catch (err) {
    console.error('PATCH /api/admin/projects/:id error:', err);
    res.status(500).json({ error: 'Failed to update project' });
  }
});

adminRouter.delete('/projects/:id', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;
  const project = await requireOwnedProject(req.params.id, user.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  await recordAuditLog({
    projectId: null,
    actorId: user.id,
    action: 'project.deleted',
    resourceType: 'project',
    resourceId: project.id,
    details: { name: project.name, slug: project.slug },
  });

  const { error } = await admin.from('projects').delete().eq('id', project.id);
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json({ ok: true });
});

// Upload logo or cover image to Supabase Storage
adminRouter.post('/projects/:id/assets', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;
  const project = await requireOwnedProject(req.params.id, user.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  const kind = req.body?.kind === 'cover' ? 'cover' : 'logo';
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|svg\+xml));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Provide a valid PNG, JPEG, WebP, or SVG image.' });
    return;
  }

  const mimeType = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 4 * 1024 * 1024) {
    res.status(400).json({ error: 'Image exceeds 4MB upload limit.' });
    return;
  }

  const ext = mimeType.includes('png')
    ? 'png'
    : mimeType.includes('webp')
      ? 'webp'
      : mimeType.includes('svg')
        ? 'svg'
        : 'jpg';
  const objectPath = `${project.id}/${kind}-${Date.now()}.${ext}`;

  const { error: uploadErr } = await admin.storage
    .from('project-assets')
    .upload(objectPath, buffer, { contentType: mimeType, upsert: true });

  if (uploadErr) {
    res.status(500).json({ error: `Storage upload failed: ${uploadErr.message}` });
    return;
  }

  const { data: pubUrlData } = admin.storage.from('project-assets').getPublicUrl(objectPath);
  const publicUrl = pubUrlData.publicUrl;
  const field = kind === 'cover' ? 'cover_url' : 'logo_url';

  const { data: updated } = await admin
    .from('projects')
    .update({ [field]: publicUrl })
    .eq('id', project.id)
    .select('*')
    .single();

  await recordAuditLog({
    projectId: project.id,
    actorId: user.id,
    action: `project.${kind}_uploaded`,
    resourceType: 'project',
    resourceId: project.id,
  });

  res.json({ url: publicUrl, project: updated });
});

// Milestones CRUD + Reorder
adminRouter.post('/projects/:id/milestones', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;
  const project = await requireOwnedProject(req.params.id, user.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  if (!title) {
    res.status(400).json({ error: 'Milestone title is required.' });
    return;
  }

  const status = ['planned', 'in_progress', 'completed', 'blocked', 'cancelled'].includes(
    req.body?.status,
  )
    ? req.body.status
    : 'planned';
  const priority = ['low', 'medium', 'high', 'critical'].includes(req.body?.priority)
    ? req.body.priority
    : 'medium';
  const progress =
    status === 'completed'
      ? 100
      : Math.max(0, Math.min(100, Number(req.body?.progress ?? 0)));

  const { count } = await admin
    .from('milestones')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', project.id);

  const { data, error } = await admin
    .from('milestones')
    .insert({
      project_id: project.id,
      title,
      description: typeof req.body?.description === 'string' ? req.body.description : '',
      status,
      priority,
      progress,
      related_tasks: Array.isArray(req.body?.related_tasks) ? req.body.related_tasks : [],
      start_date: req.body?.start_date || null,
      target_date: req.body?.target_date || null,
      completed_at: status === 'completed' ? new Date().toISOString() : null,
      sort_order: count ?? 0,
    })
    .select('*')
    .single();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  await recordAuditLog({
    projectId: project.id,
    actorId: user.id,
    action: 'milestone.created',
    resourceType: 'milestone',
    resourceId: data.id,
  });

  broadcastProjectUpdate(project.slug, { type: 'milestone', data });
  res.status(201).json({ milestone: data });
});

adminRouter.patch('/milestones/:milestoneId', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;

  const { data: existing } = await admin
    .from('milestones')
    .select('*')
    .eq('id', req.params.milestoneId)
    .maybeSingle();

  if (!existing) {
    res.status(404).json({ error: 'Milestone not found' });
    return;
  }
  const project = await requireOwnedProject(existing.project_id, user.id);
  if (!project) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (typeof req.body?.title === 'string' && req.body.title.trim()) {
    updates['title'] = req.body.title.trim();
  }
  if (typeof req.body?.description === 'string') {
    updates['description'] = req.body.description;
  }
  if (['planned', 'in_progress', 'completed', 'blocked', 'cancelled'].includes(req.body?.status)) {
    updates['status'] = req.body.status;
    if (req.body.status === 'completed' && existing.status !== 'completed') {
      updates['completed_at'] = new Date().toISOString();
      updates['progress'] = 100;
    } else if (req.body.status !== 'completed') {
      updates['completed_at'] = null;
    }
  }
  if (['low', 'medium', 'high', 'critical'].includes(req.body?.priority)) {
    updates['priority'] = req.body.priority;
  }
  if (typeof req.body?.progress === 'number' && updates['status'] !== 'completed') {
    updates['progress'] = Math.max(0, Math.min(100, Math.round(req.body.progress)));
  }
  if (Array.isArray(req.body?.related_tasks)) {
    updates['related_tasks'] = req.body.related_tasks;
  }
  if (req.body?.start_date !== undefined) {
    updates['start_date'] = req.body.start_date || null;
  }
  if (req.body?.target_date !== undefined) {
    updates['target_date'] = req.body.target_date || null;
  }

  const { data, error } = await admin
    .from('milestones')
    .update(updates)
    .eq('id', existing.id)
    .select('*')
    .single();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  // Record milestone completion event automatically
  if (updates['status'] === 'completed' && existing.status !== 'completed') {
    const nowIso = new Date().toISOString();
    const { data: ev } = await admin
      .from('development_events')
      .insert({
        project_id: project.id,
        source: 'roadmap',
        event_type: 'milestone_completed',
        message: `Completed milestone: ${data.title}`,
        metadata: { milestone_id: data.id },
        is_manual: false,
        is_public: true,
        occurred_at: nowIso,
      })
      .select('*')
      .single();
    if (ev) broadcastProjectUpdate(project.slug, { type: 'event', data: ev });
  }

  broadcastProjectUpdate(project.slug, { type: 'milestone', data });
  res.json({ milestone: data });
});

adminRouter.post('/projects/:id/milestones/reorder', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const project = await requireOwnedProject(req.params.id, req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  const orderedIds = Array.isArray(req.body?.orderedIds)
    ? (req.body.orderedIds as string[])
    : [];

  await Promise.all(
    orderedIds.map((id, idx) =>
      admin
        .from('milestones')
        .update({ sort_order: idx })
        .eq('id', id)
        .eq('project_id', project.id),
    ),
  );

  broadcastProjectUpdate(project.slug, { type: 'milestone', data: { reordered: true } });
  res.json({ ok: true });
});

adminRouter.delete('/milestones/:milestoneId', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const { data: existing } = await admin
    .from('milestones')
    .select('id, project_id')
    .eq('id', req.params.milestoneId)
    .maybeSingle();

  if (!existing) {
    res.status(404).json({ error: 'Milestone not found' });
    return;
  }
  const project = await requireOwnedProject(existing.project_id, req.authUser!.id);
  if (!project) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  await admin.from('milestones').delete().eq('id', existing.id);
  broadcastProjectUpdate(project.slug, { type: 'milestone', data: { deleted: existing.id } });
  res.json({ ok: true });
});

// Development Logs CRUD
adminRouter.post('/projects/:id/logs', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;
  const project = await requireOwnedProject(req.params.id, user.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  const status = req.body?.status === 'published' ? 'published' : 'draft';
  if (!title || !content) {
    res.status(400).json({ error: 'Title and content are required.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await admin
    .from('development_logs')
    .insert({
      project_id: project.id,
      author_id: user.id,
      author_name: user.displayName,
      title,
      summary: typeof req.body?.summary === 'string' ? req.body.summary.trim() : '',
      content,
      images: Array.isArray(req.body?.images) ? req.body.images.filter(isSafeHttpUrl) : [],
      related_commits: Array.isArray(req.body?.related_commits) ? req.body.related_commits : [],
      related_milestone_ids: Array.isArray(req.body?.related_milestone_ids)
        ? req.body.related_milestone_ids
        : [],
      tags: Array.isArray(req.body?.tags) ? req.body.tags : [],
      status,
      published_at: status === 'published' ? nowIso : null,
    })
    .select('*')
    .single();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  if (status === 'published') {
    await admin.from('projects').update({ last_activity_at: nowIso }).eq('id', project.id);
    const { data: ev } = await admin
      .from('development_events')
      .insert({
        project_id: project.id,
        source: 'journal',
        event_type: 'daily_update_published',
        message: `Published development log: ${title}`,
        metadata: { log_id: data.id },
        is_manual: false,
        is_public: true,
        occurred_at: nowIso,
      })
      .select('*')
      .single();

    if (ev) broadcastProjectUpdate(project.slug, { type: 'event', data: ev });
    broadcastProjectUpdate(project.slug, { type: 'log', data });
  }

  res.status(201).json({ log: data });
});

adminRouter.patch('/logs/:logId', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const { data: existing } = await admin
    .from('development_logs')
    .select('*')
    .eq('id', req.params.logId)
    .maybeSingle();

  if (!existing) {
    res.status(404).json({ error: 'Log not found' });
    return;
  }
  const project = await requireOwnedProject(existing.project_id, req.authUser!.id);
  if (!project) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (typeof req.body?.title === 'string' && req.body.title.trim()) {
    updates['title'] = req.body.title.trim();
  }
  if (typeof req.body?.summary === 'string') {
    updates['summary'] = req.body.summary.trim();
  }
  if (typeof req.body?.content === 'string') {
    updates['content'] = req.body.content;
  }
  if (Array.isArray(req.body?.tags)) {
    updates['tags'] = req.body.tags;
  }
  if (Array.isArray(req.body?.related_commits)) {
    updates['related_commits'] = req.body.related_commits;
  }
  if (Array.isArray(req.body?.images)) {
    updates['images'] = req.body.images.filter(isSafeHttpUrl);
  }
  if (req.body?.status === 'published' || req.body?.status === 'draft') {
    updates['status'] = req.body.status;
    if (req.body.status === 'published' && !existing.published_at) {
      updates['published_at'] = new Date().toISOString();
    }
  }

  const { data, error } = await admin
    .from('development_logs')
    .update(updates)
    .eq('id', existing.id)
    .select('*')
    .single();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  if (data.status === 'published') {
    broadcastProjectUpdate(project.slug, { type: 'log', data });
  }
  res.json({ log: data });
});

adminRouter.delete('/logs/:logId', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const { data: existing } = await admin
    .from('development_logs')
    .select('id, project_id')
    .eq('id', req.params.logId)
    .maybeSingle();

  if (!existing) {
    res.status(404).json({ error: 'Log not found' });
    return;
  }
  const project = await requireOwnedProject(existing.project_id, req.authUser!.id);
  if (!project) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  await admin.from('development_logs').delete().eq('id', existing.id);
  res.json({ ok: true });
});

// Announcements CRUD
adminRouter.post('/projects/:id/announcements', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const project = await requireOwnedProject(req.params.id, req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  const status = req.body?.status === 'published' ? 'published' : 'draft';
  if (!title || !content) {
    res.status(400).json({ error: 'Title and content are required.' });
    return;
  }

  const { data, error } = await admin
    .from('announcements')
    .insert({
      project_id: project.id,
      title,
      content,
      status,
      published_at: status === 'published' ? new Date().toISOString() : null,
    })
    .select('*')
    .single();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  if (status === 'published') {
    broadcastProjectUpdate(project.slug, { type: 'announcement', data });
  }
  res.status(201).json({ announcement: data });
});

adminRouter.patch('/announcements/:announcementId', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const { data: existing } = await admin
    .from('announcements')
    .select('*')
    .eq('id', req.params.announcementId)
    .maybeSingle();
  if (!existing) {
    res.status(404).json({ error: 'Announcement not found' });
    return;
  }
  const project = await requireOwnedProject(existing.project_id, req.authUser!.id);
  if (!project) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (typeof req.body?.title === 'string') updates['title'] = req.body.title.trim();
  if (typeof req.body?.content === 'string') updates['content'] = req.body.content.trim();
  if (req.body?.status === 'published' || req.body?.status === 'draft') {
    updates['status'] = req.body.status;
    if (req.body.status === 'published' && !existing.published_at) {
      updates['published_at'] = new Date().toISOString();
    }
  }

  const { data, error } = await admin
    .from('announcements')
    .update(updates)
    .eq('id', existing.id)
    .select('*')
    .single();
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  if (data.status === 'published') {
    broadcastProjectUpdate(project.slug, { type: 'announcement', data });
  }
  res.json({ announcement: data });
});

adminRouter.delete('/announcements/:announcementId', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const { data: existing } = await admin
    .from('announcements')
    .select('id, project_id')
    .eq('id', req.params.announcementId)
    .maybeSingle();
  if (!existing) {
    res.status(404).json({ error: 'Announcement not found' });
    return;
  }
  const project = await requireOwnedProject(existing.project_id, req.authUser!.id);
  if (!project) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  await admin.from('announcements').delete().eq('id', existing.id);
  res.json({ ok: true });
});

// Manual event creation & event visibility moderation
adminRouter.post('/projects/:id/events', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;
  const project = await requireOwnedProject(req.params.id, user.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const eventType =
    typeof req.body?.event_type === 'string' ? req.body.event_type.trim() : 'custom_event';
  const isPublic = req.body?.is_public !== false;
  if (!message) {
    res.status(400).json({ error: 'Event message is required.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await admin
    .from('development_events')
    .insert({
      project_id: project.id,
      source: 'manual',
      event_type: eventType,
      message: redactSecrets(message),
      metadata: { author: user.displayName },
      is_manual: true,
      is_public: isPublic,
      occurred_at: nowIso,
    })
    .select('*')
    .single();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  await admin.from('projects').update({ last_activity_at: nowIso }).eq('id', project.id);
  if (isPublic) broadcastProjectUpdate(project.slug, { type: 'event', data });
  res.status(201).json({ event: data });
});

adminRouter.patch('/events/:eventId', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;
  const { data: existing } = await admin
    .from('development_events')
    .select('*')
    .eq('id', req.params.eventId)
    .maybeSingle();

  if (!existing) {
    res.status(404).json({ error: 'Event not found' });
    return;
  }
  const project = await requireOwnedProject(existing.project_id, user.id);
  if (!project) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (typeof req.body?.is_public === 'boolean') {
    updates['is_public'] = req.body.is_public;
  }
  // Enforce provenance integrity: only manually authored events allow message edits
  if (typeof req.body?.message === 'string') {
    if (!existing.is_manual) {
      res.status(403).json({
        error: 'Automated Git/CI/Agent event messages cannot be altered; you can only hide them from public view.',
      });
      return;
    }
    updates['message'] = redactSecrets(req.body.message.trim());
  }

  const { data, error } = await admin
    .from('development_events')
    .update(updates)
    .eq('id', existing.id)
    .select('*')
    .single();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  await recordAuditLog({
    projectId: project.id,
    actorId: user.id,
    action: 'event.moderated',
    resourceType: 'development_event',
    resourceId: existing.id,
    details: updates,
  });

  res.json({ event: data });
});

adminRouter.patch('/code-changes/:changeId', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const { data: existing } = await admin
    .from('code_changes')
    .select('*')
    .eq('id', req.params.changeId)
    .maybeSingle();
  if (!existing) {
    res.status(404).json({ error: 'Code change not found' });
    return;
  }
  const project = await requireOwnedProject(existing.project_id, req.authUser!.id);
  if (!project) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const isPublic = typeof req.body?.is_public === 'boolean' ? req.body.is_public : existing.is_public;
  const { data } = await admin
    .from('code_changes')
    .update({ is_public: isPublic })
    .eq('id', existing.id)
    .select('*')
    .single();
  res.json({ code_change: data });
});

// API Keys for coding agent & terminal agent authentication
adminRouter.post('/projects/:id/api-keys', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;
  const project = await requireOwnedProject(req.params.id, user.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  const name = typeof req.body?.name === 'string' && req.body.name.trim()
    ? req.body.name.trim()
    : 'Coding & Terminal Agent Key';
  const scopes = Array.isArray(req.body?.scopes)
    ? (req.body.scopes as string[])
    : ['events:write', 'terminal:write'];

  const { rawKey, keyPrefix, keyHash } = generateProjectApiKey();

  const { data, error } = await admin
    .from('project_api_keys')
    .insert({
      project_id: project.id,
      name,
      key_prefix: keyPrefix,
      key_hash: keyHash,
      scopes,
    })
    .select('id, project_id, name, key_prefix, scopes, last_used_at, revoked_at, created_at')
    .single();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  await recordAuditLog({
    projectId: project.id,
    actorId: user.id,
    action: 'api_key.created',
    resourceType: 'project_api_key',
    resourceId: data.id,
    details: { name, key_prefix: keyPrefix },
  });

  res.status(201).json({ api_key: data, raw_key: rawKey });
});

adminRouter.delete('/api-keys/:keyId', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;
  const { data: keyRow } = await admin
    .from('project_api_keys')
    .select('id, project_id')
    .eq('id', req.params.keyId)
    .maybeSingle();

  if (!keyRow) {
    res.status(404).json({ error: 'API key not found' });
    return;
  }
  const project = await requireOwnedProject(keyRow.project_id, user.id);
  if (!project) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  await admin
    .from('project_api_keys')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', keyRow.id);

  await recordAuditLog({
    projectId: project.id,
    actorId: user.id,
    action: 'api_key.revoked',
    resourceType: 'project_api_key',
    resourceId: keyRow.id,
  });

  res.json({ ok: true });
});

// GitHub repo connection & historical sync
adminRouter.post('/projects/:id/integrations/github', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const user = req.authUser!;
  const project = await requireOwnedProject(req.params.id, user.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  const repoFullName =
    typeof req.body?.repo_full_name === 'string' ? req.body.repo_full_name.trim() : '';
  const manualPat =
    typeof req.body?.personal_access_token === 'string'
      ? req.body.personal_access_token.trim()
      : '';
  const webhookSecret =
    typeof req.body?.webhook_secret === 'string' && req.body.webhook_secret.trim()
      ? req.body.webhook_secret.trim()
      : crypto.randomBytes(24).toString('hex');

  if (!repoFullName || !/^[\w.-]+\/[\w.-]+$/.test(repoFullName)) {
    res.status(400).json({ error: 'Repository name must be in owner/repo format.' });
    return;
  }

  const sid = req.cookies?.[GITHUB_SESSION_COOKIE_NAME] as string | undefined;
  const ghSession = getGitHubSession(sid);
  const token = manualPat || ghSession?.accessToken || '';

  if (!token) {
    res.status(400).json({
      error: 'Connect GitHub via OAuth or supply a Personal Access Token to synchronize repository data.',
    });
    return;
  }

  try {
    const encryptedCreds = encryptSecret(
      JSON.stringify({
        token,
        webhook_secret: webhookSecret,
      }),
    );

    await admin.from('integrations').upsert(
      [
        {
          project_id: project.id,
          provider: 'github',
          encrypted_credentials: encryptedCreds,
          configuration: {
            repo_full_name: repoFullName,
            webhook_url: getWebhookEndpointUrl(),
            auth_mode: manualPat ? 'pat' : 'oauth',
          },
          connection_status: 'connected',
        },
        {
          project_id: project.id,
          provider: 'github_actions',
          configuration: { repo_full_name: repoFullName },
          connection_status: 'connected',
        },
      ],
      { onConflict: 'project_id,provider' },
    );

    const syncResult = await syncGitHubRepository({
      projectId: project.id,
      projectSlug: project.slug,
      repoFullName,
      token,
    });

    await recordAuditLog({
      projectId: project.id,
      actorId: user.id,
      action: 'integration.github_connected',
      resourceType: 'integration',
      resourceId: repoFullName,
      details: syncResult,
    });

    res.json({
      ok: true,
      webhook_url: getWebhookEndpointUrl(),
      webhook_secret: webhookSecret,
      ...syncResult,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'GitHub repository sync failed',
    });
  }
});

adminRouter.post('/projects/:id/integrations/github/sync', async (req: AuthedRequest, res) => {
  const admin = getSupabaseAdmin()!;
  const project = await requireOwnedProject(req.params.id, req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }

  const { data: integration } = await admin
    .from('integrations')
    .select('*')
    .eq('project_id', project.id)
    .eq('provider', 'github')
    .maybeSingle();

  const repoFullName =
    project.repository_full_name ||
    (integration?.configuration?.['repo_full_name'] as string | undefined);

  if (!repoFullName) {
    res.status(400).json({ error: 'No GitHub repository is connected yet.' });
    return;
  }

  let token = '';
  if (integration?.encrypted_credentials) {
    const dec = decryptSecret(integration.encrypted_credentials);
    if (dec) {
      try {
        token = (JSON.parse(dec) as { token?: string }).token || '';
      } catch {
        token = '';
      }
    }
  }
  if (!token) {
    const sid = req.cookies?.[GITHUB_SESSION_COOKIE_NAME] as string | undefined;
    token = getGitHubSession(sid)?.accessToken || '';
  }

  if (!token) {
    res.status(400).json({ error: 'GitHub credentials expired or missing. Reconnect GitHub OAuth.' });
    return;
  }

  try {
    const result = await syncGitHubRepository({
      projectId: project.id,
      projectSlug: project.slug,
      repoFullName,
      token,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to synchronize repository',
    });
  }
});
