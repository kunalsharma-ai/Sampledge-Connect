import { Injectable } from '@nestjs/common';
import {
  DEFAULT_KH_LAYOUT,
  emptyKhDoc,
  khFileName,
  khHtmlPage,
  khToMarkdown,
  khToPlainText,
  type KhNode,
} from '@sampledge/contracts';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { KhItemDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { khDocx } from './knowledge-docx.js';
import { khPdf, type KhPictures } from './knowledge-pdf.js';
import { KnowledgeService } from './knowledge.service.js';

const TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  html: 'text/html; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
} as const;
type Format = keyof typeof TYPES;
/** All pictures of one download together; the rest are named instead of drawn. */
const MAX_PICTURE_BYTES = 60 * 1024 * 1024;

/** Downloads of a note or page (docs/knowledge-hub.md → Download). Pictures come along. */
@Injectable()
export class KnowledgeExportService {
  constructor(
    private readonly db: TenantDb,
    private readonly kh: KnowledgeService,
    private readonly entitlements: EntitlementsService,
    private readonly attachments: AttachmentsService,
  ) {}

  async export(ctx: TenantContext, id: string, format: string) {
    if (!(format in TYPES))
      throw new AppError('VALIDATION_FAILED', 'Choose PDF, Word, HTML, Markdown or text');
    const f = format as Format;
    const d = await this.kh.openLive(ctx, id);
    if (d.kind !== 'note' && d.kind !== 'page')
      throw new AppError('VALIDATION_FAILED', 'Open a note or page to download it');
    await this.entitlements.check(ctx, 'knowledge.export');
    const doc = d.content ?? emptyKhDoc();
    const layout = d.layout ?? DEFAULT_KH_LAYOUT;
    const pictures = f === 'txt' ? new Map() : await this.pictures(ctx.tenantId, d, doc);
    const data = await this.render(f, d, doc, layout, pictures);
    void this.entitlements.record(ctx, 'knowledge.export');
    return { fileName: khFileName(d.title, f), mimeType: TYPES[f], data };
  }

  private async render(
    f: Format,
    d: KhItemDoc,
    doc: NonNullable<KhItemDoc['content']>,
    layout: NonNullable<KhItemDoc['layout']>,
    pictures: KhPictures,
  ): Promise<Buffer> {
    if (f === 'pdf') return khPdf(d.title, doc, layout, pictures);
    if (f === 'docx') return khDocx(d.title, doc, layout, pictures);
    if (f === 'txt') return Buffer.from(`${d.title}\n\n${khToPlainText(doc)}\n`);
    const src = (fileId: string) => {
      const data = pictures.get(fileId);
      const type = (d.files ?? []).find((x) => x.fileId === fileId)?.mimeType;
      return data && type ? `data:${type};base64,${data.toString('base64')}` : null;
    };
    return Buffer.from(
      f === 'html'
        ? khHtmlPage(d.title, doc, src, layout)
        : `# ${d.title}\n\n${khToMarkdown(doc, src)}\n`,
    );
  }

  /** The note's own picture files. Pictures from other sites stay links: we never fetch them. */
  private async pictures(tenantId: string, d: KhItemDoc, doc: KhNode): Promise<KhPictures> {
    const wanted = new Set<string>();
    const walk = (n: KhNode) => {
      if (n.type === 'image' && typeof n.attrs?.['fileId'] === 'string')
        wanted.add(n.attrs['fileId']);
      n.content?.forEach(walk);
    };
    walk(doc);
    const mine = (d.files ?? []).filter(
      (x) => wanted.has(x.fileId) && x.mimeType.startsWith('image/'),
    );
    const out: KhPictures = new Map();
    let total = 0;
    for (const file of mine) {
      if (total + file.sizeBytes > MAX_PICTURE_BYTES) continue;
      const a = await this.db.for(tenantId).attachments.findOne({ _id: file.fileId });
      if (!a || a.status !== 'ready' || a.deletedAt || !a.storageKey) continue;
      try {
        const chunks: Buffer[] = [];
        for await (const c of this.attachments.openStored(a)) chunks.push(c as Buffer);
        const data = Buffer.concat(chunks);
        total += data.length;
        out.set(file.fileId, data);
      } catch {
        // Missing from storage: the download names the picture instead.
      }
    }
    return out;
  }
}
