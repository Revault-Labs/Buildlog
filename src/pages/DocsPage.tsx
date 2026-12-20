import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { PlatformHealth } from '../types/buildlog.ts';

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="relative rounded-none border border-line bg-bg-sunken overflow-hidden">
      <button
        type="button"
        onClick={handleCopy}
        className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-none border border-line-strong bg-bg-raised px-2.5 py-1 font-mono text-[11px] text-muted hover:text-ink-strong hover:border-accent/50 cursor-pointer"
      >
        {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>
      <pre className="overflow-x-auto p-4 pr-20 font-mono text-xs text-ink leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function DocsPage({ health }: { health: PlatformHealth | null }) {
  const appUrl = health?.appUrl || window.location.origin;

  const agentCurl = `curl -X POST "${appUrl}/api/v1/events" \\
  -H "Authorization: Bearer bl_live_YOUR_PROJECT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "project_slug": "your-project-slug",
    "source": "hermes",
    "event_type": "file_modified",
    "timestamp": "'$(date -u +"%Y-%m-%dT%H:%M:%SZ")'",
    "message": "Refactored token settlement contract",
    "metadata": {
      "file": "src/contracts/Token.sol",
      "change_type": "modified",
      "branch": "main",
      "additions": 18,
      "deletions": 4
    }
  }'`;

  const terminalCmd = `BUILDLOG_URL="${appUrl}" \\
BUILDLOG_SLUG="your-project-slug" \\
BUILDLOG_API_KEY="bl_live_YOUR_PROJECT_API_KEY" \\
BUILDLOG_AGENT="Claude Code" \\
npx tsx scripts/terminal-agent.ts -- npm run build`;

  return (
    <main className="mx-auto max-w-[1000px] px-4 sm:px-6 py-8 space-y-10">
      <div className="border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink-strong">
          Documentation & Integration Reference
        </h1>
        <p className="mt-1 text-sm text-muted">
          Technical protocol reference for Supabase storage, GitHub webhooks, coding-agent event
          ingestion, and WebSocket terminal capture.
        </p>
      </div>

      {/* 1. External Supabase Setup */}
      <section className="space-y-3 rounded-none border border-line bg-bg-raised p-5">
        <h2 className="text-base font-semibold text-ink-strong">
          1. External Supabase Database & Auth Schema
        </h2>
        <p className="text-sm text-muted leading-relaxed">
          Execute{' '}
          <code className="font-mono text-xs text-accent-ink">
            supabase/migrations/0001_initial_schema.sql
          </code>{' '}
          and{' '}
          <code className="font-mono text-xs text-accent-ink">
            supabase/migrations/0002_activity_and_diff_metrics.sql
          </code>{' '}
          in your Supabase SQL Editor, then configure these environment variables:
        </p>
        <CodeBlock
          code={`SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
SUPABASE_ANON_KEY="YOUR_ANON_KEY"
SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY"
VITE_SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
VITE_SUPABASE_ANON_KEY="YOUR_ANON_KEY"
ADMIN_EMAILS="admin@company.com"`}
        />
        <p className="text-xs text-muted leading-relaxed">
          <strong className="font-medium text-ink-strong">Important:</strong> Public registration
          is removed from this UI. You should also disable public Sign Up in your{' '}
          <strong className="font-medium text-ink-strong">Supabase Auth Dashboard</strong>{' '}
          (Authentication &gt; Providers &gt; Email / Sign Ups), create admin accounts manually
          there, and list permitted emails in{' '}
          <code className="font-mono text-ink">ADMIN_EMAILS</code>. All server secrets remain
          strictly backend-only and must never use a{' '}
          <code className="font-mono text-ink">VITE_</code> prefix.
        </p>
      </section>

      {/* 2. GitHub OAuth & Webhook Setup */}
      <section className="space-y-3 rounded-none border border-line bg-bg-raised p-5">
        <h2 className="text-base font-semibold text-ink-strong">
          2. GitHub OAuth & Signed Webhooks
        </h2>
        <p className="text-sm text-muted leading-relaxed">
          Register a GitHub OAuth App at{' '}
          <a
            href="https://github.com/settings/developers"
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent-ink underline"
          >
            github.com/settings/developers
          </a>{' '}
          and supply <code className="font-mono text-xs text-ink">GITHUB_CLIENT_ID</code> and{' '}
          <code className="font-mono text-xs text-ink">GITHUB_CLIENT_SECRET</code> in server
          secrets. Subscribe webhooks to pushes, pull requests, workflow runs, branch creations, and
          deployment statuses.
        </p>
        <CodeBlock
          code={`OAuth Callback URL: ${appUrl}/auth/callback
GitHub Webhook URL: ${appUrl}/api/webhooks/github
Events: push, pull_request, workflow_run, create, deployment_status`}
        />
      </section>

      {/* 3. Coding Agent Event API */}
      <section className="space-y-3 rounded-none border border-line bg-bg-raised p-5">
        <h2 className="text-base font-semibold text-ink-strong">
          3. Coding Agent Event Ingestion API (Hermes, Claude Code, Codex)
        </h2>
        <p className="text-sm text-muted leading-relaxed">
          Send authenticated events with a scoped{' '}
          <code className="font-mono text-xs text-ink">bl_live_...</code> key generated in
          your private Admin Workspace. Supported{' '}
          <code className="font-mono text-xs text-ink">event_type</code> values:{' '}
          <code className="font-mono text-xs text-muted">
            agent_started, agent_stopped, heartbeat, task_started, task_completed, file_modified,
            terminal_output, build_started, build_completed, test_started, test_completed,
            deployment_started, deployment_completed, custom_event
          </code>
          .
        </p>
        <CodeBlock code={agentCurl} />
      </section>

      {/* 4. Terminal Streaming Agent */}
      <section className="space-y-3 rounded-none border border-line bg-bg-raised p-5">
        <h2 className="text-base font-semibold text-ink-strong">
          4. Live Terminal Streaming Agent
        </h2>
        <p className="text-sm text-muted leading-relaxed">
          Stream real stdout/stderr over WebSocket with automatic secret redaction and session
          separation (<code className="font-mono text-xs text-ink">session_id</code>,{' '}
          <code className="font-mono text-xs text-ink">agent</code>,{' '}
          <code className="font-mono text-xs text-ink">branch</code>,{' '}
          <code className="font-mono text-xs text-ink">cwd</code>).
        </p>
        <CodeBlock code={terminalCmd} />
      </section>

      {/* 5. Production Deployment */}
      <section className="space-y-3 rounded-none border border-line bg-bg-raised p-5">
        <h2 className="text-base font-semibold text-ink-strong">
          5. Local Development & Production Deployment
        </h2>
        <CodeBlock
          code={`# Local development
npm install
npm run dev

# Production build & server start
npm run build
NODE_ENV=production npm start`}
        />
      </section>
    </main>
  );
}
