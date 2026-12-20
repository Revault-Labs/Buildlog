import crypto from 'node:crypto';
import type { Request } from 'express';
import { Router } from 'express';
import { getAppUrl, getGitHubConfig } from '../config.ts';
import {
  GITHUB_SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteGitHubSession,
  getGitHubRedirectUri,
  getGitHubSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveGitHubSession,
} from '../oauthHelpers.ts';
import { broadcastProjectUpdate } from '../realtime.ts';
import { decryptSecret, redactSecrets, verifyGitHubSignature } from '../security.ts';
import { getSupabaseAdmin } from '../supabase.ts';

export const githubAuthRouter = Router();
export const githubWebhookRouter = Router();

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

githubAuthRouter.get('/api/auth/github/url', (req, res) => {
  const gh = getGitHubConfig();
  if (!gh.clientId) {
    res.status(500).json({
      error: 'GITHUB_CLIENT_ID is not configured in Settings > Secrets.',
    });
    return;
  }

  const projectId =
    typeof req.query['project_id'] === 'string' ? req.query['project_id'] : undefined;
  const { state, nonce } = createOAuthState({ projectId });

  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: gh.clientId,
    redirect_uri: getGitHubRedirectUri(),
    scope: 'repo read:user',
    state,
  });

  res.json({ url: `https://github.com/login/oauth/authorize?${params.toString()}` });
});

githubAuthRouter.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const stateResult = consumeOAuthState(state, stateNonce);
  if (error || !code || !stateResult.valid) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, error || 'Invalid or expired OAuth state'));
    return;
  }

  const gh = getGitHubConfig();
  try {
    const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: gh.clientId,
        client_secret: gh.clientSecret,
        code,
        redirect_uri: getGitHubRedirectUri(),
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    let githubLogin: string | undefined;
    try {
      const userResp = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'BUILDLOG-Platform',
        },
      });
      if (userResp.ok) {
        const userJson = (await userResp.json()) as { login?: string };
        githubLogin = userJson.login;
      }
    } catch {
      // Optional login fetch
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveGitHubSession(sessionId, tokenData.access_token, githubLogin);
    res.cookie(GITHUB_SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('GitHub OAuth callback error:', err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'GitHub token exchange failed'));
  }
});

githubAuthRouter.get('/api/auth/github/status', async (req, res) => {
  const sid = req.cookies?.[GITHUB_SESSION_COOKIE_NAME] as string | undefined;
  const session = getGitHubSession(sid);
  if (!session) {
    res.json({ connected: false, login: null, repos: [] });
    return;
  }

  try {
    const reposResp = await fetch(
      'https://api.github.com/user/repos?sort=updated&per_page=40&affiliation=owner,collaborator,organization_member',
      {
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'BUILDLOG-Platform',
        },
      },
    );

    if (!reposResp.ok) {
      res.json({ connected: true, login: session.githubLogin ?? null, repos: [] });
      return;
    }

    const reposData = (await reposResp.json()) as Array<{
      id: number;
      full_name: string;
      html_url: string;
      default_branch: string;
      private: boolean;
      description: string | null;
    }>;

    res.json({
      connected: true,
      login: session.githubLogin ?? null,
      repos: reposData.map((r) => ({
        id: r.id,
        full_name: r.full_name,
        html_url: r.html_url,
        default_branch: r.default_branch,
        private: r.private,
        description: r.description,
      })),
    });
  } catch {
    res.json({ connected: true, login: session.githubLogin ?? null, repos: [] });
  }
});

githubAuthRouter.post('/api/auth/github/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[GITHUB_SESSION_COOKIE_NAME] as string | undefined;
  deleteGitHubSession(sid);
  res.clearCookie(GITHUB_SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

export async function syncGitHubRepository(params: {
  projectId: string;
  projectSlug: string;
  repoFullName: string;
  token: string;
}): Promise<{ commitsSynced: number; buildsSynced: number }> {
  const admin = getSupabaseAdmin();
  if (!admin) return { commitsSynced: 0, buildsSynced: 0 };

  const headers = {
    Authorization: `Bearer ${params.token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'BUILDLOG-Platform',
  };

  let commitsSynced = 0;
  let buildsSynced = 0;

  // 1. Fetch repo metadata
  const repoResp = await fetch(`https://api.github.com/repos/${params.repoFullName}`, { headers });
  if (!repoResp.ok) {
    throw new Error(`GitHub repository lookup failed (${repoResp.status})`);
  }
  const repoJson = (await repoResp.json()) as {
    html_url: string;
    default_branch: string;
    full_name: string;
  };

  await admin
    .from('projects')
    .update({
      repository_url: repoJson.html_url,
      repository_full_name: repoJson.full_name,
      default_branch: repoJson.default_branch || 'main',
    })
    .eq('id', params.projectId);

  // 2. Fetch recent commits
  const commitsResp = await fetch(
    `https://api.github.com/repos/${params.repoFullName}/commits?per_page=10`,
    { headers },
  );

  if (commitsResp.ok) {
    const commitsList = (await commitsResp.json()) as Array<{
      sha: string;
      commit: { message: string; author: { name: string; date: string } };
      html_url: string;
    }>;

    for (const c of commitsList) {
      const deliveryId = `gh-sync-commit-${c.sha}`;
      const occurredAt = c.commit.author?.date || new Date().toISOString();
      const shortMsg = c.commit.message.split('\n')[0].slice(0, 240);

      const { error: evErr } = await admin.from('development_events').insert({
        project_id: params.projectId,
        source: 'github',
        event_type: 'commit_pushed',
        message: `${shortMsg} (${c.sha.slice(0, 7)})`,
        metadata: {
          sha: c.sha,
          author: c.commit.author?.name || 'GitHub',
          branch: repoJson.default_branch || 'main',
          url: c.html_url,
        },
        external_delivery_id: deliveryId,
        is_manual: false,
        is_public: true,
        occurred_at: occurredAt,
      });

      if (!evErr) {
        commitsSynced += 1;
        // Fetch commit file changes
        try {
          const detailResp = await fetch(
            `https://api.github.com/repos/${params.repoFullName}/commits/${c.sha}`,
            { headers },
          );
          if (detailResp.ok) {
            const detail = (await detailResp.json()) as {
              files?: Array<{
                filename: string;
                status: string;
                additions?: number;
                deletions?: number;
                patch?: string;
              }>;
            };
            for (const f of (detail.files ?? []).slice(0, 25)) {
              const mappedStatus =
                f.status === 'added'
                  ? 'added'
                  : f.status === 'removed'
                    ? 'deleted'
                    : f.status === 'renamed'
                      ? 'renamed'
                      : 'modified';
              const baseChange = {
                project_id: params.projectId,
                file_path: f.filename,
                change_type: mappedStatus,
                commit_sha: c.sha,
                commit_message: shortMsg,
                author_name: c.commit.author?.name || 'GitHub',
                branch: repoJson.default_branch || 'main',
                diff_summary: f.patch ? redactSecrets(f.patch.slice(0, 3000)) : null,
                is_public: true,
                occurred_at: occurredAt,
              };
              const ins = await admin.from('code_changes').insert({
                ...baseChange,
                additions: typeof f.additions === 'number' ? f.additions : 0,
                deletions: typeof f.deletions === 'number' ? f.deletions : 0,
              });
              if (ins.error) {
                await admin.from('code_changes').insert(baseChange);
              }
            }
          }
        } catch {
          // Continue if individual commit details fail
        }
      }
    }
  }

  // 3. Fetch recent GitHub Actions runs
  const runsResp = await fetch(
    `https://api.github.com/repos/${params.repoFullName}/actions/runs?per_page=10`,
    { headers },
  );
  if (runsResp.ok) {
    const runsJson = (await runsResp.json()) as {
      workflow_runs?: Array<{
        id: number;
        run_number?: number;
        name: string;
        head_branch: string;
        head_sha: string;
        status: string;
        conclusion: string | null;
        created_at: string;
        updated_at: string;
        html_url: string;
      }>;
    };

    for (const run of runsJson.workflow_runs ?? []) {
      const mappedStatus =
        run.status === 'queued'
          ? 'queued'
          : run.status === 'in_progress'
            ? 'running'
            : run.conclusion === 'success'
              ? 'successful'
              : run.conclusion === 'cancelled'
                ? 'cancelled'
                : 'failed';

      await admin.from('builds').upsert(
        {
          project_id: params.projectId,
          provider: 'github_actions',
          external_build_id: String(run.id),
          branch: run.head_branch || repoJson.default_branch || 'main',
          commit_sha: run.head_sha,
          status: mappedStatus,
          started_at: run.created_at,
          completed_at:
            mappedStatus === 'queued' || mappedStatus === 'running' ? null : run.updated_at,
          metadata: {
            workflow_name: run.name,
            run_number: run.run_number ?? null,
            html_url: run.html_url,
          },
        },
        { onConflict: 'project_id,provider,external_build_id' },
      );
      buildsSynced += 1;
    }
  }

  const nowIso = new Date().toISOString();
  await admin
    .from('integrations')
    .update({ connection_status: 'connected', last_synced_at: nowIso })
    .eq('project_id', params.projectId)
    .in('provider', ['github', 'github_actions']);

  await admin
    .from('projects')
    .update({ last_activity_at: nowIso })
    .eq('id', params.projectId);

  if (commitsSynced > 0 || buildsSynced > 0) {
    const { data: syncEvent } = await admin
      .from('development_events')
      .insert({
        project_id: params.projectId,
        source: 'github',
        event_type: 'repo_synced',
        message: `Synchronized ${params.repoFullName}: ${commitsSynced} new commits, ${buildsSynced} workflow runs`,
        metadata: {
          repo: params.repoFullName,
          commits_synced: commitsSynced,
          builds_synced: buildsSynced,
          url: repoJson.html_url,
        },
        is_manual: false,
        is_public: true,
        occurred_at: nowIso,
      })
      .select('*')
      .single();
    if (syncEvent) {
      broadcastProjectUpdate(params.projectSlug, { type: 'event', data: syncEvent });
    }
  }

  broadcastProjectUpdate(params.projectSlug, {
    type: 'status',
    data: { synced_at: nowIso },
  });

  return { commitsSynced, buildsSynced };
}

export function getWebhookEndpointUrl(): string {
  return `${getAppUrl()}/api/webhooks/github`;
}

// Signed GitHub webhook receiver
githubWebhookRouter.post('/github', async (req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.status(503).json({ error: 'Supabase not configured' });
    return;
  }

  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  if (!rawBody) {
    res.status(400).json({ error: 'Missing raw request body for signature check' });
    return;
  }

  const signature = req.headers['x-hub-signature-256'] as string | undefined;
  const eventName = (req.headers['x-github-event'] as string | undefined) || '';
  const deliveryId = (req.headers['x-github-delivery'] as string | undefined) || '';

  const payload = (req.body ?? {}) as Record<string, unknown>;
  const repoObj = payload['repository'] as { full_name?: string; html_url?: string } | undefined;
  const repoFullName = repoObj?.full_name;

  if (!repoFullName) {
    res.status(400).json({ error: 'Missing repository full_name in webhook payload' });
    return;
  }

  const { data: project } = await admin
    .from('projects')
    .select('*')
    .eq('repository_full_name', repoFullName)
    .maybeSingle();

  if (!project) {
    res.status(404).json({ error: 'No BUILDLOG project connected to this repository' });
    return;
  }

  const { data: integration } = await admin
    .from('integrations')
    .select('*')
    .eq('project_id', project.id)
    .eq('provider', 'github')
    .maybeSingle();

  let secretToUse = getGitHubConfig().webhookSecret;
  if (integration?.encrypted_credentials) {
    try {
      const decrypted = decryptSecret(integration.encrypted_credentials);
      if (decrypted) {
        const parsed = JSON.parse(decrypted) as { webhook_secret?: string };
        if (parsed.webhook_secret) secretToUse = parsed.webhook_secret;
      }
    } catch {
      // Ignore parse errors
    }
  }

  if (!secretToUse || !verifyGitHubSignature(rawBody, signature, secretToUse)) {
    res.status(401).json({ error: 'Invalid GitHub webhook signature' });
    return;
  }

  const nowIso = new Date().toISOString();

  try {
    if (eventName === 'ping') {
      await admin
        .from('integrations')
        .upsert(
          {
            project_id: project.id,
            provider: 'github',
            connection_status: 'connected',
            last_synced_at: nowIso,
          },
          { onConflict: 'project_id,provider' },
        );
      res.json({ ok: true, ping: true });
      return;
    }

    if (eventName === 'push') {
      const ref = typeof payload['ref'] === 'string' ? payload['ref'] : 'refs/heads/main';
      const branch = ref.replace('refs/heads/', '');
      const commits = (payload['commits'] as Array<{
        id: string;
        message: string;
        timestamp: string;
        url?: string;
        author?: { name?: string };
        added?: string[];
        modified?: string[];
        removed?: string[];
      }>) ?? [];

      for (const commit of commits) {
        const dedupId = deliveryId ? `${deliveryId}:${commit.id}` : `push:${commit.id}`;
        const occurredAt = commit.timestamp || nowIso;
        const shortMsg = commit.message.split('\n')[0].slice(0, 240);
        const commitUrl =
          commit.url ||
          (repoObj?.html_url ? `${repoObj.html_url}/commit/${commit.id}` : undefined);

        const { data: evRow, error: evErr } = await admin
          .from('development_events')
          .insert({
            project_id: project.id,
            source: 'github',
            event_type: 'commit_pushed',
            message: `${shortMsg} (${commit.id.slice(0, 7)})`,
            metadata: {
              sha: commit.id,
              branch,
              author: commit.author?.name || 'GitHub',
              ...(commitUrl ? { url: commitUrl } : {}),
            },
            external_delivery_id: dedupId,
            is_manual: false,
            is_public: true,
            occurred_at: occurredAt,
          })
          .select('*')
          .single();

        if (!evErr && evRow) {
          broadcastProjectUpdate(project.slug, { type: 'event', data: evRow });

          const fileOps: Array<{ path: string; type: 'added' | 'modified' | 'deleted' }> = [
            ...(commit.added ?? []).map((p) => ({ path: p, type: 'added' as const })),
            ...(commit.modified ?? []).map((p) => ({ path: p, type: 'modified' as const })),
            ...(commit.removed ?? []).map((p) => ({ path: p, type: 'deleted' as const })),
          ];

          for (const f of fileOps.slice(0, 40)) {
            const baseChange = {
              project_id: project.id,
              file_path: f.path,
              change_type: f.type,
              commit_sha: commit.id,
              commit_message: shortMsg,
              author_name: commit.author?.name || 'GitHub',
              branch,
              is_public: true,
              occurred_at: occurredAt,
            };
            let ccRes = await admin
              .from('code_changes')
              .insert({ ...baseChange, additions: 0, deletions: 0 })
              .select('*')
              .single();
            if (ccRes.error) {
              ccRes = await admin
                .from('code_changes')
                .insert(baseChange)
                .select('*')
                .single();
            }
            const ccRow = ccRes.data;

            if (ccRow && project.code_diffs_public) {
              broadcastProjectUpdate(project.slug, { type: 'code_change', data: ccRow });
            }
          }
        }
      }
    } else if (eventName === 'create') {
      const refType = typeof payload['ref_type'] === 'string' ? payload['ref_type'] : 'branch';
      const refName = typeof payload['ref'] === 'string' ? payload['ref'] : '';
      const sender = (payload['sender'] as { login?: string } | undefined)?.login;
      if (refName) {
        const eventType = refType === 'tag' ? 'tag_created' : 'branch_created';
        const { data: evRow } = await admin
          .from('development_events')
          .insert({
            project_id: project.id,
            source: 'github',
            event_type: eventType,
            message: `Created ${refType} ${refName}`,
            metadata: {
              ref_type: refType,
              branch: refName,
              author: sender || 'GitHub',
              ...(repoObj?.html_url ? { url: `${repoObj.html_url}/tree/${refName}` } : {}),
            },
            external_delivery_id: deliveryId || null,
            is_manual: false,
            is_public: true,
            occurred_at: nowIso,
          })
          .select('*')
          .single();
        if (evRow) {
          broadcastProjectUpdate(project.slug, { type: 'event', data: evRow });
        }
      }
    } else if (eventName === 'workflow_run') {
      const run = payload['workflow_run'] as
        | {
            id: number;
            run_number?: number;
            name: string;
            head_branch: string;
            head_sha: string;
            status: string;
            conclusion: string | null;
            created_at: string;
            updated_at: string;
            html_url: string;
          }
        | undefined;

      if (run) {
        const mappedStatus =
          run.status === 'queued'
            ? 'queued'
            : run.status === 'in_progress'
              ? 'running'
              : run.conclusion === 'success'
                ? 'successful'
                : run.conclusion === 'cancelled'
                  ? 'cancelled'
                  : 'failed';

        const { data: buildRow } = await admin
          .from('builds')
          .upsert(
            {
              project_id: project.id,
              provider: 'github_actions',
              external_build_id: String(run.id),
              branch: run.head_branch || 'main',
              commit_sha: run.head_sha,
              status: mappedStatus,
              started_at: run.created_at || nowIso,
              completed_at:
                mappedStatus === 'queued' || mappedStatus === 'running' ? null : run.updated_at || nowIso,
              metadata: {
                workflow_name: run.name,
                run_number: run.run_number ?? null,
                html_url: run.html_url,
              },
            },
            { onConflict: 'project_id,provider,external_build_id' },
          )
          .select('*')
          .single();

        if (buildRow) {
          broadcastProjectUpdate(project.slug, { type: 'build', data: buildRow });
        }

        const evType = mappedStatus === 'running' || mappedStatus === 'queued' ? 'build_started' : 'build_completed';
        const { data: evRow } = await admin
          .from('development_events')
          .insert({
            project_id: project.id,
            source: 'github_actions',
            event_type: evType,
            message: `${run.name}${run.run_number ? ` #${run.run_number}` : ''} (${run.head_branch}) — ${mappedStatus}`,
            metadata: {
              build_id: run.id,
              run_number: run.run_number ?? null,
              workflow_name: run.name,
              branch: run.head_branch,
              sha: run.head_sha,
              status: mappedStatus,
              url: run.html_url,
            },
            external_delivery_id: deliveryId ? `${deliveryId}:${mappedStatus}` : null,
            is_manual: false,
            is_public: true,
            occurred_at: nowIso,
          })
          .select('*')
          .single();

        if (evRow) {
          broadcastProjectUpdate(project.slug, { type: 'event', data: evRow });
        }
      }
    } else if (eventName === 'pull_request') {
      const pr = payload['pull_request'] as
        | {
            number: number;
            title: string;
            merged?: boolean;
            head?: { ref?: string; sha?: string };
            user?: { login?: string };
            html_url?: string;
          }
        | undefined;
      const action = typeof payload['action'] === 'string' ? payload['action'] : 'updated';
      if (pr) {
        const isMerged = action === 'closed' && pr.merged === true;
        const eventType = isMerged
          ? 'pull_request_merged'
          : action === 'opened' || action === 'reopened'
            ? 'pull_request_opened'
            : action === 'synchronize'
              ? 'pull_request_updated'
              : action === 'closed'
                ? 'pull_request_closed'
                : 'custom_event';
        const verb = isMerged ? 'merged' : action;
        const { data: evRow } = await admin
          .from('development_events')
          .insert({
            project_id: project.id,
            source: 'github',
            event_type: eventType,
            message: `PR #${pr.number} ${verb}: ${pr.title}`,
            metadata: {
              pr_number: pr.number,
              branch: pr.head?.ref,
              sha: pr.head?.sha,
              author: pr.user?.login || 'GitHub',
              url: pr.html_url,
              status: isMerged ? 'merged' : action,
            },
            external_delivery_id: deliveryId || null,
            is_manual: false,
            is_public: true,
            occurred_at: nowIso,
          })
          .select('*')
          .single();
        if (evRow) {
          broadcastProjectUpdate(project.slug, { type: 'event', data: evRow });
        }
      }
    } else if (eventName === 'deployment_status') {
      const deployment = payload['deployment'] as
        | { id?: number; ref?: string; sha?: string; environment?: string }
        | undefined;
      const depStatus = payload['deployment_status'] as
        | {
            id?: number;
            state?: string;
            description?: string;
            environment?: string;
            target_url?: string;
          }
        | undefined;
      if (deployment && depStatus) {
        const rawState = (depStatus.state || '').toLowerCase();
        const environment = depStatus.environment || deployment.environment || 'production';
        const isRunning = rawState === 'pending' || rawState === 'in_progress' || rawState === 'queued';
        const buildStatus = isRunning
          ? 'running'
          : rawState === 'success'
            ? 'successful'
            : 'failed';

        const { data: buildRow } = await admin
          .from('builds')
          .upsert(
            {
              project_id: project.id,
              provider: 'github_deployment',
              external_build_id: String(deployment.id ?? depStatus.id ?? Date.now()),
              branch: deployment.ref || project.default_branch || 'main',
              commit_sha: deployment.sha || 'HEAD',
              status: buildStatus,
              deployment_environment: environment,
              started_at: nowIso,
              completed_at: isRunning ? null : nowIso,
              metadata: {
                workflow_name: `Deploy (${environment})`,
                html_url: depStatus.target_url || repoObj?.html_url,
                state: rawState,
              },
            },
            { onConflict: 'project_id,provider,external_build_id' },
          )
          .select('*')
          .single();

        if (buildRow) {
          broadcastProjectUpdate(project.slug, { type: 'build', data: buildRow });
        }

        const evType = isRunning ? 'deployment_started' : 'deployment_completed';
        const { data: evRow } = await admin
          .from('development_events')
          .insert({
            project_id: project.id,
            source: 'github',
            event_type: evType,
            message: depStatus.description
              ? `${environment}: ${depStatus.description}`
              : `Deployment to ${environment} — ${rawState || buildStatus}`,
            metadata: {
              environment,
              branch: deployment.ref || project.default_branch || 'main',
              sha: deployment.sha,
              status: buildStatus,
              url: depStatus.target_url || repoObj?.html_url,
            },
            external_delivery_id: deliveryId || null,
            is_manual: false,
            is_public: true,
            occurred_at: nowIso,
          })
          .select('*')
          .single();
        if (evRow) {
          broadcastProjectUpdate(project.slug, { type: 'event', data: evRow });
        }
      }
    }

    await admin
      .from('projects')
      .update({ last_activity_at: nowIso })
      .eq('id', project.id);

    await admin
      .from('integrations')
      .update({ connection_status: 'connected', last_synced_at: nowIso })
      .eq('project_id', project.id)
      .eq('provider', 'github');

    res.json({ ok: true });
  } catch (err) {
    console.error('GitHub webhook processing error:', err);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});
