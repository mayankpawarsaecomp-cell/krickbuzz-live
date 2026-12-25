import express from 'express';
import cors from 'cors';
import { healthRouter } from './routes/health.js';
import { prisma } from './lib/prisma.js';

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.use('/api/health', healthRouter);

  app.get('/api/matches', async (_req, res) => {
    try {
      const matches = await prisma.match.findMany({
        orderBy: { createdAt: 'desc' },
      });
      res.json({ matches });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Could not load matches' });
    }
  });

  app.get('/api/matches/:id/balls', async (req, res) => {
    try {
      const hasSince = req.query.since !== undefined;
      const parsedSince = Number(req.query.since);

      const balls = await prisma.ball.findMany({
        where: {
          matchId: req.params.id,
          seq: hasSince
            ? { gt: Number.isFinite(parsedSince) ? parsedSince : 0 }
            : { gte: 0 },
        },
        orderBy: { seq: 'asc' },
        include: { innings: { select: { inningsNumber: true } } },
      });

      res.json({ balls: balls.map((ball) => ({ ...ball, innings: ball.innings.inningsNumber })) });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Could not load balls' });
    }
  });

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
