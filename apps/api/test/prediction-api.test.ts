import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { findUnique, findFirst, create, transaction, queryRaw } = vi.hoisted(() => ({
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
  transaction: vi.fn(),
  queryRaw: vi.fn(),
}));

vi.mock('../src/lib/prisma.js', () => ({
  prisma: {
    $transaction: transaction,
  },
}));

import { createApp } from '../src/app.js';

const SECRET = 'prediction-test-secret-at-least-32-characters';
const app = createApp();

function token(id = 'test-fan') {
  return jwt.sign({ role: 'FAN' }, SECRET, {
    subject: id,
    expiresIn: '5m',
  });
}

const innings = {
  id: 'innings-1',
  matchId: 'demo',
  inningsNumber: 1,
  runs: 0,
  wickets: 0,
  legalBalls: 0,
};

beforeEach(() => {
  process.env.JWT_SECRET = SECRET;

  findUnique.mockReset();
  findFirst.mockReset();
  create.mockReset();
  transaction.mockReset();
  queryRaw.mockReset();

  queryRaw.mockResolvedValue([{ id: 'innings-1' }]);
  findUnique.mockResolvedValue({ ...innings });
  findFirst.mockResolvedValue(null);

  create.mockImplementation(async ({ data }) => ({
    id: 'prediction-1',
    ...data,
  }));

  transaction.mockImplementation(async (callback) =>
    callback({
      $queryRaw: queryRaw,
      innings: { findUnique },
      ball: { findFirst },
      prediction: { create },
    }),
  );
});

describe('Prediction API integration', () => {
  it('rejects unauthenticated predictions', async () => {
    const response = await request(app)
      .post('/api/matches/demo/predictions')
      .send({ innings: 1, over: 1, bucket: '0-5' });

    expect(response.status).toBe(401);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('accepts a valid prediction before the over starts', async () => {
    const response = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token()}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });

    expect(response.status).toBe(201);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid prediction buckets', async () => {
    const response = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token()}`)
      .send({ innings: 1, over: 1, bucket: 'invalid' });

    expect(response.status).toBe(400);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects predictions after a wide starts the over', async () => {
    findFirst.mockResolvedValue({ id: 'wide-delivery' });

    const response = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token()}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });

    expect(response.status).toBe(409);
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects predictions after a no-ball starts the over', async () => {
    findFirst.mockResolvedValue({ id: 'noball-delivery' });

    const response = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token()}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });

    expect(response.status).toBe(409);
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects predictions for an already-started over', async () => {
    findUnique.mockResolvedValue({
      ...innings,
      legalBalls: 6,
    });

    findFirst.mockResolvedValue({ id: 'existing-delivery' });

    const response = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token()}`)
      .send({ innings: 1, over: 2, bucket: '11+' });

    expect(response.status).toBe(409);
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects predictions after innings completion', async () => {
    findUnique.mockResolvedValue({
      ...innings,
      legalBalls: 120,
    });

    const response = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token()}`)
      .send({ innings: 1, over: 21, bucket: '0-5' });

    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects duplicate predictions', async () => {
    create.mockRejectedValue({ code: 'P2002' });

    const response = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token()}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });

    expect(response.status).toBe(409);
  });
});
