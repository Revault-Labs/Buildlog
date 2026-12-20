import http from 'node:http';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type Request } from 'express';
import { createServer as createViteServer } from 'vite';
import { setupTerminalWebSocketServer } from './server/realtime.ts';
import { adminRouter } from './server/routes/adminRoutes.ts';
import { githubAuthRouter, githubWebhookRouter } from './server/routes/githubRoutes.ts';
import { ingestionRouter } from './server/routes/ingestionRoutes.ts';
import { publicRouter } from './server/routes/publicRoutes.ts';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    express.json({
      limit: '6mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );
  app.use(cookieParser());

  // Mount API, OAuth, and Webhook routes
  app.use(githubAuthRouter);
  app.use('/api/webhooks', githubWebhookRouter);
  app.use('/api/v1', ingestionRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', publicRouter);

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
