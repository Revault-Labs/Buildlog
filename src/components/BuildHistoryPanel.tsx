import { Clock, ExternalLink, GitBranch, Hammer } from 'lucide-react';
import { formatDuration, formatTimestamp } from '../lib/api.ts';
import type { Build } from '../types/buildlog.ts';
import { LedIndicator } from './LedIndicator.tsx';

function buildLedTone(status: Build['status']): 'green' | 'blue' | 'red' | 'gray' {
  if (status === 'successful') return 'green';
  if (status === 'running' || status === 'queued') return 'blue';
  if (status === 'failed') return 'red';
  return 'gray';
}

export function BuildHistoryPanel({ builds }: { builds: Build[] }) {
  if (builds.length === 0) {
    return (
      <div className="rounded-none border border-line bg-bg-raised p-8 text-center">
        <Hammer className="mx-auto h-6 w-6 text-muted mb-2" />
        <p className="text-sm font-medium text-ink-strong">No CI builds or deployments recorded</p>
        <p className="mt-1 text-xs text-muted">
          Workflow runs, test suites, and deployment statuses from GitHub Actions or coding agents
          will appear here automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-none border border-line bg-bg-raised divide-y divide-line">
      {builds.map((b) => {
        const workflowName =
          typeof b.metadata?.['workflow_name'] === 'string'
            ? b.metadata['workflow_name']
            : b.provider === 'github_actions'
              ? 'GitHub Actions Workflow'
              : b.provider;
        const runNumber =
          typeof b.metadata?.['run_number'] === 'number'
            ? `#${b.metadata['run_number']}`
            : `#${b.external_build_id}`;
        const htmlUrl =
          typeof b.metadata?.['html_url'] === 'string' ? b.metadata['html_url'] : null;

        return (
          <div
            key={b.id}
            className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-bg-sunken/50 transition-colors"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <LedIndicator
                  tone={buildLedTone(b.status)}
                  label={b.status.toUpperCase()}
                  pulse={b.status === 'running'}
                />
                <span className="text-sm font-medium text-ink-strong">{workflowName}</span>
                <span className="font-mono text-xs text-muted">{runNumber}</span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-muted">
                <span className="inline-flex items-center gap-1">
                  <GitBranch className="h-3 w-3" />
                  <span>{b.branch}</span>
                </span>
                <span>Commit {b.commit_sha.slice(0, 7)}</span>
                <span>Provider: {b.provider}</span>
                {b.deployment_environment && (
                  <span className="text-accent-ink">Env: {b.deployment_environment}</span>
                )}
                {b.test_summary && <span className="text-muted">{b.test_summary}</span>}
              </div>
            </div>

            <div className="flex flex-row sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 font-mono text-[11px] text-muted tabular-nums">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1 text-ink">
                  <Clock className="h-3 w-3 text-muted" />
                  <span>{formatDuration(b.started_at, b.completed_at)}</span>
                </span>
                {htmlUrl && (
                  <a
                    href={htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-accent-ink hover:underline"
                  >
                    <span>Actions</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <span>
                Started {formatTimestamp(b.started_at)}
                {b.completed_at ? ` · Finished ${formatTimestamp(b.completed_at)}` : ''}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
