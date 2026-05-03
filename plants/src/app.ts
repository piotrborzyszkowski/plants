import express from 'express';
import { cognitoAuthMiddleware } from './middleware/cognitoAuth';
import { requireEntitlement } from './middleware/entitlementCheck';
import webhookRouter from './routes/webhooks';
import areasRouter from './routes/areas';
import plantsRouter from './routes/plants';
import speciesRouter from './routes/species';

const app = express();
app.use(express.json());

// Webhooks are unauthenticated — verified by HMAC signature inside the handler
app.use('/webhooks/revenuecat', webhookRouter);

// All v2 routes require a valid Cognito JWT and an active subscription
app.use('/v2', cognitoAuthMiddleware, requireEntitlement);
app.use('/v2/areas', areasRouter);
app.use('/v2/plants', plantsRouter);
app.use('/v2/species', speciesRouter);

export default app;
