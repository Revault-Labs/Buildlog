import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { setupTerminalWebSocketServer } from './server/realtime.ts';
import { app } from './server/app.ts';

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  const httpServer = http.createServer(app);
  setupTerminalWebSocketServer(httpServer);

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env['DISABLE_HMR'] === 'true' ? false : { server: httpServer, path: '/__vite_hmr' },
        ws: { server: httpServer, path: '/__vite_hmr' },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`BUILDLOG server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
