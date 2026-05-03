import Fastify from 'fastify';
import { cognitoAuthHook } from './middleware/cognitoAuth';
import { getEntitlement } from './services/entitlementService';
import { webhookRoutes } from './routes/webhooks';

const fastify = Fastify({ logger: true });

// Webhooks are registered before the auth/entitlement hooks — verified by HMAC inside the handler
fastify.register(webhookRoutes);

// All other routes require a valid Cognito JWT and an active subscription
fastify.addHook('onRequest', async (request, reply) => {
  // Skip entitlement check for webhook route (already registered separately above)
  if (request.url.startsWith('/webhooks/')) return;

  await cognitoAuthHook(request, reply);
  if (reply.sent) return;

  const userId = (request as unknown as { userId?: string }).userId;
  if (!userId) {
    return reply.code(401).send({ error: 'Unauthorized' });
  }

  const entitlement = await getEntitlement(userId).catch(() => null);
  if (!entitlement?.active) {
    return reply.code(403).send({ error: 'Active subscription required' });
  }
});

fastify.get('/v1/chores', async (request, reply) => {
  return reply.send([]);
});

export default fastify;
