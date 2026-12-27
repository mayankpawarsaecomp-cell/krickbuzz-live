import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, beforeEach, afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { prisma } from '../src/lib/prisma.js';
import { createApp } from '../src/app.js';

const enabled =
  process.env.RUN_DB_INTEGRATION_TESTS === 'true' ||
  Boolean(process.env.DATABASE_URL);
const describeDatabase = describe.runIf(enabled);

const SECRET = 'postgres-integration-test-secret-at-least-32';
process.env.JWT_SECRET = SECRET;

const app = createApp();

let userId = '';
let matchId = '';
let inningsId = '';

function authToken() {
  return jwt.sign(
    { sub: userId, role: 'FAN' },
    SECRET,
    { expiresIn: '5m' },
  );
}

async function submitPrediction() {
  return request(app)
    .post(`/api/matches/${matchId}/predictions`)
    .set('Authorization', `Bearer ${authToken()}`)
    .send({
      innings: 1,
      over: 1,
      bucket: '0-5',
    });
}

describeDatabase('Real PostgreSQL prediction concurrency', () => {
  beforeAll(async () => {
    await prisma.$connect();

    const user = await prisma.user.create({
      data: {
        name: 'Concurrency Test Fan',
        email: `concurrency-${randomUUID()}@example.test`,
        passwordHash: 'test-only-hash',
        role: 'FAN',
      },
    });

    userId = user.id;
  });

  beforeEach(async () => {
    matchId = `concurrency-${randomUUID()}`;

    await prisma.match.create({
      data: {
        id: matchId,
        name: 'Concurrency Test Match',
        status: 'live',
      },
    });

    const innings = await prisma.innings.create({
      data: {
        matchId,
        inningsNumber: 1,
      },
    });

    inningsId = innings.id;
  });

  afterEach(async () => {
    if (matchId) {
      await prisma.match.deleteMany({
        where: { id: matchId },
      });
    }
  });

  afterAll(async () => {
    if (userId) {
      await prisma.user.deleteMany({
        where: { id: userId },
      });
    }

    await prisma.$disconnect();
  });

  it('accepts only one of two simultaneous predictions from the same fan', async () => {
    const responses = await Promise.all([
      submitPrediction(),
      submitPrediction(),
    ]);

    expect(responses.map((response) => response.status).sort())
      .toEqual([201, 409]);

    const count = await prisma.prediction.count({
      where: { userId, matchId, inningsId, over: 1 },
    });

    expect(count).toBe(1);
  });

  it('rejects a prediction when a wide starts the over concurrently', async () => {
    let announceLock!: () => void;
    let releaseTransaction!: () => void;

    const lockReady = new Promise<void>((resolve) => {
      announceLock = resolve;
    });

    const holdTransaction = new Promise<void>((resolve) => {
      releaseTransaction = resolve;
    });

    const deliveryTransaction = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT "id"
        FROM "Innings"
        WHERE "id" = ${inningsId}
        FOR UPDATE
      `;

      announceLock();
      await holdTransaction;

      await tx.ball.create({
        data: {
          matchId,
          inningsId,
          seq: 1,
          overNumber: 1,
          ballNumber: 1,
          runs: 0,
          wickets: 0,
          extras: 'wide',
        },
      });
    });

    await lockReady;

    const predictionRequest = submitPrediction();

    // Give the API request time to reach the database row lock.
    await new Promise((resolve) => setTimeout(resolve, 150));

    releaseTransaction();

    await deliveryTransaction;

    const response = await predictionRequest;

    expect(response.status).toBe(409);

    const count = await prisma.prediction.count({
      where: { matchId, inningsId, over: 1 },
    });

    expect(count).toBe(0);
  });
});
