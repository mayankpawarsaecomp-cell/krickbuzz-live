import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';

const FRONTEND =
  'https://urban-enigma-5vq9qv7rpjrxcvg49-4173.app.github.dev';

const SECRET = 'test-only-secret';

let app: ReturnType<typeof createApp>;
let fanToken: string;

beforeAll(() => {
  process.env.FRONTEND_ORIGINS = `${FRONTEND},http://localhost:5173`;
  process.env.JWT_SECRET = SECRET;

  app = createApp();

  fanToken = jwt.sign(
    { role: 'FAN' },
    SECRET,
    { subject: 'test-fan', expiresIn: '5m' }
  );
});

describe('API security tests', () => {
  it('allows the configured frontend origin', async () => {
    const response = await request(app)
      .get('/api/health')
      .set('Origin', FRONTEND);

    expect(response.headers['access-control-allow-origin'])
      .toBe(FRONTEND);
  });

  it('does not grant CORS permission to an unknown origin', async () => {
    const response = await request(app)
      .get('/api/health')
      .set('Origin', 'https://untrusted.example.com');

    expect(response.headers['access-control-allow-origin'])
      .toBeUndefined();
  });

  it('rejects prediction submissions without authentication', async () => {
    const response = await request(app)
      .post('/api/matches/demo/predictions')
      .send({
        innings: 1,
        over: 1,
        bucket: '0-5',
      });

    expect(response.status).toBe(401);
  });

  it('rejects invalid prediction buckets', async () => {
    const response = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({
        innings: 1,
        over: 1,
        bucket: 'invalid',
      });

    expect(response.status).toBe(400);
    expect(response.body.error)
      .toBe('Provide a valid innings, over, and bucket');
  });
});
