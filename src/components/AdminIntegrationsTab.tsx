import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, GitBranch, Key, RefreshCw, Terminal, Trash2 } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../lib/api.ts';
import type { Integration, Project, ProjectApiKey } from '../types/buildlog.ts';

interface GitHubRepoOption {
  id: number;
  full_name: string;
  html_url: string;
  default_branch: string;
  private: boolean;
}

interface AdminIntegrationsTabProps {
  project: Project;
  integrations: Integration[];
  apiKeys: ProjectApiKey[];
  webhookUrl: string;
  onRefresh: () => void;
}

export function AdminIntegrationsTab({
  project,
  integrations,
  apiKeys,
  webhookUrl,
  onRefresh,
}: AdminIntegrationsTabProps) {
  const [ghConnected, setGhConnected] = useState(false);
  const [ghLogin, setGhLogin] = useState<string | null>(null);
  const [ghRepos, setGhRepos] = useState<GitHubRepoOption[]>([]);
  const [ghConnecting, setGhConnecting] = useState(false);
  const [ghError, setGhError] = useState<string | null>(null);

  const [repoFullName, setRepoFullName] = useState(project.repository_full_name || '');
  const [manualPat, setManualPat] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [connectingRepo, setConnectingRepo] = useState(false);
  const [syncingRepo, setSyncingRepo] = useState(false);
  const [ghSuccessMsg, setGhSuccessMsg] = useState<string | null>(null);

  const [newKeyName, setNewKeyName] = useState('Coding Agent & Terminal');
  const [mintedRawKey, setMintedRawKey] = useState<string | null>(null);
  const [mintingKey, setMintingKey] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const checkGitHubStatus = useCallback(async () => {
    try {
      const status = await apiFetch<{
        connected: boolean;
        login: string | null;
        repos: GitHubRepoOption[];
      }>('/api/auth/github/status');
      setGhConnected(status.connected);
      setGhLogin(status.login);
      setGhRepos(status.repos ?? []);
      if (status.repos.length > 0 && !repoFullName) {
        setRepoFullName(status.repos[0].full_name);
      }
    } catch {
      // Ignore status fetch failure
    }
  }, [repoFullName]);

  useEffect(() => {
    checkGitHubStatus();
  }, [checkGitHubStatus]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setGhConnecting(false);
        setGhError(null);
        checkGitHubStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setGhConnecting(false);
        setGhError(event.data.error || 'GitHub authentication failed');
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopPolling();
    };
  }, [checkGitHubStatus]);

  const handleGitHubOAuth = async () => {
    setGhError(null);
    setGhConnecting(true);
    try {
      const { url } = await apiFetch<{ url: string }>(
        `/api/auth/github/url?project_id=${encodeURIComponent(project.id)}`,
      );
      const popup = window.open(url, 'github_oauth_popup', 'width=640,height=740');
      if (!popup) {
        setGhConnecting(false);
        setGhError('Popup blocked. Please allow popups for this site to connect GitHub.');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setGhConnecting(false);
        await checkGitHubStatus();
      }, 500);
    } catch (err) {
      setGhConnecting(false);
      setGhError(err instanceof Error ? err.message : 'GitHub OAuth error');
    }
  };

  const handleConnectRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    setGhError(null);
    setGhSuccessMsg(null);
    setConnectingRepo(true);
    try {
      const res = await apiFetch<{
        commitsSynced: number;
        buildsSynced: number;
        webhook_secret: string;
        webhook_url: string;
      }>(`/api/admin/projects/${project.id}/integrations/github`, {
        method: 'POST',
        auth: true,
        body: JSON.stringify({
          repo_full_name: repoFullName.trim(),
          personal_access_token: manualPat.trim() || undefined,
          webhook_secret: webhookSecret.trim() || undefined,
        }),
      });
      setWebhookSecret(res.webhook_secret);
      setManualPat('');
      setGhSuccessMsg(
        `Connected ${repoFullName.trim()} — synced ${res.commitsSynced} commits and ${res.buildsSynced} Actions runs.`,
      );
      onRefresh();
    } catch (err) {
      setGhError(err instanceof Error ? err.message : 'Failed to connect repository');
    } finally {
      setConnectingRepo(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncingRepo(true);
    setGhError(null);
    setGhSuccessMsg(null);
    try {
      const res = await apiFetch<{ commitsSynced: number; buildsSynced: number }>(
        `/api/admin/projects/${project.id}/integrations/github/sync`,
        { method: 'POST', auth: true },
      );
      setGhSuccessMsg(
        `Synced ${res.commitsSynced} new commits and ${res.buildsSynced} workflow runs.`,
      );
      onRefresh();
    } catch (err) {
      setGhError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncingRepo(false);
    }
  };

  const handleMintKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setMintingKey(true);
    try {
      const res = await apiFetch<{ raw_key: string }>(
        `/api/admin/projects/${project.id}/api-keys`,
        {
          method: 'POST',
          auth: true,
          body: JSON.stringify({ name: newKeyName.trim() || 'Agent Key' }),
        },
      );
      setMintedRawKey(res.raw_key);
      onRefresh();
    } finally {
      setMintingKey(false);
    }
  };

  const handleRevokeKey = async (keyId: string) => {
    await apiFetch(`/api/admin/api-keys/${keyId}`, { method: 'DELETE', auth: true });
    onRefresh();
  };

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const ghIntegration = integrations.find((i) => i.provider === 'github');
  const actionsIntegration = integrations.find((i) => i.provider === 'github_actions');
  const agentIntegration = integrations.find((i) => i.provider === 'coding_agent');
  const termIntegration = integrations.find((i) => i.provider === 'terminal_agent');

  const appOrigin = window.location.origin;

  return (
    <div className="space-y-8">
      <div className="rounded-none border border-line bg-bg-sunken px-4 py-3 text-xs text-muted leading-relaxed">
        <strong className="font-medium text-ink-strong">Server-side configuration:</strong>{' '}
        Primary secrets (<code className="font-mono text-ink">SUPABASE_SERVICE_ROLE_KEY</code>,{' '}
        <code className="font-mono text-ink">GITHUB_CLIENT_SECRET</code>,{' '}
        <code className="font-mono text-ink">GITHUB_WEBHOOK_SECRET</code>,{' '}
        <code className="font-mono text-ink">ENCRYPTION_SECRET</code>, and{' '}
        <code className="font-mono text-ink">ADMIN_EMAILS</code>) are managed in the server{' '}
        <code className="font-mono text-ink">.env</code>. Use this panel to check webhook status,
        sync repositories, and rotate or revoke scoped <code className="font-mono text-ink">bl_live_...</code>{' '}
        ingestion keys.
      </div>

      {/* Integration Connection Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'GitHub Repository', row: ghIntegration },
          { label: 'GitHub Actions', row: actionsIntegration },
          { label: 'AI Coding Agent API', row: agentIntegration },
          { label: 'Terminal Streaming', row: termIntegration },
        ].map((item) => {
          const connected = item.row?.connection_status === 'connected';
          return (
            <div
              key={item.label}
              className="rounded-none border border-line bg-bg-sunken p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-strong">{item.label}</span>
                <span
                  className={`font-mono text-[11px] uppercase ${
                    connected ? 'text-success' : 'text-muted'
                  }`}
                >
                  {connected ? 'Connected' : 'Disconnected'}
                </span>
              </div>
              <p className="mt-2 font-mono text-[11px] text-muted">
                Last sync: {formatRelativeTime(item.row?.last_synced_at)}
              </p>
            </div>
          );
        })}
      </div>

      {/* 1. GitHub OAuth & Repository Sync */}
      <section className="rounded-none border border-line bg-bg-raised p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-line">
          <div className="flex items-center gap-2.5">
            <GitBranch className="h-4 w-4 text-accent-ink" />
            <div>
              <h3 className="text-base font-semibold text-ink-strong">
                GitHub Repository & Webhooks
              </h3>
              <p className="text-xs text-muted">
                Connect via GitHub OAuth popup or Personal Access Token to sync commits, file diffs, and Actions builds.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {ghConnected ? (
              <span className="font-mono text-xs text-success">
                OAuth: @{ghLogin || 'connected'}
              </span>
            ) : (
              <button
                type="button"
                onClick={handleGitHubOAuth}
                disabled={ghConnecting}
                className="rounded-none border border-accent/50 bg-accent-bg px-3.5 py-2 text-xs font-medium text-accent-ink hover:bg-accent-bg transition-colors cursor-pointer"
              >
                {ghConnecting ? 'Connecting GitHub...' : 'Connect GitHub OAuth'}
              </button>
            )}

            {project.repository_full_name && (
              <button
                type="button"
                onClick={handleSyncNow}
                disabled={syncingRepo}
                className="inline-flex items-center gap-1.5 rounded-none border border-line-strong bg-bg-sunken px-3 py-2 text-xs text-ink-strong hover:border-accent/50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingRepo ? 'animate-spin' : ''}`} />
                <span>{syncingRepo ? 'Syncing...' : 'Sync Now'}</span>
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleConnectRepo} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-mono text-muted mb-1.5">
              Repository (owner/repo)
            </label>
            {ghRepos.length > 0 ? (
              <select
                value={repoFullName}
                onChange={(e) => setRepoFullName(e.target.value)}
                className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm font-mono text-ink-strong focus:outline-none focus:border-accent"
              >
                {ghRepos.map((r) => (
                  <option key={r.id} value={r.full_name}>
                    {r.full_name} {r.private ? '(private)' : '(public)'}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                required
                value={repoFullName}
                onChange={(e) => setRepoFullName(e.target.value)}
                placeholder="acme/protocol-core"
                className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm font-mono text-ink-strong placeholder:text-faint focus:outline-none focus:border-accent"
              />
            )}
          </div>

          <div>
            <label className="block text-xs font-mono text-muted mb-1.5">
              Personal Access Token (optional if OAuth connected)
            </label>
            <input
              type="password"
              value={manualPat}
              onChange={(e) => setManualPat(e.target.value)}
              placeholder="ghp_..."
              className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm font-mono text-ink-strong placeholder:text-faint focus:outline-none focus:border-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-mono text-muted mb-1.5">
              Webhook Secret (auto-generated if blank)
            </label>
            <input
              type="text"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              placeholder="Leave blank to generate secure secret"
              className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm font-mono text-ink-strong placeholder:text-faint focus:outline-none focus:border-accent"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={connectingRepo}
              className="w-full rounded-none bg-invert-bg py-2.5 text-sm font-semibold text-invert-fg hover:bg-accent hover:text-white transition-colors cursor-pointer"
            >
              {connectingRepo ? 'Connecting & Syncing...' : 'Save & Sync Repository'}
            </button>
          </div>
        </form>

        {ghError && (
          <div className="rounded-none border border-danger/40 bg-danger-bg p-3 text-xs text-danger">
            {ghError}
          </div>
        )}
        {ghSuccessMsg && (
          <div className="rounded-none border border-success/40 bg-success-bg p-3 text-xs text-success">
            {ghSuccessMsg}
          </div>
        )}

        <div className="rounded-none border border-line bg-bg-sunken p-4 space-y-2 font-mono text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted">GitHub Webhook Payload URL:</span>
            <button
              type="button"
              onClick={() => copyText('wh-url', webhookUrl)}
              className="inline-flex items-center gap-1 text-accent-ink cursor-pointer"
            >
              {copiedId === 'wh-url' ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
              <span>{copiedId === 'wh-url' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <p className="text-ink break-all">{webhookUrl}</p>
          <p className="text-[11px] text-muted">
            Content type: application/json · Events: Push, Pull requests, Workflow runs · OAuth
            Callback: {appOrigin}/auth/callback
          </p>
        </div>
      </section>

      {/* 2. Coding Agent & Terminal API Keys */}
      <section className="rounded-none border border-line bg-bg-raised p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2.5 pb-4 border-b border-line">
          <Key className="h-4 w-4 text-accent-ink" />
          <div>
            <h3 className="text-base font-semibold text-ink-strong">
              Coding Agent & Terminal Streaming Keys
            </h3>
            <p className="text-xs text-muted">
              Scoped Bearer keys for Hermes, Claude Code, Codex, and the terminal capture agent.
            </p>
          </div>
        </div>

        <form onSubmit={handleMintKey} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            placeholder="Key label (e.g. Hermes CI Runner)"
            className="flex-1 rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong placeholder:text-faint focus:outline-none focus:border-accent"
          />
          <button
            type="submit"
            disabled={mintingKey}
            className="rounded-none bg-invert-bg px-5 py-2.5 text-sm font-semibold text-invert-fg hover:bg-accent hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {mintingKey ? 'Minting...' : 'Generate API Key'}
          </button>
        </form>

        {mintedRawKey && (
          <div className="rounded-none border border-accent/50 bg-accent-bg p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-accent-ink">
                Copy your new API key now — it will not be shown again:
              </span>
              <button
                type="button"
                onClick={() => copyText('raw-key', mintedRawKey)}
                className="inline-flex items-center gap-1 rounded-none bg-bg-sunken border border-line-strong px-2.5 py-1 font-mono text-xs text-ink-strong cursor-pointer"
              >
                {copiedId === 'raw-key' ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
                <span>{copiedId === 'raw-key' ? 'Copied' : 'Copy key'}</span>
              </button>
            </div>
            <p className="font-mono text-xs text-ink break-all">{mintedRawKey}</p>
          </div>
        )}

        {apiKeys.length === 0 ? (
          <p className="text-sm text-muted">No project API keys generated yet.</p>
        ) : (
          <div className="divide-y divide-line rounded-none border border-line bg-bg-sunken">
            {apiKeys.map((k) => (
              <div key={k.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-ink-strong">{k.name}</p>
                  <p className="font-mono text-muted mt-0.5">
                    {k.key_prefix}•••••••• · {k.scopes.join(', ')} · Last used:{' '}
                    {formatRelativeTime(k.last_used_at)}
                  </p>
                </div>
                {k.revoked_at ? (
                  <span className="font-mono text-[11px] text-danger">Revoked</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleRevokeKey(k.id)}
                    className="inline-flex items-center gap-1 rounded-none border border-danger/40 px-2.5 py-1 text-danger hover:bg-danger-bg cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Revoke</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="rounded-none border border-line bg-bg-sunken p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono text-accent-ink">
            <Terminal className="h-3.5 w-3.5" />
            <span>Quick-start command for {project.slug}</span>
          </div>
          <pre className="overflow-x-auto font-mono text-[11px] text-ink leading-relaxed">
{`BUILDLOG_URL="${appOrigin}" \\
BUILDLOG_SLUG="${project.slug}" \\
BUILDLOG_API_KEY="${mintedRawKey || 'bl_live_YOUR_API_KEY'}" \\
npx tsx scripts/terminal-agent.ts -- npm run build`}
          </pre>
        </div>
      </section>
    </div>
  );
}
