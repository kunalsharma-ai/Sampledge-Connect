import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ConsoleSetupService } from './console-setup.service.js';

/**
 * Public on purpose: used before any console account exists. Closed for good once a Super
 * admin exists, and guarded by the one-time code from the API log (docs/console-admin.md).
 */
@Controller('v1/console/setup')
export class ConsoleSetupController {
  constructor(private readonly setup: ConsoleSetupService) {}

  @Get()
  status() {
    return this.setup.status();
  }

  /** Step 1: sends the 6-digit one-time code (by email, or to the API log). */
  @Post('code')
  @HttpCode(200)
  sendCode(@Body() body: unknown, @Req() req: Request) {
    return this.setup.sendCode(body, req.ip ?? null);
  }

  /** Step 2: the one-time code plus the new login creates the first Console Admin. */
  @Post()
  create(@Body() body: unknown, @Req() req: Request) {
    return this.setup.createFirstAdmin(body, req.ip ?? null);
  }
}
