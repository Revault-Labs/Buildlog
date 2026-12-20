import 'dotenv/config';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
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

export function isAdminEmailAllowed(email: string | null | undefined): boolean {
  const allowlist = getAdminEmails();
  if (allowlist.length === 0) return true;
  if (!email) return false;
  return allowlist.includes(email.trim().toLowerCase());
}

