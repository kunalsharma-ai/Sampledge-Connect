import type { NextFunction, Request, Response } from 'express';
import { ERROR_CODES, REWARDS_POLICY_TEXT, isRewardWayOut } from '@sampledge/contracts';
import { AppError, toApiError } from '../common/errors.js';

/**
 * No way out for rewards (docs/streaks.md → What points are for): an address that would redeem, withdraw,
 * transfer or convert them is refused before any route is looked up, for everybody.
 */
export const rewardsPolicyMiddleware = (req: Request, res: Response, next: NextFunction) => {
  if (req.method === 'OPTIONS' || !isRewardWayOut(req.originalUrl)) return next();
  const error = toApiError(
    new AppError('FORBIDDEN', REWARDS_POLICY_TEXT, { reason: 'rewards_policy' }),
  );
  res.status(ERROR_CODES.FORBIDDEN.status).json({ error });
};
