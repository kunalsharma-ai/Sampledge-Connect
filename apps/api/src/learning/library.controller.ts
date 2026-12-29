import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { LearnBookDeskService } from './book-desk.service.js';
import { LearnBooksService } from './books.service.js';
import { LearnNewsService } from './news.service.js';

const speaks = (req: Request) => String(req.headers['accept-language'] ?? '').slice(0, 200);

/** News and the Free E-Book Library (docs/learning-hub.md → API). */
@Controller('v1/learning')
@UseGuards(AuthGuard)
export class LearnLibraryController {
  constructor(
    private readonly news: LearnNewsService,
    private readonly books: LearnBooksService,
  ) {}

  @Get('news/start')
  newsStart(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.news.start(ctx, req.ip ?? null, speaks(req));
  }
  @Get('news')
  newsList(@Ctx() ctx: TenantContext, @Query() query: unknown, @Req() req: Request) {
    return this.news.list(ctx, query, req.ip ?? null, speaks(req));
  }
  @Patch('news/prefs')
  newsPrefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.news.prefs(ctx, body);
  }
  @Post('news/:id/open')
  @HttpCode(200)
  newsOpen(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.news.open(ctx, id);
  }

  @Get('books/start')
  booksStart() {
    return this.books.start();
  }
  @Get('books')
  booksList(@Query() query: unknown) {
    return this.books.list(query);
  }
  @Get('books/:id')
  book(@Param('id') id: string) {
    return this.books.page(id);
  }
  @Get('books/:id/parts/:n')
  part(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('n') n: string) {
    return this.books.part(ctx, id, n);
  }
  @Get('books/:id/find')
  find(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query('q') q: unknown) {
    return this.books.search(ctx, id, q);
  }

  @Get('library')
  library(@Ctx() ctx: TenantContext) {
    return this.books.library(ctx);
  }
  @Delete('library')
  clear(@Ctx() ctx: TenantContext) {
    return this.books.clearHistory(ctx);
  }
  /** `{ row: null }` for a book never touched: an empty body is no JSON. */
  @Get('library/:id')
  async mine(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return { row: await this.books.mineOf(ctx, id) };
  }
  @Patch('library/:id')
  shelve(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.books.shelve(ctx, id, body);
  }
  @Delete('library/:id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.books.remove(ctx, id);
  }
  @Post('library/:id/progress')
  @HttpCode(200)
  progress(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.books.progress(ctx, id, body);
  }
  @Post('library/:id/marks')
  mark(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.books.addMark(ctx, id, body);
  }
  @Delete('library/:id/marks/:mark')
  unmark(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('mark') mark: string) {
    return this.books.removeMark(ctx, id, mark);
  }
}

/** Console → Learning Hub → News, Books; every route needs `content.manage`, checked inside. */
@Controller('v1/platform/learning')
@UseGuards(AuthGuard)
export class LearnLibraryAdminController {
  constructor(
    private readonly news: LearnNewsService,
    private readonly books: LearnBookDeskService,
  ) {}

  @Get('news')
  newsDesk(@Ctx() ctx: TenantContext) {
    return this.news.desk(ctx);
  }
  @Put('news')
  setNews(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.news.setPolicy(ctx, body, req.ip ?? null);
  }
  @Post('news/run')
  @HttpCode(200)
  runNews(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.news.run(ctx, req.ip ?? null);
  }
  @Post('news/try')
  @HttpCode(200)
  tryFeed(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.news.tryFeed(ctx, body);
  }
  @Get('news/items')
  newsItems(@Ctx() ctx: TenantContext, @Query('q') q: unknown, @Query('page') page: unknown) {
    return this.news.items(ctx, String(q ?? ''), Math.min(200, Math.max(0, Math.trunc(Number(page) || 0)))); // prettier-ignore
  }
  @Patch('news/items/:id')
  setItem(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.news.setItem(ctx, id, body, req.ip ?? null);
  }

  @Get('books')
  booksDesk(@Ctx() ctx: TenantContext) {
    return this.books.desk(ctx);
  }
  @Put('books')
  setBooks(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.books.setPolicy(ctx, body, req.ip ?? null);
  }
  @Get('books/rows')
  rows(@Ctx() ctx: TenantContext, @Query() query: unknown) {
    return this.books.rows(ctx, query);
  }
  @Post('books/rows')
  add(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.books.add(ctx, body, req.ip ?? null);
  }
  @Post('books/move')
  @HttpCode(200)
  move(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.books.move(ctx, body, req.ip ?? null);
  }
  @Post('books/search')
  @HttpCode(200)
  search(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.books.search(ctx, req.ip ?? null);
  }
  @Post('books/retry')
  @HttpCode(200)
  retry(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.books.retry(ctx, req.ip ?? null);
  }
  @Patch('books/rows/:id')
  edit(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.books.edit(ctx, id, body, req.ip ?? null);
  }
  @Get('books/rows/:id/parts/:n')
  part(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('n') n: string) {
    return this.books.part(ctx, id, n);
  }
}
