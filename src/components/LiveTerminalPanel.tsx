import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal as XTerm } from '@xterm/xterm';
import {
  ArrowDownToLine,
  ChevronDown,
  ChevronUp,
  FolderGit2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Search,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react';
import { formatTimestamp } from '../lib/api.ts';
import type {
  ComputedStatusInfo,
  DevelopmentSession,
  Project,
  TerminalLog,
} from '../types/buildlog.ts';
import { LedIndicator } from './LedIndicator.tsx';

interface LiveTerminalPanelProps {
  project: Project;
  statusInfo: ComputedStatusInfo;
  initialLogs: TerminalLog[];
  initialSessions?: DevelopmentSession[];
  authToken?: string | null;
}

type WsState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'disabled';

interface BufferedEntry {
  output: string;
  occurred_at: string;
  session_id: string | null;
}

const ANSI_ESCAPE = String.fromCharCode(0x1b);
const ANSI_REGEX = new RegExp(`${ANSI_ESCAPE}\\[[0-9;]*[A-Za-z]`, 'g');
const POLL_ACTIVE_WINDOW_MS = 30_000;

function stripAnsi(str: string): string {
  return str.replace(ANSI_REGEX, '');
}

function entryKey(occurredAt: string, output: string): string {
  const normalizedTs = Number.isNaN(Date.parse(occurredAt))
    ? occurredAt
    : String(Date.parse(occurredAt));
  return `${normalizedTs}::${stripAnsi(output).trim()}`;
}

function colorizeSingleLine(raw: string): string {
  const line = stripAnsi(raw);

  // Header: [1/5] 🔵 CLEAN README.md (+0/-0) [HTTP 201]
  const header = line.match(
    /^(\[\d+\/\d+\]\s*)(🔵|🟢|🟡)?\s*(CLEAN|CHANGED|SKIP)?\s*([^\s(]+)(.*)$/,
  );
  if (header) {
    const [, idx, icon = '', status = '', filePath, rest] = header;
    const statusColor =
      status === 'CHANGED'
        ? '\x1b[1;32m'
        : status === 'SKIP'
          ? '\x1b[1;33m'
          : '\x1b[1;36m';
    const coloredRest = rest.replace(/(\[HTTP \d+\])/, '\x1b[90m$1\x1b[0m');
    return `\x1b[90m${idx}\x1b[0m${icon} ${statusColor}${status}\x1b[0m \x1b[1;34m${filePath}\x1b[0m\x1b[37m${coloredRest}\x1b[0m`;
  }

  // Tree lines: "  ├─ ..." / "  │   12 | ..." / "  └─ ..."
  const tree = line.match(/^(\s*[├└│─]+\s?)(.*)$/);
  if (tree) {
    const [, prefix, body] = tree;
    const coloredPrefix = `\x1b[90m${prefix}\x1b[0m`;
    const trimmed = body.trimStart();

    if (trimmed.startsWith('+') && !trimmed.startsWith('+++')) {
      return `${coloredPrefix}\x1b[32m${body}\x1b[0m`;
    }
    if (trimmed.startsWith('-') && !trimmed.startsWith('---')) {
      return `${coloredPrefix}\x1b[31m${body}\x1b[0m`;
    }
    if (trimmed.startsWith('@@')) {
      return `${coloredPrefix}\x1b[36m${body}\x1b[0m`;
    }

    const codeLine = body.match(/^(\s*\d+\s*\|\s?)(.*)$/);
    if (codeLine) {
      const [, lineNo, code] = codeLine;
      const highlighted = code
        .replace(/(\/\/.*$|#.*$)/g, '\x1b[90m$1\x1b[0m')
        .replace(
          /("(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`)/g,
          '\x1b[33m$1\x1b[0m',
        )
        .replace(
          /\b(export|import|from|function|async|await|const|let|var|return|if|else|for|while|class|interface|type|def)\b/g,
          '\x1b[35m$1\x1b[0m',
        )
        .replace(/\b(\d+)\b/g, '\x1b[36m$1\x1b[0m');
      return `${coloredPrefix}\x1b[90m${lineNo}\x1b[0m\x1b[37m${highlighted}\x1b[0m`;
    }

    return `${coloredPrefix}\x1b[37m${body}\x1b[0m`;
  }

  return `\x1b[37m${line}\x1b[0m`;
}

function colorizeOutput(raw: string): string {
  return raw
    .split(/\r?\n/)
    .map(colorizeSingleLine)
    .join('\n');
}

export function LiveTerminalPanel({
  project,
  statusInfo,
  initialLogs,
  initialSessions = [],
  authToken,
}: LiveTerminalPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<XTerm | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const pausedRef = useRef(false);
  const autoScrollRef = useRef(true);
  const selectedSessionRef = useRef<string>('all');
  const pendingBufferRef = useRef<BufferedEntry[]>([]);
  const entriesRef = useRef<BufferedEntry[]>(
    initialLogs.map((l) => ({
      output: l.output,
      occurred_at: l.occurred_at,
      session_id: l.session_id ?? null,
    })),
  );
  const seenKeysRef = useRef<Set<string>>(
    new Set(initialLogs.map((l) => entryKey(l.occurred_at, l.output))),
  );
  const renderedLineTextsRef = useRef<string[]>([]);

  const [paused, setPaused] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [wsState, setWsState] = useState<WsState>(
    project.terminal_public || authToken ? 'connecting' : 'disabled',
  );
  const [pollingHealthy, setPollingHealthy] = useState(false);
  const [agentConnected, setAgentConnected] = useState(false);
  const [sessions, setSessions] = useState<DevelopmentSession[]>(initialSessions);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('all');
  const [lastChunkAt, setLastChunkAt] = useState<string | null>(
    initialLogs.length > 0 ? initialLogs[initialLogs.length - 1].occurred_at : null,
  );
  const [hasOutput, setHasOutput] = useState(initialLogs.length > 0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [entryVersion, setEntryVersion] = useState(0);

  useEffect(() => {
    setSessions((prev) => (initialSessions.length > 0 ? initialSessions : prev));
  }, [initialSessions]);

  const writeEntryToTerm = useCallback((term: XTerm, entry: BufferedEntry) => {
    const ts = new Date(entry.occurred_at).toLocaleTimeString('en-US', { hour12: false });
    const clean = entry.output.replace(/\r?\n$/, '');
    const subLines = clean.split(/\r?\n/);
    subLines.forEach((line, i) => {
      const prefix = i === 0 ? `[${ts}] ` : '           ';
      renderedLineTextsRef.current.push(stripAnsi(`${prefix}${line}`));
    });
    const colored = colorizeOutput(clean);
    const formatted = `\x1b[90m[${ts}]\x1b[0m ${colored}`;
    term.writeln(formatted);
    if (autoScrollRef.current) {
      term.scrollToBottom();
    }
  }, []);

  const redrawSessionEntries = useCallback(
    (sessionFilter: string) => {
      const term = termRef.current;
      if (!term) return;
      term.clear();
      renderedLineTextsRef.current = [];
      const filtered =
        sessionFilter === 'all'
          ? entriesRef.current
          : entriesRef.current.filter((e) => e.session_id === sessionFilter);
      for (const entry of filtered) {
        writeEntryToTerm(term, entry);
      }
      setHasOutput(filtered.length > 0);
    },
    [writeEntryToTerm],
  );

  const appendEntries = useCallback(
    (incoming: BufferedEntry[]) => {
      let added = 0;
      for (const item of incoming) {
        const key = entryKey(item.occurred_at, item.output);
        if (!item.output.trim() || seenKeysRef.current.has(key)) continue;
        seenKeysRef.current.add(key);

        if (pausedRef.current) {
          pendingBufferRef.current.push(item);
        } else {
          entriesRef.current.push(item);
          if (
            termRef.current &&
            (selectedSessionRef.current === 'all' ||
              item.session_id === selectedSessionRef.current)
          ) {
            writeEntryToTerm(termRef.current, item);
            setHasOutput(true);
          }
        }
        setLastChunkAt(item.occurred_at);
        added += 1;
      }

      if (added > 0) {
        setAgentConnected(true);
        setEntryVersion((v) => v + 1);
      }
    },
    [writeEntryToTerm],
  );

  useEffect(() => {
    if (initialLogs.length === 0) return;
    appendEntries(
      initialLogs.map((l) => ({
        output: l.output,
        occurred_at: l.occurred_at,
        session_id: l.session_id ?? null,
      })),
    );
  }, [initialLogs, appendEntries]);

  useEffect(() => {
    autoScrollRef.current = autoScroll;
  }, [autoScroll]);

  useEffect(() => {
    selectedSessionRef.current = selectedSessionId;
    redrawSessionEntries(selectedSessionId);
  }, [selectedSessionId, redrawSessionEntries]);

  useEffect(() => {
    pausedRef.current = paused;
    if (!paused && pendingBufferRef.current.length > 0 && termRef.current) {
      const toFlush = [...pendingBufferRef.current];
      pendingBufferRef.current = [];
      for (const entry of toFlush) {
        entriesRef.current.push(entry);
        if (
          selectedSessionRef.current === 'all' ||
          entry.session_id === selectedSessionRef.current
        ) {
          writeEntryToTerm(termRef.current, entry);
          setHasOutput(true);
        }
      }
      setEntryVersion((v) => v + 1);
    }
  }, [paused, writeEntryToTerm]);

  useEffect(() => {
    if (!containerRef.current || (!project.terminal_public && !authToken)) return;

    const term = new XTerm({
      disableStdin: true,
      cursorBlink: false,
      convertEol: true,
      scrollback: 3000,
      fontFamily: '"Geist Mono", ui-monospace, SFMono-Regular, monospace',
      fontSize: 13,
      lineHeight: 1.45,
      theme: {
        background: '#060607',
        foreground: '#f2f1ee',
        cursor: '#2d81ff',
        selectionBackground: 'rgba(45, 129, 255, 0.35)',
        black: '#101014',
        brightBlack: '#8c8c96',
        green: '#2fd39c',
        brightGreen: '#69f0ae',
        yellow: '#ffb347',
        blue: '#74aaff',
        cyan: '#74d6ff',
        brightCyan: '#89ddff',
        magenta: '#c792ea',
        brightMagenta: '#e2b9ff',
        red: '#ff6259',
        white: '#ffffff',
      },
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();

    termRef.current = term;
    fitRef.current = fitAddon;
    renderedLineTextsRef.current = [];

    const initialFiltered =
      selectedSessionRef.current === 'all'
        ? entriesRef.current
        : entriesRef.current.filter((e) => e.session_id === selectedSessionRef.current);
    for (const row of initialFiltered) {
      writeEntryToTerm(term, row);
    }
    setHasOutput(initialFiltered.length > 0);

    const onResize = () => {
      try {
        fitAddon.fit();
      } catch {
        // Ignore resize race
      }
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, [project.id, project.terminal_public, authToken, writeEntryToTerm]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        fitRef.current?.fit();
      } catch {
        // Ignore fit error
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [expanded, searchOpen]);

  useEffect(() => {
    if (!project.terminal_public && !authToken) {
      setWsState('disabled');
      return;
    }

    const rawWsEnv = (import.meta as unknown as { env?: Record<string, string> })
      .env?.VITE_TERMINAL_WS_URL;

    // Jika tidak ada VITE_TERMINAL_WS_URL dan host adalah Vercel, hindari spam WS gagal
    if (!rawWsEnv && window.location.hostname.endsWith('vercel.app')) {
      setWsState('disconnected');
      return;
    }

    let closedByEffect = false;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (closedByEffect) return;
      setWsState(attempt === 0 ? 'connecting' : 'reconnecting');

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const tokenQuery = authToken ? `&token=${encodeURIComponent(authToken)}` : '';
      const wsBase = rawWsEnv
        ? rawWsEnv.replace(/\/+$/, '').replace(/^http/, 'ws')
        : `${proto}//${window.location.host}`;
      const wsUrl = `${wsBase}/ws/terminal?slug=${encodeURIComponent(
        project.slug,
      )}${tokenQuery}`;

      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        attempt = 0;
        setWsState('connected');
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as {
            type: string;
            agent_connected?: boolean;
            output?: string;
            occurred_at?: string;
            session_id?: string | null;
            history?: Array<{ output: string; occurred_at: string; session_id?: string | null }>;
            sessions?: DevelopmentSession[];
          };

          if (msg.type === 'init') {
            setAgentConnected(Boolean(msg.agent_connected));
            if (Array.isArray(msg.sessions) && msg.sessions.length > 0) {
              setSessions(msg.sessions);
            }
            if (msg.history && msg.history.length > 0) {
              appendEntries(
                msg.history.map((h) => ({
                  output: h.output,
                  occurred_at: h.occurred_at,
                  session_id: h.session_id ?? null,
                })),
              );
            }
          } else if (msg.type === 'output' && typeof msg.output === 'string') {
            appendEntries([
              {
                output: msg.output,
                occurred_at: msg.occurred_at || new Date().toISOString(),
                session_id: msg.session_id ?? null,
              },
            ]);
          } else if (msg.type === 'restricted') {
            setWsState('disabled');
          }
        } catch {
          // Ignore malformed packet
        }
      };

      ws.onclose = () => {
        if (closedByEffect) return;
        setWsState('disconnected');
        attempt += 1;
        const delay = Math.min(10000, 1000 * Math.pow(2, Math.min(attempt, 3)));
        retryTimer = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      closedByEffect = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      ws?.close();
    };
  }, [project.slug, project.terminal_public, authToken, appendEntries]);

  // Fallback polling ketika WebSocket tidak aktif (mis. di Vercel tanpa WS proxy)
  useEffect(() => {
    if ((!project.terminal_public && !authToken) || wsState === 'connected') {
      setPollingHealthy(false);
      return;
    }

    let cancelled = false;

    const pollLogs = async () => {
      try {
        const res = await fetch(
          `/api/projects/${encodeURIComponent(project.slug)}/events?limit=100&_t=${Date.now()}`,
          {
            cache: 'no-store',
            headers: authToken
              ? { Authorization: `Bearer ${authToken}`, 'Cache-Control': 'no-cache' }
              : { 'Cache-Control': 'no-cache' },
          },
        );
        if (!res.ok || cancelled) {
          if (!cancelled) setPollingHealthy(false);
          return;
        }
        setPollingHealthy(true);

        const data = (await res.json()) as {
          events?: Array<{
            event_type?: string;
            message?: string;
            output?: string;
            occurred_at?: string;
            created_at?: string;
            metadata?: { session_id?: string | null; preview?: string | null };
          }>;
        };

        const rows = Array.isArray(data.events) ? data.events : [];
        const terminalRows = rows
          .filter((r) => !r.event_type || r.event_type === 'terminal_output')
          .reverse()
          .map((r) => {
            const base = r.output ?? r.message ?? '';
            const preview =
              typeof r.metadata?.preview === 'string' && r.metadata.preview.trim()
                ? `\n${r.metadata.preview.trimEnd()}`
                : '';
            return {
              output: `${base}${preview}`,
              occurred_at: r.occurred_at || r.created_at || new Date().toISOString(),
              session_id: r.metadata?.session_id ?? null,
            };
          });

        if (!cancelled && terminalRows.length > 0) {
          appendEntries(terminalRows);
        }
      } catch {
        if (!cancelled) setPollingHealthy(false);
      }
    };

    pollLogs();
    const timer = window.setInterval(pollLogs, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [project.slug, project.terminal_public, authToken, wsState, appendEntries]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [] as Array<{ lineIdx: number; colIdx: number; len: number; text: string }>;
    const matches: Array<{ lineIdx: number; colIdx: number; len: number; text: string }> = [];
    renderedLineTextsRef.current.forEach((lineText, lineIdx) => {
      const colIdx = lineText.toLowerCase().indexOf(q);
      if (colIdx >= 0) {
        matches.push({ lineIdx, colIdx, len: q.length, text: lineText });
      }
    });
    return matches;
  }, [searchQuery, entryVersion, selectedSessionId]);

  const jumpToMatch = useCallback(
    (idx: number) => {
      if (searchMatches.length === 0 || !termRef.current) return;
      const safeIdx = ((idx % searchMatches.length) + searchMatches.length) % searchMatches.length;
      setActiveMatchIdx(safeIdx);
      const target = searchMatches[safeIdx];
      termRef.current.scrollToLine(Math.max(0, target.lineIdx - 3));
      termRef.current.select(target.colIdx, target.lineIdx, target.len);
    },
    [searchMatches],
  );

  useEffect(() => {
    setActiveMatchIdx(0);
    if (searchMatches.length > 0 && termRef.current && searchQuery.trim()) {
      const first = searchMatches[0];
      termRef.current.scrollToLine(Math.max(0, first.lineIdx - 3));
      termRef.current.select(first.colIdx, first.lineIdx, first.len);
    }
  }, [searchQuery, searchMatches.length]);

  const displayedSession =
    selectedSessionId === 'all'
      ? statusInfo.activeSession ?? sessions[0] ?? null
      : sessions.find((s) => s.id === selectedSessionId) ?? statusInfo.activeSession ?? null;

  const repoLabel = project.repository_full_name || project.slug;
  const branchLabel = displayedSession?.branch || project.default_branch || 'main';

  const hasRecentOutput = useMemo(() => {
    if (!lastChunkAt) return false;
    const ts = Date.parse(lastChunkAt);
    if (Number.isNaN(ts)) return false;
    return Date.now() - ts <= POLL_ACTIVE_WINDOW_MS;
  }, [lastChunkAt, entryVersion]);

  const isWsLive = wsState === 'connected';
  const isPollingFallback =
    wsState !== 'disabled' && !isWsLive && (pollingHealthy || Boolean(statusInfo.activeSession));

  const streamTone: 'green' | 'blue' | 'gray' = isWsLive
    ? agentConnected
      ? 'green'
      : 'blue'
    : isPollingFallback
      ? hasRecentOutput || Boolean(statusInfo.activeSession)
        ? 'green'
        : 'blue'
      : 'gray';

  const streamLabel = isWsLive
    ? agentConnected
      ? 'Stream connected · Agent active'
      : 'Stream connected · Waiting for output'
    : wsState === 'disabled'
      ? 'Public stream disabled'
      : isPollingFallback
        ? hasRecentOutput
          ? 'Polling active · Agent streaming'
          : 'Polling active · Live feed'
        : wsState === 'reconnecting'
          ? 'Reconnecting (polling fallback)...'
          : 'Disconnected (polling fallback)';

  const isActiveLiveBorder = (isWsLive && agentConnected) || (isPollingFallback && hasRecentOutput);

  return (
    <section
      className={
        expanded
          ? 'fixed inset-4 z-50 flex flex-col rounded-none border border-accent/50 bg-bg-raised overflow-hidden'
          : `rounded-none border bg-bg-raised overflow-hidden ${
              isActiveLiveBorder ? 'border-accent/50' : 'border-line'
            }`
      }
    >
      {/* Terminal Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-bg-sunken px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <TerminalIcon className="h-4 w-4 text-accent-ink shrink-0" />
          <span className="font-mono text-xs font-semibold tracking-wider text-ink-strong whitespace-nowrap">
            TERMINAL STREAM
          </span>
          <span className="font-mono text-[11px] text-muted border-l border-line pl-3 whitespace-nowrap">
            Live Feed · Read-Only
          </span>
          <LedIndicator
            tone={streamTone}
            label={streamLabel}
            pulse={isActiveLiveBorder}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {sessions.length > 0 && (
            <select
              value={selectedSessionId}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              aria-label="Select terminal session"
              className="rounded-none border border-line-strong bg-bg-sunken px-2.5 py-1 font-mono text-[11px] text-ink-strong focus:border-accent focus:outline-none max-w-[210px]"
            >
              <option value="all">All sessions ({sessions.length})</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.agent_name} · {s.branch} ({s.status})
                </option>
              ))}
            </select>
          )}

          {(project.terminal_public || authToken) && (
            <>
              <button
                type="button"
                onClick={() => setSearchOpen((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-none border px-2.5 py-1 font-mono text-[11px] transition-colors cursor-pointer ${
                  searchOpen
                    ? 'border-accent/50 bg-accent-bg text-accent-ink'
                    : 'border-line-strong bg-bg-raised text-muted hover:text-ink-strong hover:bg-bg-sunken'
                }`}
              >
                <Search className="h-3 w-3" />
                <span>Search</span>
              </button>

              <button
                type="button"
                onClick={() => setAutoScroll((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-none border px-2.5 py-1 font-mono text-[11px] transition-colors cursor-pointer ${
                  autoScroll
                    ? 'border-accent/50 bg-bg-raised text-accent-ink'
                    : 'border-line-strong bg-bg-raised text-muted hover:text-ink-strong'
                }`}
              >
                <ArrowDownToLine className="h-3 w-3" />
                <span>Auto-scroll</span>
              </button>

              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="inline-flex items-center gap-1 rounded-none border border-line-strong bg-bg-raised px-2.5 py-1 font-mono text-[11px] text-ink-strong hover:border-accent/50 hover:bg-bg-sunken transition-colors cursor-pointer"
              >
                {paused ? (
                  <>
                    <Play className="h-3 w-3 text-accent-ink" />
                    <span>Resume</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-3 w-3 text-muted" />
                    <span>Pause</span>
                  </>
                )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-label={expanded ? 'Exit fullscreen terminal' : 'Expand terminal'}
            className="inline-flex items-center gap-1 rounded-none border border-line-strong bg-bg-raised px-2.5 py-1 font-mono text-[11px] text-ink-strong hover:border-accent/50 hover:bg-bg-sunken transition-colors cursor-pointer"
          >
            {expanded ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{expanded ? 'Collapse' : 'Fullscreen'}</span>
          </button>
        </div>
      </div>

      {/* Optional Terminal Search Bar */}
      {searchOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-bg-sunken px-4 py-2">
          <Search className="h-3.5 w-3.5 text-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                jumpToMatch(e.shiftKey ? activeMatchIdx - 1 : activeMatchIdx + 1);
              }
            }}
            placeholder="Search terminal output buffer..."
            autoFocus
            className="flex-1 min-w-[180px] bg-transparent font-mono text-xs text-ink-strong placeholder:text-faint focus:outline-none"
          />
          <span className="font-mono text-[11px] text-muted tabular-nums">
            {searchQuery.trim()
              ? searchMatches.length > 0
                ? `${activeMatchIdx + 1} / ${searchMatches.length} matches`
                : '0 matches'
              : 'Type to search'}
          </span>
          <button
            type="button"
            disabled={searchMatches.length === 0}
            onClick={() => jumpToMatch(activeMatchIdx - 1)}
            aria-label="Previous match"
            className="rounded-none border border-line-strong p-1 text-muted hover:text-ink-strong disabled:opacity-40 cursor-pointer"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={searchMatches.length === 0}
            onClick={() => jumpToMatch(activeMatchIdx + 1)}
            aria-label="Next match"
            className="rounded-none border border-line-strong p-1 text-muted hover:text-ink-strong disabled:opacity-40 cursor-pointer"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
              termRef.current?.clearSelection();
            }}
            aria-label="Close terminal search"
            className="rounded-none p-1 text-muted hover:text-ink-strong cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Session Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 border-b border-line bg-bg-raised px-4 py-2 text-[11px] font-mono text-muted">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
          <span>
            Agent:{' '}
            <strong className="font-normal text-ink-strong">
              {displayedSession?.agent_name || project.current_agent || 'None'}
            </strong>
          </span>
          <span>
            Branch: <strong className="font-normal text-ink-strong">{branchLabel}</strong>
          </span>
          {displayedSession?.cwd && (
            <span className="inline-flex items-center gap-1">
              <FolderGit2 className="h-3 w-3" />
              <strong className="font-normal text-ink-strong">{displayedSession.cwd}</strong>
            </span>
          )}
          <span className="truncate max-w-[340px]">
            Task:{' '}
            <strong className="font-normal text-ink-strong">
              {displayedSession?.task_description || repoLabel}
            </strong>
          </span>
          {displayedSession && (
            <span className="tabular-nums">
              Session ID: {displayedSession.id.slice(0, 8)}
            </span>
          )}
        </div>
        <div className="tabular-nums shrink-0">
          {lastChunkAt ? `Last updated ${formatTimestamp(lastChunkAt)}` : 'No output received yet'}
        </div>
      </div>

      {/* Terminal Body */}
      <div
        className={`relative bg-[#060607] bg-scanlines p-3 ${
          expanded ? 'flex-1 min-h-0' : 'h-[420px]'
        }`}
      >
        {!project.terminal_public && !authToken ? (
          <div className="flex h-full flex-col items-center justify-center text-center px-6">
            <TerminalIcon className="h-7 w-7 text-[#f2f1ee]/55 mb-3" />
            <p className="text-sm font-medium text-[#f2f1ee]">
              Terminal streaming is not connected.
            </p>
            <p className="mt-1 text-xs text-[#f2f1ee]/60 max-w-md">
              Public terminal visibility is currently disabled for this repository.
            </p>
          </div>
        ) : (
          <>
            <div ref={containerRef} className="h-full w-full overflow-x-auto" />
            {!hasOutput && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                <TerminalIcon className="h-7 w-7 text-[#f2f1ee]/45 mb-3" />
                <p className="text-sm font-medium text-[#f2f1ee]">
                  {agentConnected
                    ? 'Connected — waiting for output'
                    : 'No active terminal stream'}
                </p>
                <p className="mt-1 font-mono text-xs text-[#f2f1ee]/60 max-w-md">
                  {wsState === 'connected'
                    ? 'This panel is display-only. Live stdout/stderr will appear here automatically once the server agent emits output.'
                    : wsState === 'reconnecting'
                      ? 'Reconnecting to the read-only terminal stream (polling fallback active)...'
                      : 'Waiting for the backend terminal stream (polling fallback active)...'}
                </p>
                {lastChunkAt && (
                  <p className="mt-2 font-mono text-[11px] text-[#f2f1ee]/45 tabular-nums">
                    Last updated {formatTimestamp(lastChunkAt)}
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
