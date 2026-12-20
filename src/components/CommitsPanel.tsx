import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
} from 'lucide-react';
import { formatRelativeTime, formatTimestamp } from '../lib/api.ts';
import type { CommitSummary } from '../types/buildlog.ts';
import { DiffViewer } from './DiffViewer.tsx';

export function CommitsPanel({
  commits,
  codeDiffsPublic,
}: {
  commits: CommitSummary[];
  codeDiffsPublic: boolean;
}) {
  const [expandedSha, setExpandedSha] = useState<string | null>(null);
  const [copiedSha, setCopiedSha] = useState<string | null>(null);

  const handleCopySha = async (sha: string) => {
    try {
      await navigator.clipboard.writeText(sha);
      setCopiedSha(sha);
      setTimeout(() => setCopiedSha(null), 1500);
    } catch {
      // Clipboard blocked
    }
  };

  if (commits.length === 0) {
    return (
      <div className="rounded-none border border-line bg-bg-raised p-8 text-center">
        <GitCommitHorizontal className="mx-auto h-6 w-6 text-muted mb-2" />
        <p className="text-sm font-medium text-ink-strong">No commits recorded yet</p>
        <p className="mt-1 text-xs text-muted">
          Commits will appear here once a connected GitHub repository pushes or syncs history.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-none border border-line bg-bg-raised divide-y divide-line">
      {commits.map((commit) => {
        const isOpen = expandedSha === commit.sha;
        const canExpandFiles = codeDiffsPublic && commit.files.length > 0;

        return (
          <div key={commit.sha} className="p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-start gap-2">
                  {canExpandFiles ? (
                    <button
                      type="button"
                      onClick={() => setExpandedSha(isOpen ? null : commit.sha)}
                      className="mt-0.5 text-muted hover:text-accent-ink cursor-pointer shrink-0"
                      aria-label={isOpen ? 'Collapse commit files' : 'Expand commit files'}
                    >
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 text-accent-ink" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </button>
                  ) : (
                    <GitCommitHorizontal className="h-4 w-4 text-muted mt-0.5 shrink-0" />
                  )}
                  <p className="text-sm font-medium text-ink-strong break-words">
                    {commit.message}
                  </p>
                </div>

                <div className="pl-6 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-muted">
                  <span className="text-muted">{commit.author}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <GitBranch className="h-3 w-3" />
                    <span>{commit.branch}</span>
                  </span>
                  <span>·</span>
                  <span title={formatTimestamp(commit.occurred_at)} className="tabular-nums">
                    {formatRelativeTime(commit.occurred_at)}
                  </span>
                  {codeDiffsPublic && commit.files_count > 0 && (
                    <>
                      <span>·</span>
                      <span className="tabular-nums">
                        {commit.files_count} {commit.files_count === 1 ? 'file' : 'files'}
                      </span>
                      <span className="text-success tabular-nums">+{commit.additions}</span>
                      <span className="text-danger tabular-nums">-{commit.deletions}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="pl-6 sm:pl-0 flex items-center gap-2 shrink-0 font-mono text-xs">
                <div className="inline-flex items-center rounded-none border border-line-strong bg-bg-sunken">
                  <span className="px-2 py-1 text-accent-ink">{commit.sha.slice(0, 7)}</span>
                  <button
                    type="button"
                    onClick={() => handleCopySha(commit.sha)}
                    title="Copy full commit SHA"
                    className="border-l border-line px-2 py-1 text-muted hover:text-ink-strong cursor-pointer"
                  >
                    {copiedSha === commit.sha ? (
                      <Check className="h-3.5 w-3.5 text-success" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {commit.github_url && (
                  <a
                    href={commit.github_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="View commit on GitHub"
                    className="rounded-none border border-line-strong bg-bg-sunken p-1.5 text-muted hover:text-accent-ink"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>

            {isOpen && canExpandFiles && (
              <div className="mt-3 ml-6 space-y-3">
                {commit.files.map((file) => (
                  <div
                    key={file.id}
                    className="rounded-none border border-line bg-bg-sunken overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-bg-sunken font-mono text-xs">
                      <span className="text-ink break-all">{file.file_path}</span>
                      <div className="flex items-center gap-3 text-[11px] tabular-nums shrink-0">
                        <span className="capitalize text-muted">{file.change_type}</span>
                        <span className="text-success">+{file.additions ?? 0}</span>
                        <span className="text-danger">-{file.deletions ?? 0}</span>
                      </div>
                    </div>
                    <DiffViewer diff={file.diff_summary} filePath={file.file_path} />
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
