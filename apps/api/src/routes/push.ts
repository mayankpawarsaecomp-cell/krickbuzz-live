import { Router } from 'express';
import { createRequire } from 'node:module';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof import('web-push');

const router = Router();

function configurePush() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;

  if (!publicKey || !privateKey) {
    throw new Error('VAPID keys are not configured');
  }

  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:admin@krikbuzz.live',
    publicKey,
    privateKey,
  );
}

router.get('/public-key', (_req, res) => {
  const key = process.env.VAPID_PUBLIC_KEY;

  if (!key) {
    return res.status(503).json({ error: 'Push notifications unavailable' });
  }

  return res.json({ publicKey: key });
});

router.post('/subscribe', requireAuth, async (req, res) => {
  try {
    const { endpoint, keys } = req.body ?? {};

    if (
      typeof endpoint !== 'string' ||
      !endpoint.startsWith('https://') ||
      typeof keys?.p256dh !== 'string' ||
      typeof keys?.auth !== 'string' ||
      endpoint.length > 4096 ||
      keys.p256dh.length > 256 ||
      keys.auth.length > 256
    ) {
      return res.status(400).json({ error: 'Invalid push subscription' });
    }

    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: {
        userId: req.user!.id,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
      },
      update: {
        userId: req.user!.id,
        p256dh: keys.p256dh,
        auth: keys.auth,
      },
    });

    return res.status(201).json({ status: 'subscribed' });
  } catch (error) {
    console.error('Push subscription failed:', error);
    return res.status(500).json({ error: 'Could not save subscription' });
  }
});

router.delete('/subscribe', requireAuth, async (req, res) => {
  try {
    const { endpoint } = req.body ?? {};

    if (typeof endpoint !== 'string') {
      return res.status(400).json({ error: 'Endpoint required' });
    }

    await prisma.pushSubscription.deleteMany({
      where: {
        endpoint,
        userId: req.user!.id,
      },
    });

    return res.json({ status: 'unsubscribed' });
  } catch (error) {
    console.error('Push unsubscribe failed:', error);
    return res.status(500).json({ error: 'Could not unsubscribe' });
  }
});

export async function sendWicketNotifications(
  innings: number,
  score: number,
  wickets: number,
  over: number,
  ball: number,
) {
  try {
    configurePush();

    const subscriptions = await prisma.pushSubscription.findMany();

    const results = await Promise.allSettled(
      subscriptions.map(async (item) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: item.endpoint,
              keys: {
                p256dh: item.p256dh,
                auth: item.auth,
              },
            },
            JSON.stringify({
              title: 'Krikbuzz Live — WICKET!',
              body: `Wicket ${wickets}! Score: ${score}/${wickets} · Over ${over}.${ball}`,
              tag: `wicket-${innings}-${wickets}`,
              url: '/',
            }),
            { TTL: 3600 },
          );
        } catch (error: unknown) {
          const status = (error as { statusCode?: number }).statusCode;

          if (status === 404 || status === 410) {
            await prisma.pushSubscription.delete({
              where: { id: item.id },
            });
            return;
          }

          throw error;
        }
      }),
    );

    const failed = results.filter((result) => result.status === 'rejected');

    if (failed.length) {
      console.error(`${failed.length} wicket notifications failed.`);
    }

    console.log(
      `Wicket notifications: ${subscriptions.length - failed.length} attempted successfully.`,
    );
  } catch (error) {
    console.error('Wicket push notification error:', error);
  }
}

export default router;
