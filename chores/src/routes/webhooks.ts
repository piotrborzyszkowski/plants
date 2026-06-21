import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import crypto from 'crypto';
import { config } from '../config';
import { upsertEntitlement } from '../services/entitlementService';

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

function verifySignature(req: FastifyRequest): boolean {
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

export async function webhookRoutes(fastify: FastifyInstance) {
  fastify.post('/webhooks/revenuecat', async (request: FastifyRequest, reply: FastifyReply) => {
    if (!verifySignature(request)) {
      return reply.code(401).send({ error: 'Invalid signature' });
    }

    const body = request.body as Record<string, unknown>;
    const event = body?.event as Record<string, unknown> | undefined;
    const type: string | undefined = event?.type as string | undefined;
    const userId: string | undefined = event?.app_user_id as string | undefined;

    if (!type || (!ACTIVE_EVENTS.has(type) && !INACTIVE_EVENTS.has(type))) {
      return reply.code(200).send({ received: true });
    }

    if (!userId) {
      return reply.code(400).send({ error: 'Missing app_user_id' });
    }

    const active = ACTIVE_EVENTS.has(type);
    await upsertEntitlement(userId, active);

    return reply.code(200).send({ received: true });
  });
}
