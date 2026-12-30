import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { concatMap, type Observable } from 'rxjs';
import type { TenantContext } from '../common/tenant-context.js';
import { GamesHubService } from './games-hub.service.js';

/** Boards and lists on the Network never lead from a gaming name to the person behind it. */
@Injectable()
export class StrangersInterceptor implements NestInterceptor {
  constructor(private readonly games: GamesHubService) {}
  intercept(x: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = x.switchToHttp().getRequest<{ ctx?: TenantContext; url: string }>();
    // Rooms have their own views (match-mask.ts), the same over the socket.
    if (/\/games\/rooms\b/.test(req.url)) return next.handle();
    const ctx = req.ctx;
    const board =
      /\/(games\/(ranks|leaderboard|hall-of-fame|feed|competition\/standings|tournaments|seasons)|brain\/board)\b/.test(
        req.url,
      );
    return next
      .handle()
      .pipe(
        concatMap(async (body: unknown) =>
          ctx ? this.games.hideStrangers(ctx, body, board) : body,
        ),
      );
  }
}
