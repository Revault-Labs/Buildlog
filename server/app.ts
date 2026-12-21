import cookieParser from 'cookie-parser';
import express, { type Request } from 'express';
import { adminRouter } from './routes/adminRoutes.ts';
import { githubAuthRouter, githubWebhookRouter } from './routes/githubRoutes.ts';
import { ingestionRouter } from './routes/ingestionRoutes.ts';
import { publicRouter } from './routes/publicRoutes.ts';

export const app = express();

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

app.use(githubAuthRouter);
app.use('/api/webhooks', githubWebhookRouter);
app.use('/api/v1', ingestionRouter);
app.use('/api/admin', adminRouter);
app.use('/api', publicRouter);
