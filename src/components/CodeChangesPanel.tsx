import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FileCode2, Lock, Search } from 'lucide-react';
import { formatRelativeTime, formatTimestamp } from '../lib/api.ts';
import type { CodeChange } from '../types/buildlog.ts';
import { DiffViewer } from './DiffViewer.tsx';

export function CodeChangesPanel({
  codeChanges,
  codeDiffsPublic,
}: {
  codeChanges: CodeChange[];
  codeDiffsPublic: boolean;
}) {
  const [pathQuery, setPathQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const filtered = useMemo(() => {
    const q = pathQuery.trim().toLowerCase();
    return codeChanges.filter((cc) => {
      if (typeFilter !== 'all' && cc.change_type !== typeFilter) return false;
      if (q && !cc.file_path.toLowerCase().includes(q) && !cc.commit_sha.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [codeChanges, pathQuery, typeFilter]);

  if (!codeDiffsPublic) {
    return (
      <div className="rounded-none border border-line bg-bg-raised p-8 text-center">
        <Lock className="mx-auto h-6 w-6 text-muted mb-2" />
        <p className="text-sm font-medium text-ink-strong">Code diffs are private</p>
        <p className="mt-1 text-xs text-muted">
          The repository owner has restricted public file path and diff visibility.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-none border border-line bg-bg-raised p-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted" />
          <input
            type="search"
            value={pathQuery}
            onChange={(e) => setPathQuery(e.target.value)}
            placeholder="Filter changed files by path or commit SHA..."
            className="w-full rounded-none border border-line-strong bg-bg-sunken pl-8 pr-3 py-1.5 font-mono text-xs text-ink-strong placeholder:text-faint focus:border-accent focus:outline-none"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="Filter by file change type"
          className="rounded-none border border-line-strong bg-bg-sunken px-3 py-1.5 font-mono text-xs text-ink-strong focus:border-accent focus:outline-none"
        >
          <option value="all">All changes</option>
          <option value="added">Added</option>
          <option value="modified">Modified</option>
          <option value="deleted">Deleted</option>
          <option value="renamed">Renamed</option>
        </select>

        <span className="font-mono text-xs text-muted tabular-nums">
          {filtered.length} {filtered.length === 1 ? 'file' : 'files'}
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-none border border-line bg-bg-raised p-8 text-center">
          <FileCode2 className="mx-auto h-6 w-6 text-muted mb-2" />
          <p className="text-sm font-medium text-ink-strong">No file changes recorded</p>
          <p className="mt-1 text-xs text-muted">
            {codeChanges.length > 0
              ? 'No modified files match the active search or filter.'
              : 'File diffs will appear once GitHub commits or coding-agent edits are ingested.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((cc) => {
            const isOpen = Boolean(expandedIds[cc.id]);
            const typeColor =
              cc.change_type === 'added'
                ? 'text-success'
                : cc.change_type === 'deleted'
                  ? 'text-danger'
                  : 'text-accent-ink';

            return (
              <div
                key={cc.id}
                className="rounded-none border border-line bg-bg-raised overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedIds((prev) => ({ ...prev, [cc.id]: !prev[cc.id] }))}
                  className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-bg-sunken/60 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-accent-ink shrink-0" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-ink break-all">
                        {cc.file_path}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-muted flex flex-wrap items-center gap-x-2">
                        <span>{cc.commit_sha.slice(0, 7)}</span>
                        <span>·</span>
                        <span>{cc.branch}</span>
                        {cc.author_name && (
                          <>
                            <span>·</span>
                            <span>{cc.author_name}</span>
                          </>
                        )}
                        {cc.commit_message && (
                          <>
                            <span>·</span>
                            <span className="truncate max-w-[300px]">{cc.commit_message}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 font-mono text-xs shrink-0 tabular-nums">
                    <span className="text-success">+{cc.additions ?? 0}</span>
                    <span className="text-danger">-{cc.deletions ?? 0}</span>
                    <span className={`capitalize ${typeColor}`}>{cc.change_type}</span>
                    <span
                      title={formatTimestamp(cc.occurred_at)}
                      className="text-[11px] text-muted"
                    >
                      {formatRelativeTime(cc.occurred_at)}
                    </span>
                  </div>
                </button>

                {isOpen && <DiffViewer diff={cc.diff_summary} filePath={cc.file_path} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
