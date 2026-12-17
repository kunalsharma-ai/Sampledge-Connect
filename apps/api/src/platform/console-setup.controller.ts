import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ConsoleSetupService } from './console-setup.service.js';

/**
 * Public on purpose: used before any console account exists. Closed for good once a Super
 * admin exists, and guarded by the one-time code from the API log (docs/super-admin.md).
 */
@Controller('v1/console/setup')
export class ConsoleSetupController {
  constructor(private readonly setup: ConsoleSetupService) {}

  @Get()
  status() {
    return this.setup.status();
  }

  @Post()
  create(@Body() body: unknown, @Req() req: Request) {
    return this.setup.createFirstAdmin(body, req.ip ?? null);
  }
}
