import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './cognitoAuth';
import { getEntitlement } from '../services/entitlementService';

export async function requireEntitlement(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const userId = req.userId;
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const entitlement = await getEntitlement(userId).catch(() => null);
    if (!entitlement?.active) {
      res.status(403).json({ error: 'Active subscription required' });
      return;
    }
    next();
  } catch {
    res.status(403).json({ error: 'Active subscription required' });
  }
}
