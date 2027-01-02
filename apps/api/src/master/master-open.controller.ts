import { Body, Controller, Header, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { meta } from '../auth/auth.controller.js';
import { RateLimitService } from '../redis/redis.module.js';
import { MasterLaunch } from './master-launch.service.js';

/** The page /console/open swaps the Master Console's one-time code for a console session. */
@Controller('v1/console/open')
export class MasterOpenController {
  constructor(
    private readonly launch: MasterLaunch,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async open(@Body() body: unknown, @Req() req: Request) {
    await this.rateLimit.consume('login_ip', req.ip ?? 'unknown');
    return this.launch.open(body, meta(req));
  }
}
