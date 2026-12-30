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
import { LIBRARY_FILE_BYTES, LIBRARY_PIC_BYTES, LIBRARY_PIECE_BYTES } from '@sampledge/contracts';
import { notFound } from '../common/errors.js';
import { readRawBody } from '../common/raw-body.js';
import { MadpKeyGuard, actor } from '../panel-network/panel-network.controller.js';
import { LearnBooksService } from './books.service.js';
import { DigitalLibraryService } from './digital-library.service.js';

/** Covers and pages of comics, for `<img>`: without a session, by an id nobody can guess. */
@Controller('v1/learning/books/pictures')
export class LearnBookPicturesController {
  constructor(private readonly books: LearnBooksService) {}
  @Get(':id')
  async picture(@Param('id') id: string, @Res() res: Response) {
    const p = await this.books.picture(id);
    if (!p) throw notFound('Picture');
    res
      .set('Content-Type', p.type)
      .set('Content-Length', String(p.data.length))
      .set('Cache-Control', 'public, max-age=2592000, immutable')
      .set('X-Content-Type-Options', 'nosniff')
      .set('Content-Security-Policy', "default-src 'none'")
      .set('Cross-Origin-Resource-Policy', 'cross-origin')
      .end(p.data);
  }
}

/** Digital Library Management, from MADP only (docs/learning-hub.md → Digital library). */
@Controller('v1/panel-network/admin/library')
@UseGuards(MadpKeyGuard)
export class DigitalLibraryController {
  constructor(private readonly lib: DigitalLibraryService) {}

  @Get()
  desk() {
    return this.lib.desk();
  }
  @Get('books')
  list(@Query() q: unknown) {
    return this.lib.list(q);
  }
  @Post('books')
  @HttpCode(200)
  add(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.lib.add(body, actor(by));
  }
  @Post('bulk')
  @HttpCode(200)
  bulk(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.lib.bulk(body, actor(by));
  }
  @Post('move')
  @HttpCode(200)
  move(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.lib.move(body, actor(by));
  }
  @Get('books/:id')
  one(@Param('id') id: string) {
    return this.lib.one(id);
  }
  @Patch('books/:id')
  edit(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.lib.edit(id, body, actor(by));
  }
  @Get('books/:id/parts/:n')
  part(@Param('id') id: string, @Param('n') n: string) {
    return this.lib.part(id, n);
  }
  /** Key points, words and a question for the end of a chapter; an empty one takes them away. */
  @Put('books/:id/parts/:n/aid')
  aid(
    @Param('id') id: string,
    @Param('n') n: string,
    @Body() body: unknown,
    @Headers('x-madp-actor') by?: string,
  ) {
    return this.lib.aid(id, n, body, actor(by));
  }
  /** A picture for the text; it is seen once `parts/:n/art` says where it stands and what it shows. */
  @Post('books/:id/art')
  @HttpCode(200)
  async keepPicture(@Param('id') id: string, @Req() req: Request) {
    return this.lib.keepPicture(id, await readRawBody(req, LIBRARY_PIC_BYTES));
  }
  @Post('books/:id/parts/:n/art')
  @HttpCode(200)
  addPicture(
    @Param('id') id: string,
    @Param('n') n: string,
    @Body() body: unknown,
    @Headers('x-madp-actor') by?: string,
  ) {
    return this.lib.addPicture(id, n, body, actor(by));
  }
  @Patch('books/:id/parts/:n/art/:pic')
  editPicture(
    @Param('id') id: string,
    @Param('n') n: string,
    @Param('pic') pic: string,
    @Body() body: unknown,
    @Headers('x-madp-actor') by?: string,
  ) {
    return this.lib.editPicture(id, n, pic, body, actor(by));
  }
  @Delete('books/:id/parts/:n/art/:pic')
  dropPicture(
    @Param('id') id: string,
    @Param('n') n: string,
    @Param('pic') pic: string,
    @Headers('x-madp-actor') by?: string,
  ) {
    return this.lib.dropPicture(id, n, pic, actor(by));
  }
  /** Quotation and date cards between the paragraphs of a book. */
  @Put('books/:id/cards')
  cards(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.lib.cards(id, body, actor(by));
  }
  /** A piece of a book's file: servers in between may refuse one large upload. */
  @Post('books/:id/pieces/:n')
  @HttpCode(200)
  async piece(
    @Param('id') id: string,
    @Param('n') n: string,
    @Query('set') set: unknown,
    @Req() req: Request,
  ) {
    // Nobody ever gets a piece; the whole file is checked when it is put together.
    return this.lib.piece(id, n, set, await readRawBody(req, LIBRARY_PIECE_BYTES, { scan: false }));
  }
  /** The file itself, or the pieces of it that arrived before; it passes the security check (docs/security.md). */
  @Post('books/:id/file')
  @HttpCode(200)
  async file(
    @Param('id') id: string,
    @Query('format') format: unknown,
    @Query('set') set: unknown,
    @Query('of') of: unknown,
    @Req() req: Request,
    @Headers('x-madp-actor') by?: string,
  ) {
    if (set !== undefined) req.body = await this.lib.pieces(id, set, of);
    return this.lib.file(id, format, await readRawBody(req, LIBRARY_FILE_BYTES), actor(by));
  }
  @Post('books/:id/pages/:n')
  @HttpCode(200)
  async page(
    @Param('id') id: string,
    @Param('n') n: string,
    @Query('set') set: unknown,
    @Req() req: Request,
  ) {
    return this.lib.page(id, n, set, await readRawBody(req, LIBRARY_PIC_BYTES));
  }
  @Post('books/:id/pages')
  @HttpCode(200)
  pages(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.lib.pagesDone(id, body, actor(by));
  }
  @Post('books/:id/cover')
  @HttpCode(200)
  async cover(@Param('id') id: string, @Req() req: Request, @Headers('x-madp-actor') by?: string) {
    return this.lib.cover(id, await readRawBody(req, LIBRARY_PIC_BYTES), actor(by));
  }
  @Delete('books/:id/cover')
  noCover(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.lib.cover(id, null, actor(by));
  }

  @Put('shelves/:kind/:id')
  shelf(
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('x-madp-actor') by?: string,
  ) {
    return this.lib.putShelf(kind, id, body, actor(by));
  }
  @Delete('shelves/:kind/:id')
  noShelf(@Param('kind') kind: string, @Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.lib.dropShelf(kind, id, actor(by));
  } // prettier-ignore
  @Put('collections')
  collections(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.lib.putCollections(body, actor(by));
  }
  @Put('template')
  template(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.lib.putTemplate(body, actor(by));
  }

  @Get('reports')
  reports(@Query('open') open?: string) {
    return this.lib.reports(open !== 'no');
  }
  @Patch('reports/:id')
  answer(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.lib.answer(id, body, actor(by));
  }
  @Get('log')
  log(@Query() q: unknown) {
    return this.lib.log(q);
  }
}
