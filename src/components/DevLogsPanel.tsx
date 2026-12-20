import React from 'react';
import { formatTimestamp } from '../lib/api.ts';
import type { DevelopmentLog } from '../types/buildlog.ts';

function renderSafeInline(text: string): React.ReactNode[] {
  // Parse safe inline markdown links [label](https://...) and inline `code`
  const parts: React.ReactNode[] = [];
  const regex = /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|`([^`]+)`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    if (match[2] && match[3]) {
      parts.push(
        <a
          key={`lnk-${idx++}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent-ink underline underline-offset-2 hover:text-accent-ink"
        >
          {match[2]}
        </a>,
      );
    } else if (match[4]) {
      parts.push(
        <code
          key={`code-${idx++}`}
          className="rounded-none bg-bg-sunken px-1.5 py-0.5 font-mono text-xs text-accent-ink"
        >
          {match[4]}
        </code>,
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function SafeMarkdownContent({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let inCode = false;
  let codeLines: string[] = [];

  lines.forEach((line, i) => {
    if (line.trim().startsWith('```')) {
      if (inCode) {
        blocks.push(
          <pre
            key={`pre-${i}`}
            className="my-3 overflow-x-auto rounded-none border border-line bg-bg-sunken p-3.5 font-mono text-xs text-ink"
          >
            <code>{codeLines.join('\n')}</code>
          </pre>,
        );
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      return;
    }

    if (inCode) {
      codeLines.push(line);
      return;
    }

    if (line.startsWith('### ')) {
      blocks.push(
        <h4 key={`h4-${i}`} className="mt-4 mb-1.5 text-sm font-semibold text-ink-strong">
          {renderSafeInline(line.slice(4))}
        </h4>,
      );
    } else if (line.startsWith('## ') || line.startsWith('# ')) {
      blocks.push(
        <h3 key={`h3-${i}`} className="mt-4 mb-2 text-base font-semibold text-ink-strong">
          {renderSafeInline(line.replace(/^#+\s*/, ''))}
        </h3>,
      );
    } else if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      blocks.push(
        <li key={`li-${i}`} className="ml-4 list-disc text-sm text-muted leading-relaxed">
          {renderSafeInline(line.trim().slice(2))}
        </li>,
      );
    } else if (line.trim() === '') {
      blocks.push(<div key={`sp-${i}`} className="h-2" />);
    } else {
      blocks.push(
        <p key={`p-${i}`} className="text-sm text-muted leading-relaxed">
          {renderSafeInline(line)}
        </p>,
      );
    }
  });

  return <div>{blocks}</div>;
}

export function DevLogsPanel({ logs }: { logs: DevelopmentLog[] }) {
  if (logs.length === 0) {
    return (
      <div className="rounded-none border border-line bg-bg-raised p-6 text-sm text-muted">
        No daily development logs have been published yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {logs.map((log) => (
        <article
          key={log.id}
          className="rounded-none border border-line bg-bg-raised p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-muted">
            <div className="flex flex-wrap items-center gap-2">
              <span>{log.author_name || 'Project Owner'}</span>
              {log.tags.length > 0 && (
                <>
                  <span>·</span>
                  <span className="text-accent-ink">{log.tags.join(' / ')}</span>
                </>
              )}
              {log.related_commits.length > 0 && (
                <>
                  <span>·</span>
                  <span>Commits: {log.related_commits.map((c) => c.slice(0, 7)).join(', ')}</span>
                </>
              )}
            </div>
            <span className="tabular-nums">
              {formatTimestamp(log.published_at || log.created_at)}
            </span>
          </div>

          <h3 className="mt-2.5 text-lg font-semibold text-ink-strong">{log.title}</h3>
          {log.summary && (
            <p className="mt-1 text-sm text-muted">{log.summary}</p>
          )}

          <div className="mt-3 pt-3 border-t border-line">
            <SafeMarkdownContent content={log.content} />
          </div>

          {Array.isArray(log.images) && log.images.length > 0 && (
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {log.images.map((imgUrl, idx) => (
                <img
                  key={idx}
                  src={imgUrl}
                  alt={`${log.title} attachment ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  className="rounded-none border border-line object-cover max-h-60 w-full"
                />
              ))}
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
