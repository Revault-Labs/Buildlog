import type { Server as HttpServer, IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type { Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { isAdminEmailAllowed } from './config.ts';
import { getSupabaseAdmin } from './supabase.ts';
import { hashApiKey, redactSecrets } from './security.ts';

interface StreamEventPayload {
  type: 'event' | 'status' | 'code_change' | 'build' | 'milestone' | 'log' | 'announcement' | 'terminal';
  data: unknown;
}

const sseSubscribers = new Map<string, Set<Response>>();
const terminalViewers = new Map<string, Set<WebSocket>>();
const terminalAgents = new Map<string, Set<WebSocket>>();

export function subscribeProjectStream(slug: string, res: Response): () => void {
  let set = sseSubscribers.get(slug);
  if (!set) {
    set = new Set();
    sseSubscribers.set(slug, set);
  }
  set.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(`event: ping\ndata: ${JSON.stringify({ ts: new Date().toISOString() })}\n\n`);
    } catch {
      // Ignore closed stream
    }
  }, 25000);

  return () => {
    clearInterval(heartbeat);
    const group = sseSubscribers.get(slug);
    if (group) {
      group.delete(res);
      if (group.size === 0) sseSubscribers.delete(slug);
    }
  };
}

export function broadcastProjectUpdate(slug: string, payload: StreamEventPayload): void {
  const group = sseSubscribers.get(slug);
  if (!group || group.size === 0) return;
  const serialized = `event: ${payload.type}\ndata: ${JSON.stringify(payload.data)}\n\n`;
  for (const res of group) {
    try {
      res.write(serialized);
    } catch {
      group.delete(res);
    }
  }
}

export function broadcastTerminalOutput(
  slug: string,
  output: string,
  occurredAt: string,
  sessionId?: string | null,
): void {
  const safeOutput = redactSecrets(output);
  const viewers = terminalViewers.get(slug);
  if (viewers && viewers.size > 0) {
    const packet = JSON.stringify({
      type: 'output',
      output: safeOutput,
      occurred_at: occurredAt,
      session_id: sessionId ?? null,
    });
    for (const ws of viewers) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(packet);
      }
    }
  }
}

export function getTerminalConnectionCount(slug: string): { viewers: number; agents: number } {
  return {
    viewers: terminalViewers.get(slug)?.size ?? 0,
    agents: terminalAgents.get(slug)?.size ?? 0,
  };
}

async function resolveProjectAccess(slug: string, authToken?: string | null) {
  const admin = getSupabaseAdmin();
  if (!admin) return { project: null, isOwner: false };

  const { data: project } = await admin
    .from('projects')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();

  if (!project) return { project: null, isOwner: false };

  let isOwner = false;
  if (authToken && !authToken.startsWith('bl_live_')) {
    try {
      const { data } = await admin.auth.getUser(authToken);
      if (data.user && data.user.id === project.owner_id && isAdminEmailAllowed(data.user.email)) {
        isOwner = true;
      }
    } catch {
      isOwner = false;
    }
  }

  return { project, isOwner };
}

async function verifyAgentKeyForProject(slug: string, bearerToken: string) {
  const admin = getSupabaseAdmin();
  if (!admin || !bearerToken) return null;
  const keyHash = hashApiKey(bearerToken);

  const { data: keyRow } = await admin
    .from('project_api_keys')
    .select('id, project_id, scopes, revoked_at')
    .eq('key_hash', keyHash)
    .is('revoked_at', null)
    .maybeSingle();

  if (!keyRow) return null;

  const { data: project } = await admin
    .from('projects')
    .select('*')
    .eq('id', keyRow.project_id)
    .eq('slug', slug)
    .maybeSingle();

  if (!project) return null;
  if (!Array.isArray(keyRow.scopes) || !keyRow.scopes.includes('terminal:write')) {
    return null;
  }

  await admin
    .from('project_api_keys')
    .update({ last_used_at: new Date().toISOString() })
    .eq('id', keyRow.id);

  return project;
}

export function setupTerminalWebSocketServer(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (url.pathname !== '/ws/terminal') {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', async (ws: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const slug = (url.searchParams.get('slug') || '').trim();
    const mode = url.searchParams.get('mode') || 'viewer';
    const tokenParam = url.searchParams.get('token');
    const authHeader = req.headers.authorization;
    const bearer =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : tokenParam || '';

    if (!slug) {
      ws.send(JSON.stringify({ type: 'error', error: 'Missing project slug' }));
      ws.close(1008, 'Missing project slug');
      return;
    }

    // Mode 1: Terminal Capture Agent ingestion (authenticated by project API key)
    if (mode === 'ingest') {
      const project = await verifyAgentKeyForProject(slug, bearer);
      if (!project) {
        ws.send(JSON.stringify({ type: 'error', error: 'Unauthorized terminal ingest key' }));
        ws.close(1008, 'Unauthorized');
        return;
      }

      let agentGroup = terminalAgents.get(slug);
      if (!agentGroup) {
        agentGroup = new Set();
        terminalAgents.set(slug, agentGroup);
      }
      agentGroup.add(ws);

      const admin = getSupabaseAdmin();
      const agentName = url.searchParams.get('agent') || 'Terminal Agent';
      const branch = url.searchParams.get('branch') || project.default_branch || 'main';
      const cwd = url.searchParams.get('cwd')?.trim().slice(0, 300) || null;
      let sessionId: string | null = null;
      let sessionRow: Record<string, unknown> | null = null;

      if (admin) {
        const nowIso = new Date().toISOString();
        const baseSession = {
          project_id: project.id,
          agent_name: agentName,
          branch,
          task_description: url.searchParams.get('task') || 'Live terminal stream',
          status: 'active',
          started_at: nowIso,
          last_heartbeat_at: nowIso,
        };
        let insertRes = cwd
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
        if (insertRes.error && cwd) {
          insertRes = await admin
            .from('development_sessions')
            .insert(baseSession)
            .select('*')
            .single();
        }
        sessionRow = insertRes.data ?? null;
        sessionId = (insertRes.data?.id as string | undefined) ?? null;

        await admin
          .from('projects')
          .update({ last_activity_at: nowIso, current_agent: agentName })
          .eq('id', project.id);

        await admin
          .from('integrations')
          .upsert(
            {
              project_id: project.id,
              provider: 'terminal_agent',
              connection_status: 'connected',
              last_synced_at: nowIso,
            },
            { onConflict: 'project_id,provider' },
          );
      }

      ws.send(JSON.stringify({ type: 'ready', mode: 'ingest', session_id: sessionId }));
      broadcastProjectUpdate(slug, {
        type: 'status',
        data: { agent_connected: true, agent_name: agentName, session: sessionRow },
      });

      ws.on('message', async (rawData) => {
        try {
          const text = rawData.toString();
          let output = text;
          let isHeartbeat = false;
          try {
            const parsed = JSON.parse(text) as { type?: string; data?: string; output?: string };
            if (parsed.type === 'heartbeat') {
              isHeartbeat = true;
            } else if (typeof parsed.output === 'string' || typeof parsed.data === 'string') {
              output = parsed.output ?? parsed.data ?? '';
            }
          } catch {
            // Raw ANSI chunk
          }

          const nowIso = new Date().toISOString();
          if (admin && sessionId) {
            await admin
              .from('development_sessions')
              .update({ last_heartbeat_at: nowIso })
              .eq('id', sessionId);
          }

          if (isHeartbeat || !output) return;

          const redacted = redactSecrets(output);
          if (admin) {
            await admin.from('terminal_logs').insert({
              project_id: project.id,
              session_id: sessionId,
              output: redacted,
              visibility: project.terminal_public ? 'public' : 'private',
              occurred_at: nowIso,
            });
            await admin
              .from('projects')
              .update({ last_activity_at: nowIso })
              .eq('id', project.id);
          }

          if (project.terminal_public) {
            broadcastTerminalOutput(slug, redacted, nowIso, sessionId);
          }
        } catch (err) {
          console.error('Terminal ingest frame error:', err);
        }
      });

      ws.on('close', async () => {
        const set = terminalAgents.get(slug);
        if (set) {
          set.delete(ws);
          if (set.size === 0) terminalAgents.delete(slug);
        }
        if (admin && sessionId) {
          await admin
            .from('development_sessions')
            .update({ status: 'ended', ended_at: new Date().toISOString() })
            .eq('id', sessionId);
        }
        broadcastProjectUpdate(slug, {
          type: 'status',
          data: { agent_connected: (terminalAgents.get(slug)?.size ?? 0) > 0 },
        });
      });
      return;
    }

    // Mode 2: Viewer connection (strictly read-only for all viewers, including owners)
    const { project, isOwner } = await resolveProjectAccess(slug, bearer);
    if (!project) {
      ws.send(JSON.stringify({ type: 'error', error: 'Project not found or Supabase not configured' }));
      ws.close(1008, 'Not found');
      return;
    }

    const canView =
      isOwner || (project.visibility === 'public' && project.terminal_public === true);
    if (!canView) {
      ws.send(
        JSON.stringify({
          type: 'restricted',
          error: 'Terminal stream is currently disabled or private for this project.',
        }),
      );
      ws.close(1008, 'Terminal stream private');
      return;
    }

    let viewerGroup = terminalViewers.get(slug);
    if (!viewerGroup) {
      viewerGroup = new Set();
      terminalViewers.set(slug, viewerGroup);
    }
    viewerGroup.add(ws);

    const admin = getSupabaseAdmin();
    if (admin) {
      let query = admin
        .from('terminal_logs')
        .select('output, occurred_at, session_id')
        .eq('project_id', project.id)
        .order('occurred_at', { ascending: false })
        .limit(200);
      if (!isOwner) {
        query = query.eq('visibility', 'public');
      }
      const [logsRes, sessionsRes] = await Promise.all([
        query,
        admin
          .from('development_sessions')
          .select('id, agent_name, branch, task_description, status, started_at, ended_at, last_heartbeat_at')
          .eq('project_id', project.id)
          .order('started_at', { ascending: false })
          .limit(20),
      ]);
      const history = (logsRes.data ?? []).reverse().map((row) => ({
        output: redactSecrets(row.output),
        occurred_at: row.occurred_at,
        session_id: row.session_id ?? null,
      }));
      ws.send(
        JSON.stringify({
          type: 'init',
          agent_connected: (terminalAgents.get(slug)?.size ?? 0) > 0,
          history,
          sessions: sessionsRes.data ?? [],
        }),
      );
    }

    // All viewer WebSocket connections are strictly read-only (including owners).
    ws.on('message', () => {
      ws.send(JSON.stringify({ type: 'error', error: 'Read-only terminal connection' }));
    });

    ws.on('close', () => {
      const set = terminalViewers.get(slug);
      if (set) {
        set.delete(ws);
        if (set.size === 0) terminalViewers.delete(slug);
      }
    });
  });
}
