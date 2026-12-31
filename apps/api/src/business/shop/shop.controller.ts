import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthGuard, Ctx } from '../../auth/auth.guard.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { BusinessGuard, BusinessModule } from '../business.guard.js';
import { OrdersService } from './orders.service.js';
import { ShopService } from './shop.service.js';

const ipOf = (req: Request) => req.ip ?? 'unknown';

/** Business → Catalogue & Shop (docs/shop.md). */
@Controller('v1/business/shop')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('catalog')
export class ShopController {
  constructor(private readonly shop: ShopService) {}

  @Get()
  home(@Ctx() ctx: TenantContext) {
    return this.shop.home(ctx);
  }
  @Put('settings')
  settings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.shop.saveSettings(ctx, body);
  }
  @Put('collections')
  collections(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.shop.saveCollections(ctx, body);
  }
  @Post('pictures')
  picture(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.shop.upload(ctx, body);
  }
  @Post('products')
  add(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.shop.createProduct(ctx, body);
  }
  @Put('products/:id')
  save(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.shop.saveProduct(ctx, id, body);
  }
  @Patch('products/:id')
  patch(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.shop.patchProduct(ctx, id, body);
  }
  @Delete('products/:id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.shop.deleteProduct(ctx, id);
  }
  @Post('coupons')
  addCoupon(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.shop.saveCoupon(ctx, null, body);
  }
  @Put('coupons/:id')
  saveCoupon(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.shop.saveCoupon(ctx, id, body);
  }
  @Delete('coupons/:id')
  removeCoupon(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.shop.deleteCoupon(ctx, id);
  }
}

/** Business → Orders (docs/shop.md). */
@Controller('v1/business/orders')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.orders.list(ctx, q);
  }
  @Get('numbers')
  numbers(@Ctx() ctx: TenantContext, @Query('days') days: string) {
    return this.orders.numbers(ctx, Number(days));
  }
  @Get('export')
  async export(@Ctx() ctx: TenantContext, @Res() res: Response) {
    const text = await this.orders.export(ctx);
    res
      .setHeader('Content-Type', 'text/csv; charset=utf-8')
      .setHeader('Content-Disposition', 'attachment; filename="orders.csv"')
      .setHeader('Cache-Control', 'no-store')
      .send(text);
  }
  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.orders.placeForTeam(ctx, body);
  }
  @Get(':id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.orders.get(ctx, id);
  }
  @Patch(':id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.orders.update(ctx, id, body);
  }
  @Post(':id/payments')
  pay(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.orders.addPayment(ctx, id, body);
  }
  @Post(':id/return')
  @HttpCode(200)
  answerReturn(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.orders.answerReturn(ctx, id, body);
  }
}

/** The shop page: no account needed, only an open shop answers. */
@Controller('v1/shop')
export class PublicShopController {
  constructor(
    private readonly shop: ShopService,
    private readonly orders: OrdersService,
  ) {}

  @Get(':slug')
  see(@Param('slug') slug: string, @Req() req: Request) {
    return this.shop.publicShop(slug, ipOf(req));
  }
  @Post(':slug/quote')
  @HttpCode(200)
  quote(@Param('slug') slug: string, @Body() body: unknown, @Req() req: Request) {
    return this.shop.quoteFor(slug, body, ipOf(req));
  }
  @Post(':slug/orders')
  order(@Param('slug') slug: string, @Body() body: unknown, @Req() req: Request) {
    return this.orders.place(slug, body, ipOf(req));
  }
}

/** One order, for whoever has its link. */
@Controller('v1/shop-orders')
export class PublicOrderController {
  constructor(private readonly orders: OrdersService) {}

  @Get(':token')
  see(@Param('token') token: string, @Req() req: Request) {
    return this.orders.see(token, ipOf(req));
  }
  @Post(':token/cancel')
  @HttpCode(200)
  cancel(@Param('token') token: string, @Req() req: Request) {
    return this.orders.cancelByCustomer(token, ipOf(req));
  }
  @Post(':token/return')
  @HttpCode(200)
  askReturn(@Param('token') token: string, @Body() body: unknown, @Req() req: Request) {
    return this.orders.askReturn(token, body, ipOf(req));
  }
  @Post(':token/pay')
  @HttpCode(200)
  pay(@Param('token') token: string, @Req() req: Request) {
    return this.orders.payOnline(token, ipOf(req));
  }
  @Post(':token/check')
  @HttpCode(200)
  check(@Param('token') token: string, @Req() req: Request) {
    return this.orders.check(token, ipOf(req));
  }
}

/** Razorpay and Stripe tell that something was paid; checked by their signature. */
@Controller('v1/shop-payments')
export class ShopPaymentsController {
  constructor(private readonly orders: OrdersService) {}

  @Post(':gateway/:shopId')
  @HttpCode(200)
  hook(
    @Param('gateway') gateway: string,
    @Param('shopId') shopId: string,
    @Req() req: Request & { rawBody?: Buffer },
    @Headers() headers: Record<string, unknown>,
  ) {
    return this.orders.webhook(gateway, shopId, req.rawBody, headers);
  }
}

/** A person with a SampConnect account: orders in their own name, and all their orders. */
@Controller('v1/network/shop')
@UseGuards(AuthGuard)
export class MyShopController {
  constructor(private readonly orders: OrdersService) {}

  @Get('orders')
  mine(@Ctx() ctx: TenantContext) {
    return this.orders.mine(ctx);
  }
  @Post(':slug/orders')
  order(
    @Ctx() ctx: TenantContext,
    @Param('slug') slug: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.orders.place(slug, body, ipOf(req), ctx);
  }
}
