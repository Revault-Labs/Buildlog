import type { Request, Response } from 'express';
import { getPlatformHealth } from '../server/config.ts';

function requestPaths(req: Request): string[] {
  const paths = [req.url, req.headers['x-original-url'], req.headers['x-forwarded-uri']];
  return paths.flatMap((value) => (Array.isArray(value) ? value : value ? [value] : []));
}

function isHealthRequest(req: Request): boolean {
  if (new URLSearchParams((req.url || '').split('?')[1] || '').get('__health') === '1') {
    return true;
  }
  return requestPaths(req).some((url) => {
    const path = url.split('?')[0];
    return path === '/api/health' || path === '/health';
  });
}

export default async function handler(req: Request, res: Response): Promise<void> {
  if (isHealthRequest(req)) {
    res.status(200).json(getPlatformHealth());
    return;
  }

  try {
    const { app } = await import('../server/app.ts');
    app(req, res);
  } catch (error) {
    console.error('[api] Failed to initialize Express application', error);
    if (res.headersSent) {
      res.end();
      return;
    }
    res.status(500).json({ error: 'API initialization failed.' });
  }
}
