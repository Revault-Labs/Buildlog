import crypto from 'node:crypto';
import { getAppUrl, getExpectedOrigin } from './config.ts';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 5000;

interface PendingStateEntry {
  nonceHash: string;
  projectId?: string;
  userId?: string;
  expiresAt: number;
}

interface GitHubSessionEntry {
  accessToken: string;
  githubLogin?: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __buildlogOAuthStates?: Map<string, PendingStateEntry>;
  __buildlogGitHubSessions?: Map<string, GitHubSessionEntry>;
};

const pendingStates = (globalStore.__buildlogOAuthStates ??= new Map());
const githubSessions = (globalStore.__buildlogGitHubSessions ??= new Map());

export const STATE_COOKIE_NAME = 'buildlog_gh_state_nonce';
export const GITHUB_SESSION_COOKIE_NAME = 'buildlog_gh_session';

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getGitHubRedirectUri(): string {
  return `${getAppUrl()}/auth/callback`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(context?: { projectId?: string; userId?: string }): {
  state: string;
  nonce: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    projectId: context?.projectId,
    userId: context?.userId,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { valid: boolean; projectId?: string; userId?: string } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  return valid ? { valid: true, projectId: entry.projectId, userId: entry.userId } : { valid: false };
}

export function saveGitHubSession(
  sessionId: string,
  accessToken: string,
  githubLogin?: string,
): void {
  const now = Date.now();
  for (const [key, entry] of githubSessions.entries()) {
    if (entry.expiresAt <= now) githubSessions.delete(key);
  }
  while (githubSessions.size >= MAX_SESSIONS) {
    const oldestKey = githubSessions.keys().next().value;
    if (!oldestKey) break;
    githubSessions.delete(oldestKey);
  }
  githubSessions.set(sessionId, {
    accessToken,
    githubLogin,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getGitHubSession(sessionId: string | undefined): GitHubSessionEntry | null {
  if (!sessionId) return null;
  const entry = githubSessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    githubSessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteGitHubSession(sessionId: string | undefined): void {
  if (sessionId) githubSessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'GitHub authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'GitHub connected. This window will close automatically.'
    : 'GitHub authentication failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Revault Build Log — GitHub OAuth</title>
    <style>
      body { background:#050608; color:#F7F9FC; font-family:system-ui,sans-serif; display:flex; align-items:center; justify-content:center; height:100vh; margin:0; }
      p { font-size:14px; color:#788397; }
    </style>
  </head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/admin';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
