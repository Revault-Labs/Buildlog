function getDeploymentUrl(): string | undefined {
  const productionUrl = process.env['VERCEL_PROJECT_PRODUCTION_URL'];
  const deploymentUrl = process.env['VERCEL_URL'];
  return process.env['VERCEL_ENV'] === 'production'
    ? productionUrl || deploymentUrl
    : deploymentUrl || productionUrl;
}

export function getAppUrl(): string {
  const deploymentUrl = getDeploymentUrl();
  const fallbackUrl = deploymentUrl ? `https://${deploymentUrl}` : 'http://localhost:3000';
  const raw = process.env['APP_URL'] || fallbackUrl;
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    const deploymentUrl = getDeploymentUrl();
    return deploymentUrl ? `https://${deploymentUrl}` : 'http://localhost:3000';
  }
}

export function getSupabaseServerConfig() {
  const url = (process.env['SUPABASE_URL'] || process.env['VITE_SUPABASE_URL'] || '').trim();
  const anonKey = (process.env['SUPABASE_ANON_KEY'] || process.env['VITE_SUPABASE_ANON_KEY'] || '').trim();
  const serviceRoleKey = (process.env['SUPABASE_SERVICE_ROLE_KEY'] || '').trim();
  return {
    url,
    anonKey,
    serviceRoleKey,
    isConfigured: Boolean(url && serviceRoleKey),
    isClientConfigured: Boolean(
      (process.env['VITE_SUPABASE_URL'] || process.env['SUPABASE_URL']) &&
        (process.env['VITE_SUPABASE_ANON_KEY'] || process.env['SUPABASE_ANON_KEY']),
    ),
  };
}

export function getGitHubConfig() {
  const clientId = (process.env['GITHUB_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['GITHUB_CLIENT_SECRET'] || '').trim();
  const webhookSecret = (process.env['GITHUB_WEBHOOK_SECRET'] || '').trim();
  return {
    clientId,
    clientSecret,
    webhookSecret,
    isOAuthConfigured: Boolean(clientId && clientSecret),
    isWebhookConfigured: Boolean(webhookSecret),
  };
}

export function getHeartbeatTimeoutSeconds(): number {
  const parsed = Number(process.env['HEARTBEAT_TIMEOUT_SECONDS'] || 120);
  if (Number.isFinite(parsed) && parsed >= 15 && parsed <= 3600) {
    return Math.round(parsed);
  }
  return 120;
}

export function getAdminEmails(): string[] {
  const raw = (process.env['ADMIN_EMAILS'] || '').trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

export function getPlatformHealth() {
  const supabase = getSupabaseServerConfig();
  const github = getGitHubConfig();
  return {
    supabaseConfigured: supabase.isConfigured,
    supabaseClientConfigured: supabase.isClientConfigured,
    githubOAuthConfigured: github.isOAuthConfigured,
    githubWebhookConfigured: github.isWebhookConfigured,
    appUrl: getAppUrl(),
    heartbeatTimeoutSeconds: getHeartbeatTimeoutSeconds(),
  };
}

export function isAdminEmailAllowed(email: string | null | undefined): boolean {
  const allowlist = getAdminEmails();
  if (allowlist.length === 0) return true;
  if (!email) return false;
  return allowlist.includes(email.trim().toLowerCase());
}

