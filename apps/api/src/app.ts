import express from 'express';
import cors from 'cors';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { prisma } from './lib/prisma.js';
import { requireAuth } from './middleware/auth.js';

const chatRateLimits = new Map<string, number[]>();

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);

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


  app.post('/api/matches/:id/predictions', requireAuth, async (req, res) => {
    const { innings, over, bucket } = req.body ?? {};

    if (
      !Number.isInteger(innings) ||
      !Number.isInteger(over) ||
      !['0-5', '6-10', '11+'].includes(bucket)
    ) {
      return res.status(400).json({
        error: 'Provide a valid innings, over, and bucket',
      });
    }

    try {
      const prediction = await prisma.$transaction(async (tx) => {
        const currentInnings = await tx.innings.findUnique({
          where: {
            matchId_inningsNumber: {
              matchId: req.params.id,
              inningsNumber: innings,
            },
          },
        });

        if (!currentInnings || currentInnings.legalBalls >= 120 ||
            currentInnings.wickets >= 10) {
          throw new Error('INNINGS_NOT_AVAILABLE');
        }

        const nextOver =
          Math.floor(currentInnings.legalBalls / 6) + 1 +
          (currentInnings.legalBalls % 6 === 0 ? 0 : 1);

        if (over !== nextOver) {
          throw new Error('OVER_ALREADY_STARTED_OR_NOT_NEXT');
        }

        return tx.prediction.create({
          data: {
            userId: req.user!.id,
            matchId: req.params.id,
            inningsId: currentInnings.id,
            over,
            bucket,
            runs: 0,
          },
        });
      }, { isolationLevel: 'Serializable' });

      return res.status(201).json({ prediction });
    } catch (error) {
      const code = (error as { code?: string }).code;

      if (
        code === 'P2002' ||
        code === 'P2034' ||
        (error instanceof Error &&
          error.message === 'OVER_ALREADY_STARTED_OR_NOT_NEXT')
      ) {
        return res.status(409).json({
          error: 'Predictions are closed for this over',
        });
      }

      if (error instanceof Error &&
          error.message === 'INNINGS_NOT_AVAILABLE') {
        return res.status(400).json({ error: 'Innings is not available' });
      }

      console.error('Prediction failed:', error);
      return res.status(500).json({ error: 'Could not submit prediction' });
    }
  });



  app.post('/api/matches/:id/chat', requireAuth, async (req, res) => {
    const text = req.body?.text;

    if (typeof text !== 'string' || text.trim().length < 1 || text.trim().length > 500) {
      return res.status(400).json({ error: 'Message must be 1–500 characters' });
    }

    const userId = req.user!.id;
    const now = Date.now();
    const recent = (chatRateLimits.get(userId) ?? [])
      .filter((timestamp) => now - timestamp < 10_000);

    if (recent.length >= 5) {
      chatRateLimits.set(userId, recent);
      return res.status(429).json({ error: 'Chat rate limit exceeded. Try again shortly.' });
    }

    try {
      const message = await prisma.chatMessage.create({
        data: {
          userId,
          matchId: req.params.id,
          text: text.trim(),
        },
        include: {
          user: { select: { id: true, name: true } },
        },
      });

      recent.push(now);
      chatRateLimits.set(userId, recent);

      return res.status(201).json({ message });
    } catch (error) {
      console.error('Chat message failed:', error);
      return res.status(500).json({ error: 'Could not send chat message' });
    }
  });

  app.get('/api/matches/:id/chat', async (req, res) => {
    try {
      const messages = await prisma.chatMessage.findMany({
        where: { matchId: req.params.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          user: { select: { id: true, name: true } },
        },
      });

      return res.json({ messages: messages.reverse() });
    } catch (error) {
      console.error('Chat history failed:', error);
      return res.status(500).json({ error: 'Could not load chat messages' });
    }
  });

  app.get('/api/matches/:id/leaderboard', async (req, res) => {
    try {
      const predictions = await prisma.prediction.findMany({
        where: { matchId: req.params.id },
        include: {
          user: { select: { id: true, name: true } },
        },
      });

      const totals = new Map<string, {
        userId: string;
        name: string;
        points: number;
      }>();

      for (const prediction of predictions) {
        const current = totals.get(prediction.userId) ?? {
          userId: prediction.userId,
          name: prediction.user.name,
          points: 0,
        };

        current.points += prediction.runs;
        totals.set(prediction.userId, current);
      }

      const leaderboard = Array.from(totals.values())
        .sort((a, b) => b.points - a.points)
        .map((entry, index) => ({
          rank: index + 1,
          ...entry,
        }));

      return res.json({ leaderboard });
    } catch (error) {
      console.error('Leaderboard failed:', error);
      return res.status(500).json({ error: 'Could not load leaderboard' });
    }
  });

  app.post('/api/matches/:id/ask', async (req, res) => {
    try {
      const { question } = req.body ?? {};

      if (typeof question !== 'string' ||
          question.trim().length < 3 ||
          question.trim().length > 300) {
        return res.status(400).json({
          error: 'Enter a question between 3 and 300 characters',
        });
      }

      const match = await prisma.match.findUnique({
        where: { id: req.params.id },
        include: {
          innings: {
            orderBy: { inningsNumber: 'desc' },
            take: 1,
          },
        },
      });

      if (!match || match.innings.length === 0) {
        return res.status(404).json({ error: 'Match data not found' });
      }

      const innings = match.innings[0];
      const overs = Math.floor(innings.legalBalls / 6) +
        '.' + (innings.legalBalls % 6);

      const q = question.toLowerCase();
      let answer: string;

      if (q.includes('last over') || q.includes('last six') ||
          q.includes('last over summary')) {
        const lastOverNumber = Math.max(0, Math.floor(
          Math.max(innings.legalBalls - 1, 0) / 6
        ));

        const balls = await prisma.ball.findMany({
          where: {
            inningsId: innings.id,
            overNumber: lastOverNumber,
          },
          orderBy: { ballNumber: 'asc' },
        });

        if (balls.length === 0) {
          answer = 'There are no deliveries recorded in the current innings yet.';
        } else {
          const runs = balls.reduce((sum, ball) => sum + ball.runs, 0);
          const wickets = balls.reduce((sum, ball) => sum + ball.wickets, 0);
          answer = `Over ${lastOverNumber + 1}: ${runs} runs and ${wickets} wickets across ${balls.length} recorded deliveries.`;
        }
      } else if (
        q.includes('score') || q.includes('run') ||
        q.includes('wicket') || q.includes('over') ||
        q.includes('innings') || q.includes('how many')
      ) {
        answer = `Current match data: Innings ${innings.inningsNumber}, ${innings.runs}/${innings.wickets} after ${overs} overs.`;
      } else {
        answer = 'I can currently answer questions about the score, runs, wickets, overs, and the last over using recorded match data. I do not have enough verified data to answer that question.';
      }

      return res.json({ answer });
    } catch (error) {
      console.error('Ask the Match failed:', error);
      return res.status(500).json({ error: 'Could not answer the question' });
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
