import 'dotenv/config';

import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import { createApp } from './app.js';
import { sendWicketNotifications } from './routes/push.js';
import { prisma } from './lib/prisma.js';
import { loadPlayerScorecard } from './lib/player-scorecard.js';
import { requireAuth, requireAdmin } from './middleware/auth.js';
import { generateFallbackCommentary } from './lib/commentary.js';
import {
  calculateDelivery,
  calculatePredictionPoints,
  isOverComplete,
} from './lib/cricket.js';

const PORT = Number(process.env.PORT ?? 4000);

const app = createApp();

app.post('/api/matches/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
  if (req.params.id !== 'demo') {
    return res.status(404).json({ error: 'Match not found' });
  }

  const result = await generateBall();

  if (!result || result.status === 'busy') {
    return res.status(409).json({ error: 'A ball is already being generated' });
  }

  if (result.status === 'failed') {
    return res.status(500).json({ error: 'Could not generate a ball' });
  }

  return res.status(201).json({ status: 'ok', message: 'Ball generated successfully' });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

const server = createServer(app);
const wss = new WebSocketServer({ noServer: true });

const viewerMatches = new Map<WebSocket, string>();

const allowedWebSocketOrigins = (
  process.env.FRONTEND_ORIGINS ??
  'https://urban-enigma-5vq9qv7rpjrxcvg49-5173.app.github.dev,https://urban-enigma-5vq9qv7rpjrxcvg49-4173.app.github.dev,http://localhost:5173'
).split(',').map((origin) => origin.trim()).filter(Boolean);

server.on('upgrade', (request, socket, head) => {
  try {
    const url = new URL(
      request.url ?? '/',
      `http://${request.headers.host ?? 'localhost'}`,
    );

    const origin = request.headers.origin;
    const matchId = url.searchParams.get('matchId') ?? 'demo';
    const rawSince = url.searchParams.get('since') ?? '-1';
    const since = Number(rawSince);

    if (
      url.pathname !== '/ws' ||
      (origin && !allowedWebSocketOrigins.includes(origin)) ||
      matchId !== 'demo' ||
      !Number.isSafeInteger(since) ||
      since < -1
    ) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (websocket) => {
      wss.emit('connection', websocket, request);
    });
  } catch {
    socket.destroy();
  }
});

const replayingSockets = new Set<WebSocket>();
const pendingMessages = new Map<WebSocket, string[]>();

wss.on('connection', async (websocket, request) => {
  const url = new URL(
    request.url ?? '/',
    `http://${request.headers.host ?? 'localhost'}`,
  );

  const matchId = url.searchParams.get('matchId') ?? 'demo';
  const requestedSince = Number(url.searchParams.get('since') ?? -1);
  const since = Number.isInteger(requestedSince) && requestedSince >= -1
    ? requestedSince
    : -1;

  viewerMatches.set(websocket, matchId);
  replayingSockets.add(websocket);
  pendingMessages.set(websocket, []);

  websocket.send(JSON.stringify({ type: 'connected', matchId }));

  try {
    const missedBalls = await prisma.ball.findMany({
      where: { matchId, seq: { gt: since } },
      orderBy: { seq: 'asc' },
      include: {
        innings: {
          select: {
            inningsNumber: true,
            runs: true,
            wickets: true,
            legalBalls: true,
          },
        },
      },
    });

    const replayScores = new Map<
      string,
      { runs: number; wickets: number; legalBalls: number }
    >();

    const inningsIds = [...new Set(missedBalls.map((ball) => ball.inningsId))];

    // Reconstruct each innings' score immediately before the replay starts.
    if (since >= 0 && inningsIds.length > 0) {
      const previousBalls = await prisma.ball.findMany({
        where: {
          matchId,
          inningsId: { in: inningsIds },
          seq: { lte: since },
        },
        orderBy: { seq: 'asc' },
        select: {
          inningsId: true,
          runs: true,
          wickets: true,
          extras: true,
        },
      });

      for (const ball of previousBalls) {
        const score = replayScores.get(ball.inningsId) ?? {
          runs: 0,
          wickets: 0,
          legalBalls: 0,
        };

        score.runs += ball.runs +
          (ball.extras === 'wide' || ball.extras === 'noball' ? 1 : 0);
        score.wickets += ball.wickets;

        if (ball.extras !== 'wide' && ball.extras !== 'noball') {
          score.legalBalls += 1;
        }

        replayScores.set(ball.inningsId, score);
      }
    }

    let lastSentSeq = since;

    for (const ball of missedBalls) {
      if (websocket.readyState !== WebSocket.OPEN) break;

      const score = replayScores.get(ball.inningsId) ?? {
        runs: 0,
        wickets: 0,
        legalBalls: 0,
      };

      score.runs += ball.runs +
        (ball.extras === 'wide' || ball.extras === 'noball' ? 1 : 0);
      score.wickets += ball.wickets;

      if (ball.extras !== 'wide' && ball.extras !== 'noball') {
        score.legalBalls += 1;
      }

      replayScores.set(ball.inningsId, score);

      websocket.send(JSON.stringify({
        type: 'ball',
        seq: ball.seq,
        matchId,
        ball: {
          seq: ball.seq,
          innings: ball.innings.inningsNumber,
          overNumber: ball.overNumber,
          ballNumber: ball.ballNumber,
          runs: ball.runs,
          wickets: ball.wickets,
          extras: ball.extras,
          commentary: ball.commentary,
          createdAt: ball.createdAt.toISOString(),
        },
        score: {
          runs: score.runs,
          wickets: score.wickets,
          legalBalls: score.legalBalls,
          overs: `${Math.floor(score.legalBalls / 6)}.${score.legalBalls % 6}`,
        },
      }));

      lastSentSeq = ball.seq;
    }

    try {
      const scorecard = await loadPlayerScorecard(prisma, matchId);
      if (scorecard && websocket.readyState === WebSocket.OPEN) {
        websocket.send(JSON.stringify({ type: 'scorecard', scorecard }));
      }
    } catch (error) {
      console.error('Could not load player scorecard:', error);
    }

    const queued = (pendingMessages.get(websocket) ?? [])
      .map((message) => JSON.parse(message) as {
        type: string;
        ball: { seq: number };
      })
      .filter((message) =>
        message.type === 'commentary' || message.ball.seq > lastSentSeq
      )
      .sort((a, b) => a.ball.seq - b.ball.seq);

    for (const message of queued) {
      if (websocket.readyState !== WebSocket.OPEN) break;
      websocket.send(JSON.stringify(message));
    }
  } catch (error) {
    console.error('Could not replay missed balls:', error);
  } finally {
    replayingSockets.delete(websocket);
    pendingMessages.delete(websocket);
  }

  console.log(`Viewer connected to match: ${matchId}, replay from seq ${since}`);

  websocket.on('close', () => {
    viewerMatches.delete(websocket);
    replayingSockets.delete(websocket);
    pendingMessages.delete(websocket);
  });
});

const engineOwnerId = randomUUID();
const ENGINE_LEASE_ID = 'demo-scoring';
let engineLeader = false;

async function refreshEngineLease() {
  try {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "EngineLease" ("id", "owner", "expiresAt", "updatedAt")
      VALUES (
        ${ENGINE_LEASE_ID},
        ${engineOwnerId},
        NOW() + INTERVAL '15 seconds',
        NOW()
      )
      ON CONFLICT ("id") DO UPDATE
      SET
        "owner" = EXCLUDED."owner",
        "expiresAt" = EXCLUDED."expiresAt",
        "updatedAt" = NOW()
      WHERE "EngineLease"."expiresAt" <= NOW()
         OR "EngineLease"."owner" = EXCLUDED."owner"
      RETURNING "id"
    `;

    const wasLeader = engineLeader;
    engineLeader = rows.length > 0;

    if (engineLeader && !wasLeader) {
      console.log('This API instance acquired scoring leadership.');
      void generatePendingCommentary();
    }

    if (!engineLeader && wasLeader) {
      console.warn('Scoring leadership lost. Stopping background generation.');
    }
  } catch (error) {
    engineLeader = false;
    console.error('Could not renew scoring lease:', error);
  }
}

let generatingBall = false;

async function generateBall() {
  if (generatingBall) return { status: 'busy' as const };
  generatingBall = true;

  try {
    const possibleRuns = [0, 0, 1, 1, 2, 3, 4, 6];
    const extraRoll = Math.random();
    const extras =
      extraRoll < 0.04 ? 'wide' :
      extraRoll < 0.07 ? 'noball' :
      null;

    const isWicket = !extras && Math.random() < 0.08;
    const runs = isWicket || extras === 'wide'
      ? 0
      : possibleRuns[Math.floor(Math.random() * possibleRuns.length)];
    const wickets = isWicket ? 1 : 0;
    const delivery = calculateDelivery(runs, extras);
    const totalRuns = delivery.totalRuns;
    const legalBallIncrement = delivery.legalBalls;

    // Save the delivery and score together in one database transaction.
    const result = await prisma.$transaction(async (tx) => {
      const lease = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "EngineLease"
        WHERE "id" = ${ENGINE_LEASE_ID}
          AND "owner" = ${engineOwnerId}
          AND "expiresAt" > NOW()
        FOR UPDATE
      `;

      if (lease.length === 0) {
        throw new Error('Scoring lease lost before delivery creation.');
      }

      const match = await tx.match.update({
        where: { id: 'demo' },
        data: { lastBallSeq: { increment: 1 } },
      });

      let innings = await tx.innings.findFirst({
        where: { matchId: 'demo' },
        orderBy: { inningsNumber: 'desc' },
      });

      if (!innings) {
        throw new Error('Demo innings not found. Run the database seed first.');
      }

      // Use the same row lock as prediction submissions. This makes
      // delivery creation and prediction locking mutually exclusive.
      const lockedInnings = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "Innings"
        WHERE "id" = ${innings.id}
        FOR UPDATE
      `;

      if (lockedInnings.length === 0) {
        throw new Error('Could not lock the active innings.');
      }

      innings = await tx.innings.findUnique({
        where: { id: innings.id },
      });

      if (!innings) {
        throw new Error('Active innings disappeared during delivery creation.');
      }

      if (innings.legalBalls >= 120 || innings.wickets >= 10) {
        innings = await tx.innings.create({
          data: {
            matchId: 'demo',
            inningsNumber: innings.inningsNumber + 1,
          },
        });
        console.log(`Starting demo innings ${innings.inningsNumber}`);
      }

      const ballNumber = (innings.legalBalls % 6) + 1;
      const overNumber = Math.floor(innings.legalBalls / 6) + 1;

      const ball = await tx.ball.create({
        data: {
          matchId: 'demo',
          inningsId: innings.id,
          seq: match.lastBallSeq,
          overNumber,
          ballNumber,
          runs,
          wickets,
          extras,
          commentary: null,
          playerTracked: true,
        },
      });

      const updatedInnings = await tx.innings.update({
        where: { id: innings.id },
        data: {
          runs: { increment: totalRuns },
          wickets: { increment: wickets },
          legalBalls: { increment: legalBallIncrement },
        },
      });

      const overFinished =
        (legalBallIncrement > 0 && isOverComplete(updatedInnings.legalBalls)) ||
        updatedInnings.wickets >= 10 ||
        updatedInnings.legalBalls >= 120;

      if (overFinished) {
        const overBalls = await tx.ball.findMany({
          where: { inningsId: innings.id, overNumber },
          select: { runs: true, extras: true },
        });

        const actualRuns = overBalls.reduce(
          (total, delivery) =>
            total + delivery.runs +
            (delivery.extras === 'wide' || delivery.extras === 'noball' ? 1 : 0),
          0,
        );
        const actualBucket = actualRuns <= 5 ? 0 : actualRuns <= 10 ? 1 : 2;
        const bucketOrder = ['0-5', '6-10', '11+'];

        const predictions = await tx.prediction.findMany({
          where: { inningsId: innings.id, over: overNumber },
        });

        for (const prediction of predictions) {
          const predictedBucket = bucketOrder.indexOf(prediction.bucket);
          const points = calculatePredictionPoints(
            predictedBucket,
            actualBucket,
          );

          await tx.prediction.update({
            where: { id: prediction.id },
            data: { runs: points },
          });
        }
      }

      const scorecard = await loadPlayerScorecard(tx, 'demo');
      return { ball, innings: updatedInnings, overNumber, ballNumber, scorecard };
    });

    // Send background notifications only after a wicket is committed.
    if (result.ball.wickets > 0) {
      void sendWicketNotifications(
        result.innings.inningsNumber,
        result.innings.runs,
        result.innings.wickets,
        result.overNumber,
        result.ballNumber,
      ).catch((error) => {
        console.error('Wicket notification failed:', error);
      });
    }

    // Broadcast only after the database transaction succeeds.
    const message = JSON.stringify({
      type: 'ball',
      seq: result.ball.seq,
      matchId: 'demo',
      ball: {
        seq: result.ball.seq,
        innings: result.innings.inningsNumber,
        overNumber: result.overNumber,
        ballNumber: result.ballNumber,
        runs: result.ball.runs,
        wickets: result.ball.wickets,
        extras: result.ball.extras,
        commentary: result.ball.commentary,
        createdAt: result.ball.createdAt.toISOString(),
      },
      scorecard: result.scorecard,
      score: {
        runs: result.innings.runs,
        wickets: result.innings.wickets,
        legalBalls: result.innings.legalBalls,
        overs: `${Math.floor(result.innings.legalBalls / 6)}.${result.innings.legalBalls % 6}`,
      },
    });

    for (const [websocket, matchId] of viewerMatches) {
      if (matchId === 'demo' && websocket.readyState === WebSocket.OPEN) {
        if (replayingSockets.has(websocket)) {
          pendingMessages.get(websocket)?.push(message);
        } else {
          websocket.send(message);
        }
      }
    }

    console.log(
      `Ball ${result.ball.seq}: ${totalRuns} run(s), ${result.innings.runs}/${result.innings.wickets}`,
    );
    return { status: 'generated' as const };
  } catch (error) {
    console.error('Could not generate or save ball:', error);
    return { status: 'failed' as const };
  } finally {
    generatingBall = false;
  }
}


let commentaryGenerating = false;
let commentaryCooldownUntil = 0;

async function generatePendingCommentary() {
  if (!engineLeader || commentaryGenerating) return;

  commentaryGenerating = true;

  try {
    const pending = await prisma.ball.findMany({
      where: { matchId: 'demo', commentary: null },
      orderBy: { seq: 'asc' },
      take: 50,
      include: { innings: { select: { inningsNumber: true } } },
    });

    if (pending.length === 0) return;

    const generated = new Map<number, string>();
    const apiKey = process.env.GEMINI_API_KEY;

    // Try Gemini only when configured and outside quota cooldown.
    if (apiKey && Date.now() >= commentaryCooldownUntil) {
      try {
        const ai = new GoogleGenAI({ apiKey });

        const deliveries = pending.map((ball) => ({
          seq: ball.seq,
          innings: ball.innings.inningsNumber,
          over: ball.overNumber,
          ball: ball.ballNumber,
          runs: ball.runs,
          wickets: ball.wickets,
          extras: ball.extras,
        }));

        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: [
            'Write exactly one short, accurate cricket commentary line for each delivery.',
            'Use only the supplied facts: innings, over, ball, runs, wickets and extras.',
            'Never invent player names, teams, shots, fielding actions or match situations.',
            'Do not say an over starts or ends unless that fact is explicitly provided.',
            'Describe wickets only when wickets is greater than zero.',
            'Do not describe a boundary unless runs explicitly confirms it.',
            'Keep each line natural, varied and under 160 characters.',
            'Return only a JSON array of objects with numeric seq and commentary string fields.',
            `DELIVERIES: ${JSON.stringify(deliveries)}`,
          ].join('\n\n'),
        });

        const raw = response.text?.trim() ?? '';
        const cleaned = raw
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/, '');

        const results: unknown = JSON.parse(cleaned);

        if (!Array.isArray(results)) {
          throw new Error('Gemini commentary response was not an array.');
        }

        for (const item of results) {
          if (!item || typeof item !== 'object') continue;

          const entry = item as {
            seq?: unknown;
            commentary?: unknown;
          };

          const seq = Number(entry.seq);
          const validBall = pending.find((ball) => ball.seq === seq);

          if (
            !validBall ||
            typeof entry.commentary !== 'string'
          ) continue;

          const commentary = entry.commentary.trim().slice(0, 160);

          if (commentary) generated.set(seq, commentary);
        }

        console.log(`Gemini generated ${generated.size} commentary updates.`);
      } catch (error) {
        const details = error as { status?: number };
        const message = error instanceof Error ? error.message : String(error);

        if (
          details.status === 429 ||
          /RESOURCE_EXHAUSTED|quota exceeded/i.test(message)
        ) {
          const retryMatch = message.match(/"retryDelay"\s*:\s*"(\d+)s"/);
          const retryMs = retryMatch
            ? Number(retryMatch[1]) * 1000 + 30000
            : 60 * 60 * 1000;

          commentaryCooldownUntil = Date.now() + retryMs;

          console.warn(
            `Gemini quota reached. Using local commentary for approximately ${Math.ceil(retryMs / 60000)} minutes.`,
          );
        } else {
          console.warn(
            'Gemini commentary unavailable. Using local fallback.',
            message,
          );
        }
      }
    } else if (!apiKey) {
      console.warn('Gemini API key unavailable. Using local commentary.');
    }

    // Fill missing AI responses using deterministic local commentary.
    let savedCount = 0;
    let fallbackCount = 0;

    for (const ball of pending) {
      let commentary = generated.get(ball.seq);

      if (!commentary) {
        commentary = generateFallbackCommentary({
          runs: ball.runs,
          wickets: ball.wickets,
          extras: ball.extras,
        });

        fallbackCount++;
      }

      const updated = await prisma.$transaction(async (tx) => {
        const lease = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "EngineLease"
          WHERE "id" = ${ENGINE_LEASE_ID}
            AND "owner" = ${engineOwnerId}
            AND "expiresAt" > NOW()
          FOR UPDATE
        `;

        if (lease.length === 0) return { count: 0 };

        return tx.ball.updateMany({
          where: {
            seq: ball.seq,
            matchId: 'demo',
            commentary: null,
          },
          data: { commentary },
        });
      });

      if (updated.count === 0) continue;

      savedCount++;

      const message = JSON.stringify({
        type: 'commentary',
        matchId: 'demo',
        ball: { seq: ball.seq, commentary },
      });

      for (const [websocket, matchId] of viewerMatches) {
        if (matchId !== 'demo' || websocket.readyState !== WebSocket.OPEN) {
          continue;
        }

        if (replayingSockets.has(websocket)) {
          pendingMessages.get(websocket)?.push(message);
        } else {
          websocket.send(message);
        }
      }
    }

    console.log(
      `Commentary saved: ${savedCount} total, ${fallbackCount} fallback generated.`,
    );
  } catch (error) {
    console.error('Could not generate ball commentary:', error);
  } finally {
    commentaryGenerating = false;
  }
}

async function startServer() {
  await prisma.$connect();

  const match = await prisma.match.findUnique({ where: { id: 'demo' } });
  const innings = await prisma.innings.findFirst({
    where: { matchId: 'demo' },
    orderBy: { inningsNumber: 'desc' },
  });

  if (!match || !innings) {
    throw new Error('Demo match not found. Run the database seed first.');
  }

  server.listen(PORT, () => {
    console.log(`Krikbuzz Live API listening on http://localhost:${PORT}`);
    console.log(
      `Demo match loaded: ${innings.runs}/${innings.wickets} after ${innings.legalBalls} legal balls`,
    );
  });

  // Acquire leadership before starting background jobs.
  await refreshEngineLease();

  // Renew leadership every five seconds.
  setInterval(() => {
    void refreshEngineLease();
  }, 5000);

  // Only the current leader generates deliveries.
  setInterval(() => {
    if (engineLeader) void generateBall();
  }, 3000);

  // Only the leader generates and saves commentary.
  setInterval(() => {
    if (engineLeader) void generatePendingCommentary();
  }, 5000);
}

startServer().catch((error) => {
  console.error('Could not start Krikbuzz Live API:', error);
  process.exit(1);
});
