
import { createServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { createApp } from './app.js';
import { prisma } from './lib/prisma.js';
import { requireAuth, requireAdmin } from './middleware/auth.js';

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

server.on('upgrade', (request, socket, head) => {
  const url = new URL(
    request.url ?? '/',
    `http://${request.headers.host ?? 'localhost'}`,
  );

  if (url.pathname !== '/ws') {
    socket.destroy();
    return;
  }

  wss.handleUpgrade(request, socket, head, (websocket) => {
    wss.emit('connection', websocket, request);
  });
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
      include: { innings: { select: { inningsNumber: true } } },
    });

    let lastSentSeq = since;

    for (const ball of missedBalls) {
      if (websocket.readyState !== WebSocket.OPEN) break;

      websocket.send(JSON.stringify({
        type: 'ball',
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
      }));

      lastSentSeq = ball.seq;
    }

    const queued = (pendingMessages.get(websocket) ?? [])
      .map((message) => JSON.parse(message) as { ball: { seq: number } })
      .filter((message) => message.ball.seq > lastSentSeq)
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

let generatingBall = false;

async function generateBall() {
  if (generatingBall) return { status: 'busy' as const };
  generatingBall = true;

  try {
    const possibleRuns = [0, 0, 1, 1, 2, 3, 4, 6];
    const isWicket = Math.random() < 0.08;
    const runs = isWicket
      ? 0
      : possibleRuns[Math.floor(Math.random() * possibleRuns.length)];
    const wickets = isWicket ? 1 : 0;

    // Save the delivery and score together in one database transaction.
    const result = await prisma.$transaction(async (tx) => {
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

      const commentary = wickets > 0
        ? `WICKET! A batter is dismissed on ball ${ballNumber} of over ${overNumber}.`
        : runs === 6
          ? `SIX! A huge hit sends the ball over the boundary.`
          : runs === 4
            ? `FOUR! Brilliant timing sends the ball to the boundary.`
            : runs === 0
              ? `Dot ball. The bowler keeps the batter quiet.`
              : `${runs} run${runs === 1 ? '' : 's'} taken on ball ${ballNumber} of over ${overNumber}.`;

      const ball = await tx.ball.create({
        data: {
          matchId: 'demo',
          inningsId: innings.id,
          seq: match.lastBallSeq,
          overNumber,
          ballNumber,
          runs,
          wickets,
          commentary,
        },
      });

      const updatedInnings = await tx.innings.update({
        where: { id: innings.id },
        data: {
          runs: { increment: runs },
          wickets: { increment: wickets },
          legalBalls: { increment: 1 },
        },
      });

      const overFinished =
        updatedInnings.legalBalls % 6 === 0 ||
        updatedInnings.wickets >= 10 ||
        updatedInnings.legalBalls >= 120;

      if (overFinished) {
        const overTotal = await tx.ball.aggregate({
          where: { inningsId: innings.id, overNumber },
          _sum: { runs: true },
        });

        const actualRuns = overTotal._sum.runs ?? 0;
        const actualBucket = actualRuns <= 5 ? 0 : actualRuns <= 10 ? 1 : 2;
        const bucketOrder = ['0-5', '6-10', '11+'];

        const predictions = await tx.prediction.findMany({
          where: { inningsId: innings.id, over: overNumber },
        });

        for (const prediction of predictions) {
          const predictedBucket = bucketOrder.indexOf(prediction.bucket);
          const points =
            predictedBucket === actualBucket
              ? 10
              : Math.abs(predictedBucket - actualBucket) === 1
                ? 3
                : 0;

          await tx.prediction.update({
            where: { id: prediction.id },
            data: { runs: points },
          });
        }
      }

      return { ball, innings: updatedInnings, overNumber, ballNumber };
    });

    // Broadcast only after the database transaction succeeds.
    const message = JSON.stringify({
      type: 'ball',
      matchId: 'demo',
      ball: {
        seq: result.ball.seq,
        innings: result.innings.inningsNumber,
        overNumber: result.overNumber,
        ballNumber: result.ballNumber,
        runs: result.ball.runs,
        wickets: result.ball.wickets,
        commentary: result.ball.commentary,
        createdAt: result.ball.createdAt.toISOString(),
      },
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
      `Ball ${result.ball.seq}: ${runs} run(s), ${result.innings.runs}/${result.innings.wickets}`,
    );
  } catch (error) {
    console.error('Could not generate or save ball:', error);
  } finally {
    generatingBall = false;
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

  setInterval(() => {
    void generateBall();
  }, 3000);
}

startServer().catch((error) => {
  console.error('Could not start Krikbuzz Live API:', error);
  process.exit(1);
});

