import express from 'express';
import { cognitoAuthMiddleware } from './middleware/cognitoAuth';
import { requireEntitlement } from './middleware/entitlementCheck';
import webhookRouter from './routes/webhooks';
import areasRouter from './routes/areas';
import plantsRouter from './routes/plants';
import speciesRouter from './routes/species';
import aiRouter from './routes/ai';

const app = express();
// 15mb accommodates base64 plant/area photos sent to the /v2/ai endpoints
app.use(express.json({ limit: '15mb' }));

// Webhooks are unauthenticated — verified by HMAC signature inside the handler
app.use('/webhooks/revenuecat', webhookRouter);

// All v2 routes require a valid Cognito JWT and an active subscription
app.use('/v2', cognitoAuthMiddleware, requireEntitlement);
app.use('/v2/areas', areasRouter);
app.use('/v2/plants', plantsRouter);
app.use('/v2/species', speciesRouter);
app.use('/v2/ai', aiRouter);

export default app;
