import { Router } from 'express';
import { broadcastProjectUpdate, broadcastTerminalOutput } from '../realtime.ts';
import { createRateLimiter, hashApiKey, redactSecrets } from '../security.ts';
import { getSupabaseAdmin } from '../supabase.ts';

export const ingestionRouter = Router();

const ALLOWED_EVENT_TYPES = new Set([
  'agent_started',
  'agent_stopped',
  'heartbeat',
  'task_started',
  'task_completed',
  'file_modified',
  'terminal_output',
  'build_started',
  'build_completed',
  'test_started',
  'test_completed',
  'deployment_started',
  'deployment_completed',
  'custom_event',
]);

const ingestRateLimiter = createRateLimiter({ windowMs: 60_000, max: 180 });

ingestionRouter.post('/events', ingestRateLimiter, async (req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.status(503).json({ error: 'Supabase database is not configured.' });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Bearer project API key.' });
    return;
  }
  const rawKey = authHeader.slice(7).trim();
  const keyHash = hashApiKey(rawKey);

  const { data: apiKeyRow } = await admin
    .from('project_api_keys')
    .select('id, project_id, scopes, revoked_at')
    .eq('key_hash', keyHash)
    .is('revoked_at', null)
    .maybeSingle();

  if (!apiKeyRow) {
    res.status(401).json({ error: 'Invalid or revoked project API key.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const projectSlug = typeof body['project_slug'] === 'string' ? body['project_slug'].trim() : '';
  const source = typeof body['source'] === 'string' ? body['source'].trim().slice(0, 64) : 'coding_agent';
  const rawEventType =
    typeof body['event_type'] === 'string' ? body['event_type'].trim().toLowerCase() : '';
  const eventType = ALLOWED_EVENT_TYPES.has(rawEventType) ? rawEventType : 'custom_event';
  const rawMessage =
    typeof body['message'] === 'string' ? body['message'].trim().slice(0, 1000) : '';
  const metadata =
    body['metadata'] && typeof body['metadata'] === 'object' && !Array.isArray(body['metadata'])
      ? (body['metadata'] as Record<string, unknown>)
      : {};
  const externalDeliveryId =
    typeof body['external_delivery_id'] === 'string'
      ? body['external_delivery_id'].trim().slice(0, 128)
      : null;
  const isPublic = typeof body['is_public'] === 'boolean' ? body['is_public'] : true;
  const occurredAt =
    typeof body['timestamp'] === 'string' && !Number.isNaN(Date.parse(body['timestamp']))
      ? new Date(body['timestamp']).toISOString()
      : new Date().toISOString();

  if (!projectSlug || !rawMessage) {
    res.status(400).json({ error: 'project_slug and message are required.' });
    return;
  }

  const { data: project } = await admin
    .from('projects')
    .select('*')
    .eq('id', apiKeyRow.project_id)
    .eq('slug', projectSlug)
    .maybeSingle();

  if (!project) {
    res.status(403).json({ error: 'API key does not match project_slug.' });
    return;
  }

  try {
    await admin
      .from('project_api_keys')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', apiKeyRow.id);

    const safeMessage = redactSecrets(rawMessage);
    const branch =
      typeof metadata['branch'] === 'string'
        ? metadata['branch'].slice(0, 120)
        : project.default_branch || 'main';
    const agentName =
      typeof metadata['agent_name'] === 'string'
        ? metadata['agent_name'].slice(0, 80)
        : source;
    const cwd =
      typeof metadata['cwd'] === 'string' && metadata['cwd'].trim()
        ? metadata['cwd'].trim().slice(0, 300)
        : null;

    let activeSessionId: string | null =
      typeof metadata['session_id'] === 'string' ? metadata['session_id'].slice(0, 80) : null;

    // Normalize adapter-specific lifecycle effects
    if (eventType === 'agent_started' || eventType === 'task_started') {
      await admin
        .from('development_sessions')
        .update({ status: 'ended', ended_at: occurredAt })
        .eq('project_id', project.id)
        .eq('status', 'active');

      const baseSession = {
        project_id: project.id,
        agent_name: agentName,
        branch,
        task_description: safeMessage,
        status: 'active',
        started_at: occurredAt,
        last_heartbeat_at: occurredAt,
      };
      let newSessionRes = cwd
        ? await admin
            .from('development_sessions')
            .insert({ ...baseSession, cwd })
            .select('*')
            .single()
        : await admin
            .from('development_sessions')
            .insert(baseSession)
            .select('*')
            .single();
      if (newSessionRes.error && cwd) {
        newSessionRes = await admin
          .from('development_sessions')
          .insert(baseSession)
          .select('*')
          .single();
      }
      const newSession = newSessionRes.data;
      if (newSession?.id) {
        activeSessionId = newSession.id;
      }

      await admin
        .from('projects')
        .update({ current_agent: agentName, last_activity_at: occurredAt })
        .eq('id', project.id);

      broadcastProjectUpdate(project.slug, {
        type: 'status',
        data: { session: newSession, event_type: eventType },
      });
    } else if (eventType === 'heartbeat') {
      const { data: updatedSession } = await admin
        .from('development_sessions')
        .update({ last_heartbeat_at: occurredAt })
        .eq('project_id', project.id)
        .eq('status', 'active')
        .select('*');

      if (!updatedSession || updatedSession.length === 0) {
        const baseSession = {
          project_id: project.id,
          agent_name: agentName,
          branch,
          task_description: safeMessage,
          status: 'active',
          started_at: occurredAt,
          last_heartbeat_at: occurredAt,
        };
        const ins = cwd
          ? await admin
              .from('development_sessions')
              .insert({ ...baseSession, cwd })
          : await admin.from('development_sessions').insert(baseSession);
        if (ins.error && cwd) {
          await admin.from('development_sessions').insert(baseSession);
        }
      }
      await admin.from('projects').update({ last_activity_at: occurredAt }).eq('id', project.id);
      broadcastProjectUpdate(project.slug, { type: 'status', data: { heartbeat: occurredAt } });
      res.status(202).json({ ok: true, heartbeat: occurredAt });
      return;
    } else if (eventType === 'agent_stopped' || eventType === 'task_completed') {
      if (eventType === 'agent_stopped') {
        await admin
          .from('development_sessions')
          .update({ status: 'ended', ended_at: occurredAt })
          .eq('project_id', project.id)
          .eq('status', 'active');
      } else {
        const { data: activeRows } = await admin
          .from('development_sessions')
          .update({ last_heartbeat_at: occurredAt })
          .eq('project_id', project.id)
          .eq('status', 'active')
          .select('id')
          .limit(1);
        if (!activeSessionId && activeRows?.[0]?.id) {
          activeSessionId = activeRows[0].id;
        }
      }
    } else {
      // Refresh active session heartbeat when the same agent reports progress
      const { data: activeRows } = await admin
        .from('development_sessions')
        .update({ last_heartbeat_at: occurredAt })
        .eq('project_id', project.id)
        .eq('status', 'active')
        .select('id')
        .limit(1);
      if (!activeSessionId && activeRows?.[0]?.id) {
        activeSessionId = activeRows[0].id;
      }
    }

    // Handle terminal_output events sent over HTTP
    if (eventType === 'terminal_output') {
      const rawOut =
        typeof metadata['output'] === 'string' ? metadata['output'] : safeMessage;
      const safeOut = redactSecrets(rawOut);
      await admin.from('terminal_logs').insert({
        project_id: project.id,
        session_id: activeSessionId,
        output: safeOut,
        visibility: isPublic && project.terminal_public ? 'public' : 'private',
        occurred_at: occurredAt,
      });
      if (isPublic && project.terminal_public) {
        broadcastTerminalOutput(project.slug, safeOut, occurredAt, activeSessionId);
      }
    }

    // Handle file_modified code changes
    if (eventType === 'file_modified' && typeof metadata['file'] === 'string') {
      const rawChangeType =
        typeof metadata['change_type'] === 'string' ? metadata['change_type'].toLowerCase() : 'modified';
      const changeType = ['added', 'modified', 'deleted', 'renamed'].includes(rawChangeType)
        ? rawChangeType
        : 'modified';
      const diffText =
        typeof metadata['diff'] === 'string'
          ? redactSecrets(metadata['diff'].slice(0, 4000))
          : null;
      let additions = typeof metadata['additions'] === 'number' ? Math.max(0, Math.round(metadata['additions'])) : 0;
      let deletions = typeof metadata['deletions'] === 'number' ? Math.max(0, Math.round(metadata['deletions'])) : 0;
      if (diffText && additions === 0 && deletions === 0) {
        for (const line of diffText.split('\n')) {
          if (line.startsWith('+') && !line.startsWith('+++')) additions += 1;
          else if (line.startsWith('-') && !line.startsWith('---')) deletions += 1;
        }
      }

      const baseChange = {
        project_id: project.id,
        file_path: metadata['file'].slice(0, 300),
        change_type: changeType,
        commit_sha:
          typeof metadata['commit_sha'] === 'string'
            ? metadata['commit_sha'].slice(0, 40)
            : 'working-tree',
        commit_message: safeMessage,
        author_name: agentName,
        branch,
        diff_summary: diffText,
        is_public: isPublic,
        occurred_at: occurredAt,
      };

      let changeRes = await admin
        .from('code_changes')
        .insert({ ...baseChange, additions, deletions })
        .select('*')
        .single();
      if (changeRes.error) {
        changeRes = await admin.from('code_changes').insert(baseChange).select('*').single();
      }
      const changeRow = changeRes.data;

      if (changeRow && isPublic && project.code_diffs_public) {
        broadcastProjectUpdate(project.slug, { type: 'code_change', data: changeRow });
      }
    }

    // Handle build/deployment status records
    if (
      ['build_started', 'build_completed', 'deployment_started', 'deployment_completed'].includes(
        eventType,
      )
    ) {
      const extBuildId =
        typeof metadata['build_id'] === 'string'
          ? metadata['build_id'].slice(0, 80)
          : `agent-${Date.now()}`;
      const buildStatus =
        eventType === 'build_started' || eventType === 'deployment_started'
          ? 'running'
          : metadata['status'] === 'failed'
            ? 'failed'
            : metadata['status'] === 'cancelled'
              ? 'cancelled'
              : 'successful';

      const { data: buildRow } = await admin
        .from('builds')
        .upsert(
          {
            project_id: project.id,
            provider: source,
            external_build_id: extBuildId,
            branch,
            commit_sha:
              typeof metadata['commit_sha'] === 'string'
                ? metadata['commit_sha'].slice(0, 40)
                : 'HEAD',
            status: buildStatus,
            deployment_environment:
              typeof metadata['environment'] === 'string'
                ? metadata['environment'].slice(0, 64)
                : null,
            test_summary:
              typeof metadata['test_summary'] === 'string'
                ? metadata['test_summary'].slice(0, 200)
                : null,
            started_at: occurredAt,
            completed_at: buildStatus === 'running' ? null : occurredAt,
            metadata,
          },
          { onConflict: 'project_id,provider,external_build_id' },
        )
        .select('*')
        .single();

      if (buildRow) {
        broadcastProjectUpdate(project.slug, { type: 'build', data: buildRow });
      }
    }

    const normalizedMetadata: Record<string, unknown> = {
      ...metadata,
      branch,
      ...(typeof metadata['sha'] === 'string' ? { sha: metadata['sha'] } : {}),
      ...(typeof metadata['commit_sha'] === 'string' && !metadata['sha']
        ? { sha: metadata['commit_sha'] }
        : {}),
      ...(typeof metadata['url'] === 'string' ? { url: metadata['url'] } : {}),
    };

    // Insert development_event (with deduplication if external_delivery_id is provided)
    const { data: eventRow, error: insertErr } = await admin
      .from('development_events')
      .insert({
        project_id: project.id,
        source,
        event_type: eventType,
        message: safeMessage,
        metadata: normalizedMetadata,
        external_delivery_id: externalDeliveryId,
        is_manual: false,
        is_public: isPublic,
        occurred_at: occurredAt,
      })
      .select('*')
      .single();

    if (insertErr) {
      if (insertErr.code === '23505') {
        res.status(200).json({ ok: true, deduplicated: true });
        return;
      }
      throw insertErr;
    }

    await Promise.all([
      admin.from('projects').update({ last_activity_at: occurredAt }).eq('id', project.id),
      admin.from('integrations').upsert(
        {
          project_id: project.id,
          provider: 'coding_agent',
          connection_status: 'connected',
          last_synced_at: new Date().toISOString(),
        },
        { onConflict: 'project_id,provider' },
      ),
    ]);

    if (eventRow && isPublic) {
      broadcastProjectUpdate(project.slug, { type: 'event', data: eventRow });
    }

    res.status(201).json({ ok: true, event: eventRow });
  } catch (err) {
    console.error('POST /api/v1/events error:', err);
    res.status(500).json({ error: 'Failed to ingest development event' });
  }
});
