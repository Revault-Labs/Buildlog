import { useEffect, useState } from 'react';
import { Megaphone } from 'lucide-react';
import { apiFetch, formatTimestamp } from '../lib/api.ts';
import { Link } from '../lib/router.tsx';
import type { Announcement, DevelopmentLog } from '../types/buildlog.ts';

type ChangelogLog = DevelopmentLog & { project_name: string; project_slug: string };
type ChangelogAnnouncement = Announcement & { project_name: string; project_slug: string };

export function ChangelogPage() {
  const [logs, setLogs] = useState<ChangelogLog[]>([]);
  const [announcements, setAnnouncements] = useState<ChangelogAnnouncement[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiFetch<{ logs: ChangelogLog[]; announcements: ChangelogAnnouncement[] }>('/api/changelog')
      .then((res) => {
        if (active) {
          setLogs(res.logs ?? []);
          setAnnouncements(res.announcements ?? []);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="mx-auto max-w-[1100px] px-4 sm:px-6 py-8 space-y-8">
      <div className="border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink-strong">
          Changelog & Development Logs
        </h1>
        <p className="mt-1 text-sm text-muted">
          Published engineering notes, release milestones, and announcements from public
          repositories.
        </p>
      </div>

      {loading ? (
        <div className="rounded-none border border-line bg-bg-raised p-8 font-mono text-xs text-muted">
          Loading changelog...
        </div>
      ) : logs.length === 0 && announcements.length === 0 ? (
        <div className="rounded-none border border-line bg-bg-raised p-10 text-center">
          <h2 className="text-base font-semibold text-ink-strong">No published updates yet</h2>
          <p className="mt-1 text-xs text-muted">
            Published daily development logs and announcements from public repositories will appear
            here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {announcements.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-mono text-xs uppercase tracking-wider text-muted">
                Recent Announcements
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {announcements.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-none border border-accent/50 bg-bg-raised p-4"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-muted">
                      <Link
                        to={`/projects/${a.project_slug}`}
                        className="inline-flex items-center gap-1.5 text-accent-ink hover:underline"
                      >
                        <Megaphone className="h-3.5 w-3.5" />
                        <span>{a.project_name}</span>
                      </Link>
                      <span className="tabular-nums">{formatTimestamp(a.published_at)}</span>
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-ink-strong">{a.title}</h3>
                    <p className="mt-1 text-xs text-muted whitespace-pre-wrap leading-relaxed">
                      {a.content}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-4">
            <h2 className="font-mono text-xs uppercase tracking-wider text-muted">
              Daily Development Logs
            </h2>
            <div className="rounded-none border border-line bg-bg-raised divide-y divide-line">
              {logs.map((log) => (
                <article key={log.id} className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-muted">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/projects/${log.project_slug}?tab=logs`}
                        className="text-accent-ink hover:underline font-medium"
                      >
                        {log.project_name}
                      </Link>
                      <span>·</span>
                      <span>{log.author_name || 'Owner'}</span>
                      {log.tags.length > 0 && (
                        <>
                          <span>·</span>
                          <span>{log.tags.join(', ')}</span>
                        </>
                      )}
                    </div>
                    <span className="tabular-nums">
                      {formatTimestamp(log.published_at || log.created_at)}
                    </span>
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-ink-strong">{log.title}</h3>
                  {log.summary && (
                    <p className="mt-1 text-sm text-ink">{log.summary}</p>
                  )}
                  <div className="mt-3 text-sm text-muted leading-relaxed whitespace-pre-wrap">
                    {log.content}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
