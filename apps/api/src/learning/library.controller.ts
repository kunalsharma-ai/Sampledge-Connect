import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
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
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { notFound } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { LearnBookDeskService } from './book-desk.service.js';
import { LearnBooksService } from './books.service.js';
import { LearnEarthService } from './earth.service.js';
import { LearnNewsService } from './news.service.js';
import { LearnReadService } from './read.service.js';

/** News lives in the memory of the server and of the open page: no browser writes it to its disk. */
const NEVER = 'no-store';
const speaks = (req: Request) => String(req.headers['accept-language'] ?? '').slice(0, 200);

/** Pictures of stories, through our own server and its memory; without a session, as a page asks for them. */
@Controller('v1/learning/news/pictures')
export class LearnPicturesController {
  constructor(private readonly news: LearnNewsService) {}
  @Get(':id')
  async picture(@Param('id') id: string, @Res() res: Response) {
    const p = await this.news.picture(id);
    if (!p) throw notFound('Picture');
    res.setHeader('Content-Type', p.type);
    res.setHeader('Content-Length', String(p.data.length));
    res.setHeader('Cache-Control', NEVER);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.end(p.data);
  }
}

/** Earth Explorer: reports of today and pictures of yesterday, from public services through our own. */
@Controller('v1/learning/earth')
@UseGuards(AuthGuard)
export class LearnEarthController {
  constructor(private readonly earth: LearnEarthService) {}
  @Get()
  now() {
    return this.earth.now();
  }
}
/** Its pictures; without a session, like the pictures of the news. They are the same for everybody. */
@Controller('v1/learning/earth/pictures')
export class LearnEarthPicturesController {
  constructor(private readonly earth: LearnEarthService) {}
  @Get(':layer')
  async picture(@Param('layer') layer: string, @Query('w') w: unknown, @Res() res: Response) {
    const p = await this.earth.picture(layer, w);
    res.setHeader('Content-Type', p.type);
    res.setHeader('Content-Length', String(p.data.length));
    res.setHeader('X-Picture-Day', p.day);
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.end(p.data);
  }
}

/** News and the Free E-Book Library (docs/learning-hub.md → API). */
@Controller('v1/learning')
@UseGuards(AuthGuard)
export class LearnLibraryController {
  constructor(
    private readonly news: LearnNewsService,
    private readonly books: LearnBooksService,
    private readonly reads: LearnReadService,
  ) {}

  @Get('news/home')
  @Header('Cache-Control', NEVER)
  newsHome(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.news.home(ctx, req.ip ?? null, speaks(req));
  }
  @Get('news/start')
  @Header('Cache-Control', NEVER)
  newsStart(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.news.start(ctx, req.ip ?? null, speaks(req));
  }
  @Get('news')
  @Header('Cache-Control', NEVER)
  newsList(@Ctx() ctx: TenantContext, @Query() query: unknown, @Req() req: Request) {
    return this.news.list(ctx, query, req.ip ?? null, speaks(req));
  }
  @Patch('news/prefs')
  newsPrefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.news.prefs(ctx, body);
  }
  @Patch('news/country')
  newsCountry(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.news.country(ctx, body);
  }
  @Get('news/:id')
  @Header('Cache-Control', NEVER)
  newsOne(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.news.article(ctx, id, req.ip ?? null);
  }
  @Get('books/start')
  booksStart(@Req() req: Request) {
    return this.books.start(req.ip ?? null);
  }
  @Get('books')
  async booksList(@Query() query: unknown, @Req() req: Request) {
    await this.books.open(req.ip ?? null);
    return this.books.list(query);
  }
  @Get('books/shelves')
  async shelves(@Ctx() ctx: TenantContext, @Req() req: Request) {
    await this.books.open(req.ip ?? null);
    return this.reads.shelves(ctx);
  }
  @Get('books/collections/:id')
  async collection(@Param('id') id: string, @Req() req: Request) {
    await this.books.open(req.ip ?? null);
    return this.reads.collection(id);
  }
  @Get('books/:id')
  async book(@Param('id') id: string, @Req() req: Request) {
    await this.books.open(req.ip ?? null);
    return this.books.page(id);
  }
  @Get('books/:id/parts/:n')
  async part(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('n') n: string,
    @Req() req: Request,
  ) {
    await this.books.open(req.ip ?? null);
    return this.books.part(ctx, id, n);
  }
  @Get('books/:id/find')
  find(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query('q') q: unknown) {
    return this.books.search(ctx, id, q);
  }

  // Private: highlights, notes, lists and the reading dashboard.
  @Get('desk')
  desk(@Ctx() ctx: TenantContext) {
    return this.reads.desk(ctx);
  }
  @Patch('follow')
  follow(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.news.follow(ctx, body);
  }
  @Get('kept')
  kept(@Ctx() ctx: TenantContext, @Query() query: unknown) {
    return this.reads.kept(ctx, query);
  }
  @Get('notes')
  notes(@Ctx() ctx: TenantContext, @Query() query: unknown) {
    return this.reads.notes(ctx, query);
  }
  @Post('notes')
  addNote(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.reads.addNote(ctx, body);
  }
  @Post('notes/own')
  addOwn(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.reads.addOwn(ctx, body);
  }
  @Patch('notes/:id')
  editNote(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.reads.editNote(ctx, id, body);
  }
  @Delete('notes/:id')
  removeNote(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.reads.removeNote(ctx, id);
  }
  @Get('lists')
  lists(@Ctx() ctx: TenantContext) {
    return this.reads.lists(ctx);
  }
  @Post('lists')
  addList(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.reads.addList(ctx, body);
  }
  @Get('lists/:id')
  listPage(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.reads.listPage(ctx, id);
  }
  @Patch('lists/:id')
  editList(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.reads.editList(ctx, id, body);
  }
  @Delete('lists/:id')
  removeList(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.reads.removeList(ctx, id);
  }
  @Put('lists/:id/items')
  setListItem(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.reads.setItem(ctx, id, body);
  }

  @Get('library')
  library(@Ctx() ctx: TenantContext) {
    return this.books.library(ctx);
  }
  @Delete('library')
  clear(@Ctx() ctx: TenantContext) {
    return this.reads.clearHistory(ctx);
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
    private readonly reads: LearnReadService,
  ) {}

  @Get('knowledge')
  knowledge(@Ctx() ctx: TenantContext) {
    return this.reads.knowledge(ctx);
  }
  @Put('knowledge')
  setKnowledge(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.reads.setKnowledge(ctx, body, req.ip ?? null);
  }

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
  @Header('Cache-Control', NEVER)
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
  @Get('books/rows/:id')
  row(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.books.row(ctx, id);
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
