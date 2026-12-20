# BUILDLOG — Public Live Development Platform

BUILDLOG lets software teams, startups, and indie developers share live software development in public—combining real-time terminal streaming, GitHub commits and file diffs, CI build history, roadmaps, and daily development logs behind a private, authenticated Admin Console.

## 1. Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, `@xterm/xterm` + `@xterm/addon-fit`, Lucide icons, Space Grotesk & JetBrains Mono.
- **Unified Server**: Express (`server.ts`) serving Vite middleware in development, static production bundles (`dist/`), REST APIs, Server-Sent Events (`/api/projects/:slug/stream`), and a WebSocket terminal broker (`/ws/terminal`).
- **Database & Auth**: External Supabase PostgreSQL (with Row Level Security), Supabase Auth (JWT verified server-side), and Supabase Storage (`project-assets` bucket).
- **Integrations**:
  - **GitHub OAuth & Signed Webhooks**: Popup OAuth flow (`APP_URL`-based redirect URI + `SameSite=None` cookies), HMAC-SHA256 webhook verification (`POST /api/webhooks/github`), and repository history synchronization.
  - **Coding Agent Event API**: Rate-limited `POST /api/v1/events` authenticated via hashed per-project API keys (`bl_live_...`).
  - **Terminal Capture Agent**: `scripts/terminal-agent.ts` streams stdout/stderr from local or container processes over WebSocket with server-side secret redaction.

## 2. Database & Admin Auth Setup (Supabase)

1. Create a Supabase project.
2. Open the Supabase **SQL Editor** and run `supabase/migrations/0001_initial_schema.sql` (and `0002_activity_and_diff_metrics.sql` if present).
3. **Disable public registration**: In the **Supabase Auth Dashboard**, turn off public Sign Up (`Allow new users to sign up`). Public registration is also removed from the frontend.
4. Create administrator accounts manually in **Supabase Auth > Users**, then add those exact emails to `ADMIN_EMAILS` in `.env` as an extra server-side allowlist enforced on every `/api/admin/*` request.

## 3. Environment Variables

Copy `.env.example` to `.env` (or configure in server Secrets). Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are exposed to the browser; all other secrets stay strictly server-side:

- **Runtime**: `PORT`, `NODE_ENV`, `APP_URL`
- **Supabase**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- **Admin Allowlist**: `ADMIN_EMAILS` (comma-separated allowed admin emails)
- **GitHub (server-only)**: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`
- **Security & Heartbeats**: `ENCRYPTION_SECRET`, `HEARTBEAT_TIMEOUT_SECONDS` (default `120`)
- **Optional AI**: `GEMINI_API_KEY` (not required for the showcase or ingestion)
- **Worker / Terminal Agent**: `BUILDLOG_URL`, `BUILDLOG_SLUG`, `BUILDLOG_API_KEY`, `BUILDLOG_AGENT`, `BUILDLOG_BRANCH`

## 4. GitHub Integration Setup

1. Create a GitHub OAuth App at <https://github.com/settings/developers>.
2. Add both your Development and Shared callback URLs ending in `/auth/callback`.
3. Add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` to server `.env` / Secrets.
4. In **Admin > Project > Integrations & Keys**, click **Connect GitHub OAuth**, pick your repository, and add the displayed Webhook URL (`/api/webhooks/github`) and secret to your GitHub repository webhooks (`push`, `pull_request`, `workflow_run`).

## 5. Coding Agent & Read-Only Terminal Streaming Setup

All viewer WebSocket connections on `/ws/terminal` are **100% read-only** (including for owners/admins). Only authenticated ingestion workers using a scoped `bl_live_...` API key can push output, and all output passes through `redactSecrets` before storage and broadcast.

1. Mint (or rotate/revoke) a scoped project API key in **Admin > Project > Integrations & Keys**.
2. Send backend events to `POST /api/v1/events` using `.env`:

```bash
set -a && source .env && set +a
curl -X POST "${BUILDLOG_URL}/api/v1/events" \
  -H "Authorization: Bearer ${BUILDLOG_API_KEY}" \
  -H "Content-Type: application/json" \
  -d "{
    \"project_slug\": \"${BUILDLOG_SLUG}\",
    \"source\": \"hermes\",
    \"event_type\": \"task_completed\",
    \"timestamp\": \"$(date -u +"%Y-%m-%dT%H:%M:%SZ")\",
    \"message\": \"Finished backend build\",
    \"metadata\": { \"branch\": \"${BUILDLOG_BRANCH:-main}\" }
  }"
```

3. Stream live terminal output from any command or container using `.env`:

```bash
set -a && source .env && set +a
npx tsx scripts/terminal-agent.ts -- npm run build
```

Or pass variables inline:

```bash
BUILDLOG_URL="https://your-app-url" \
BUILDLOG_SLUG="your-project-slug" \
BUILDLOG_API_KEY="bl_live_..." \
BUILDLOG_AGENT="Claude Code" \
BUILDLOG_BRANCH="main" \
npx tsx scripts/terminal-agent.ts -- npm run build
```

## 6. Local Development & Production Deployment

```bash
# Local development
npm install
npm run dev

# Production build & run
npm run build
NODE_ENV=production npm start
```

Or deploy using the included `Dockerfile`.

