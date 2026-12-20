/**
 * BUILDLOG Terminal Capture Agent
 * Usage:
 *   BUILDLOG_URL=https://your-app.run.app \
 *   BUILDLOG_SLUG=my-project \
 *   BUILDLOG_API_KEY=bl_live_... \
 *   npx tsx scripts/terminal-agent.ts -- npm run build
 */
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';

const baseUrl = (process.env['BUILDLOG_URL'] || 'http://localhost:3000').replace(/\/+$/, '');
const slug = process.env['BUILDLOG_SLUG'] || '';
const apiKey = process.env['BUILDLOG_API_KEY'] || '';
const agentName = process.env['BUILDLOG_AGENT'] || 'Terminal Agent';
const branch = process.env['BUILDLOG_BRANCH'] || 'main';

const sepIdx = process.argv.indexOf('--');
const cmdArgs = sepIdx >= 0 ? process.argv.slice(sepIdx + 1) : [];

if (!slug || !apiKey || cmdArgs.length === 0) {
  console.error(
    'Usage: BUILDLOG_URL=... BUILDLOG_SLUG=... BUILDLOG_API_KEY=... npx tsx scripts/terminal-agent.ts -- <command> [args...]',
  );
  process.exit(1);
}

const wsUrl =
  baseUrl.replace(/^http/i, 'ws') +
  `/ws/terminal?slug=${encodeURIComponent(slug)}&mode=ingest&agent=${encodeURIComponent(agentName)}&branch=${encodeURIComponent(branch)}`;

const ws = new WebSocket(wsUrl, {
  headers: { Authorization: `Bearer ${apiKey}` },
});

ws.on('open', () => {
  const [cmd, ...args] = cmdArgs;
  const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });

  const sendChunk = (chunk: Buffer) => {
    const text = chunk.toString('utf8');
    process.stdout.write(text);
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'output', output: text }));
    }
  };

  child.stdout.on('data', sendChunk);
  child.stderr.on('data', sendChunk);

  const hb = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'heartbeat' }));
    }
  }, 20000);

  child.on('close', (code) => {
    clearInterval(hb);
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'output', output: `\r\nProcess exited with code ${code ?? 0}\r\n` }));
      setTimeout(() => ws.close(), 250);
    }
    process.exit(code ?? 0);
  });
});

ws.on('error', (err) => {
  console.error('BUILDLOG terminal stream error:', err.message);
  process.exit(1);
});
