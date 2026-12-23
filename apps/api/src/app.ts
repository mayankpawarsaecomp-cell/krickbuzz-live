import express from 'express';
import cors from 'cors';
import { healthRouter } from './routes/health.js';

export function createApp() {
  const app = express();

  // Allow the Vite dev server (and later the deployed frontend) to call us.
  app.use(cors());
  app.use(express.json());

  app.use('/api/health', healthRouter);

  // JSON 404 so the frontend always receives parseable responses.
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Central error handler: keep responses consistent and never leak stack traces.
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    },
  );

  return app;
}
