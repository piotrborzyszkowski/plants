import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { config } from '../config';
import { upsertEntitlement } from '../services/entitlementService';

const router = Router();

const ACTIVE_EVENTS = new Set([
  'INITIAL_PURCHASE',
  'RENEWAL',
  'PRODUCT_CHANGE',
  'UNCANCELLATION',
]);

const INACTIVE_EVENTS = new Set([
  'CANCELLATION',
  'EXPIRATION',
  'BILLING_ISSUE',
]);

// SUBSCRIBER_ALIAS is intentionally omitted — it signals identity merge only,
// not a subscription status change, so we let it fall through to the 200 path.

function verifySignature(req: Request): boolean {
  const signature = req.headers['x-revenuecat-signature'] as string | undefined;
  if (!signature) return false;
  const expected = crypto
    .createHmac('sha256', config.revenuecat.webhookSecret)
    .update(JSON.stringify(req.body))
    .digest('hex');
  const signatureBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expected);
  // timingSafeEqual throws on length mismatch, so guard before comparing.
  if (signatureBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(signatureBuf, expectedBuf);
}

router.post('/', async (req: Request, res: Response): Promise<void> => {
  if (!verifySignature(req)) {
    res.status(401).json({ error: 'Invalid signature' });
    return;
  }

  const event = req.body?.event;
  const type: string | undefined = event?.type;
  const userId: string | undefined = event?.app_user_id;

  if (!type || (!ACTIVE_EVENTS.has(type) && !INACTIVE_EVENTS.has(type))) {
    res.status(200).json({ received: true });
    return;
  }

  if (!userId) {
    res.status(400).json({ error: 'Missing app_user_id' });
    return;
  }

  const active = ACTIVE_EVENTS.has(type);
  await upsertEntitlement(userId, active);

  res.status(200).json({ received: true });
});

export default router;
