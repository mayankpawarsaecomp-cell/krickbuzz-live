import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { createMessage } = vi.hoisted(() => ({
  createMessage: vi.fn(),
}));

vi.mock('../src/lib/prisma.js', () => ({
  prisma: {
    chatMessage: {
      create: createMessage,
    },
  },
}));

import { createApp } from '../src/app.js';

const SECRET = 'integration-test-secret-at-least-32-characters';
const app = createApp();

function token(id: string) {
  return jwt.sign(
    { role: 'FAN' },
    SECRET,
    { subject: id, expiresIn: '5m' },
  );
}

beforeEach(() => {
  process.env.JWT_SECRET = SECRET;
  delete process.env.GEMINI_API_KEY;

  createMessage.mockReset();
  createMessage.mockImplementation(async ({ data }) => ({
    id: 'chat-test-id',
    ...data,
    user: { id: data.userId, name: 'Test Fan' },
  }));
});

describe('Chat API integration', () => {
  it('rejects unauthenticated messages with HTTP 401', async () => {
    const response = await request(app)
      .post('/api/matches/demo/chat')
      .send({ text: 'Great cricket!' });

    expect(response.status).toBe(401);
    expect(createMessage).not.toHaveBeenCalled();
  });

  it('blocks threats with HTTP 422 when Gemini is unavailable', async () => {
    const response = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token('threat-test')}`)
      .send({ text: 'I will hurt you' });

    expect(response.status).toBe(422);
    expect(createMessage).not.toHaveBeenCalled();
  });

  it('allows harmless cricket discussion with HTTP 201', async () => {
    const response = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token('safe-test')}`)
      .send({ text: 'India is playing brilliantly!' });

    expect(response.status).toBe(201);
    expect(response.body.message.text)
      .toBe('India is playing brilliantly!');
    expect(createMessage).toHaveBeenCalledTimes(1);
  });

  it('blocks personal information with HTTP 422', async () => {
    const response = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token('privacy-test')}`)
      .send({ text: 'Email person@example.com' });

    expect(response.status).toBe(422);
    expect(createMessage).not.toHaveBeenCalled();
  });

  it('enforces five messages per ten seconds', async () => {
    const authorization = `Bearer ${token('rate-limit-test')}`;

    for (let i = 0; i < 5; i++) {
      const response = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', authorization)
        .send({ text: `Cricket message ${i}` });

      expect(response.status).toBe(201);
    }

    const sixth = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', authorization)
      .send({ text: 'Sixth message' });

    expect(sixth.status).toBe(429);
    expect(createMessage).toHaveBeenCalledTimes(5);
  });
});
