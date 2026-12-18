import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign,
  verify,
} from 'node:crypto';
import { Transform, type TransformCallback } from 'node:stream';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { MongoClient, type Collection, type Db } from 'mongodb';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { MONGO_CLIENT } from '../database/database.module.js';
import { newId } from '../database/tenant-db.js';
import type { AuditAnchorDoc } from './store.js';

/**
 * Envelope encryption for Security & Compliance (docs/compliance.md).
 *
 *   master key (env, bootstrap only)  ──wraps──▶  per-workspace data keys (AES-256)
 *                                                  ──encrypt──▶ archive, backups, evidence packs
 *
 * Wrapped data keys live in a separate database (or a separate MongoDB server), never next to
 * the data they protect. Unwrapped keys exist only in this process's memory, briefly.
 * Every ciphertext carries its key version and is bound to its workspace with AES-GCM
 * associated data, so a record copied into another workspace fails to decrypt.
 */

interface DataKeyDoc {
  _id: string;
  tenantId: string;
  version: number;
  wrapped: string;
  kekId: string;
  status: 'active' | 'retired' | 'destroyed';
  createdAt: Date;
  createdBy: string | null;
  retiredAt: Date | null;
  /** Crypto-shredding: when the workspace is gone and its backups expired, the key is destroyed. */
  destroyAfter: Date | null;
  destroyedAt: Date | null;
}

interface SigningKeyDoc {
  _id: string;
  publicKeyPem: string;
  wrappedPrivate: string;
  kekId: string;
  fingerprint: string;
  createdAt: Date;
}

export interface Sealed {
  keyVersion: number;
  iv: Buffer;
  tag: Buffer;
  ct: Buffer;
}

const CACHE_MS = 5 * 60_000;
const CHUNK = 1024 * 1024;
/** Encrypted stream format: "SCE1" magic, then chunks of [u32 length][12 iv][16 tag][data]. */
const MAGIC = Buffer.from('SCE1');

function kekIdOf(key: Buffer) {
  return createHash('sha256').update(key).digest('hex').slice(0, 12);
}

function gcmSeal(key: Buffer, plain: Buffer, aad: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return { iv, tag: c.getAuthTag(), ct };
}

function gcmOpen(key: Buffer, iv: Buffer, tag: Buffer, ct: Buffer, aad: string) {
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(Buffer.from(aad, 'utf8'));
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]);
}

@Injectable()
export class KeyVault implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('KeyVault');
  private readonly master: Buffer;
  private readonly previous: Buffer | null;
  readonly masterSource: 'env' | 'derived' | 'development';
  readonly keyStoreLabel: string;
  private ownClient: MongoClient | null = null;
  private keysDb!: Db;
  private cache = new Map<string, { key: Buffer; at: number }>();
  private active = new Map<string, { version: number; at: number }>();
  private signing: { privateKey: ReturnType<typeof createPrivateKey>; doc: SigningKeyDoc } | null =
    null;

  constructor(
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(MONGO_CLIENT) private readonly client: MongoClient,
  ) {
    const b64 = (v: string, name: string) => {
      const k = Buffer.from(v, 'base64');
      if (k.length !== 32) throw new Error(`${name} must be 32 bytes, base64-encoded`);
      return k;
    };
    if (cfg.COMPLIANCE_MASTER_KEY) {
      this.master = b64(cfg.COMPLIANCE_MASTER_KEY, 'COMPLIANCE_MASTER_KEY');
      this.masterSource = 'env';
    } else if (cfg.SETTINGS_ENCRYPTION_KEY) {
      this.master = Buffer.from(
        hkdfSync(
          'sha256',
          b64(cfg.SETTINGS_ENCRYPTION_KEY, 'SETTINGS_ENCRYPTION_KEY'),
          Buffer.alloc(0),
          'sampconnect-compliance-master-v1',
          32,
        ),
      );
      this.masterSource = 'derived';
    } else {
      this.master = createHash('sha256').update('sampconnect-dev-only-compliance-key').digest();
      this.masterSource = 'development';
    }
    this.previous = cfg.COMPLIANCE_MASTER_KEY_PREVIOUS
      ? b64(cfg.COMPLIANCE_MASTER_KEY_PREVIOUS, 'COMPLIANCE_MASTER_KEY_PREVIOUS')
      : null;
    const dbName = cfg.COMPLIANCE_KEYS_DB ?? `${cfg.MONGO_DB}_keys`;
    this.keyStoreLabel = cfg.COMPLIANCE_KEYS_MONGO_URL
      ? `Separate MongoDB server, database "${dbName}"`
      : `Separate database "${dbName}"`;
  }

  get kekId() {
    return kekIdOf(this.master);
  }

  async onModuleInit() {
    const dbName = this.cfg.COMPLIANCE_KEYS_DB ?? `${this.cfg.MONGO_DB}_keys`;
    if (this.cfg.COMPLIANCE_KEYS_MONGO_URL) {
      this.ownClient = await MongoClient.connect(this.cfg.COMPLIANCE_KEYS_MONGO_URL, {
        appName: 'sampconnect-key-vault',
      });
      this.keysDb = this.ownClient.db(dbName);
    } else {
      this.keysDb = this.client.db(dbName);
    }
    await this.dataKeys.createIndex({ tenantId: 1, version: 1 }, { unique: true });
    await this.anchors.createIndex({ tenantId: 1, seq: -1 });
    if (this.masterSource === 'development' && this.cfg.NODE_ENV === 'production')
      this.log.warn('Compliance master key is the development key. Set COMPLIANCE_MASTER_KEY.');
    await this.rewrapFromPrevious();
  }

  async onApplicationShutdown() {
    await this.ownClient?.close();
  }

  private get dataKeys(): Collection<DataKeyDoc> {
    return this.keysDb.collection<DataKeyDoc>('tenant_data_keys');
  }
  private get signingKeys(): Collection<SigningKeyDoc> {
    return this.keysDb.collection<SigningKeyDoc>('signing_keys');
  }
  get anchors(): Collection<AuditAnchorDoc> {
    return this.keysDb.collection<AuditAnchorDoc>('audit_anchors');
  }
  /** Tests and the erase job drop the key store with the workspace data. */
  get database(): Db {
    return this.keysDb;
  }

  private wrapKey(dek: Buffer, aad: string): string {
    const { iv, tag, ct } = gcmSeal(this.master, dek, aad);
    return [
      'v1',
      this.kekId,
      iv.toString('base64'),
      tag.toString('base64'),
      ct.toString('base64'),
    ].join(':');
  }

  private unwrapKey(wrapped: string, aad: string): Buffer {
    const [v, kid, iv, tag, ct] = wrapped.split(':');
    if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Unrecognised wrapped key');
    const kek =
      kid === this.kekId
        ? this.master
        : this.previous && kid === kekIdOf(this.previous)
          ? this.previous
          : null;
    if (!kek) throw new Error('Data key was wrapped by a master key this server does not have');
    return gcmOpen(
      kek,
      Buffer.from(iv, 'base64'),
      Buffer.from(tag, 'base64'),
      Buffer.from(ct, 'base64'),
      aad,
    );
  }

  /** After a master key change, re-wrap every data key that the previous master key wrapped. */
  private async rewrapFromPrevious() {
    if (!this.previous) return;
    const oldId = kekIdOf(this.previous);
    let n = 0;
    for await (const d of this.dataKeys.find({ kekId: oldId, status: { $ne: 'destroyed' } })) {
      const dek = this.unwrapKey(d.wrapped, `dek:${d.tenantId}:${d.version}`);
      await this.dataKeys.updateOne(
        { _id: d._id, kekId: oldId },
        {
          $set: { wrapped: this.wrapKey(dek, `dek:${d.tenantId}:${d.version}`), kekId: this.kekId },
        },
      );
      n++;
    }
    for await (const s of this.signingKeys.find({ kekId: oldId })) {
      const pem = this.unwrapKey(s.wrappedPrivate, `sign:${s._id}`);
      await this.signingKeys.updateOne(
        { _id: s._id },
        { $set: { wrappedPrivate: this.wrapKey(pem, `sign:${s._id}`), kekId: this.kekId } },
      );
    }
    if (n) this.log.log(`Re-wrapped ${n} data keys with the new master key`);
  }

  // ─── data keys ────────────────────────────────────────────────────────────

  async activeVersion(tenantId: string): Promise<number> {
    const hit = this.active.get(tenantId);
    if (hit && Date.now() - hit.at < 30_000) return hit.version;
    let doc = await this.dataKeys.findOne(
      { tenantId, status: 'active' },
      { sort: { version: -1 }, projection: { version: 1 } },
    );
    if (!doc) {
      await this.createVersion(tenantId, 1, null).catch((e: { code?: number }) => {
        if (e.code !== 11000) throw e; // another replica created it first
      });
      doc = await this.dataKeys.findOne(
        { tenantId, status: 'active' },
        { sort: { version: -1 }, projection: { version: 1 } },
      );
      if (!doc) throw new Error('Could not create a data key');
    }
    this.active.set(tenantId, { version: doc.version, at: Date.now() });
    return doc.version;
  }

  private async createVersion(tenantId: string, version: number, by: string | null) {
    const dek = randomBytes(32);
    await this.dataKeys.insertOne({
      _id: newId(),
      tenantId,
      version,
      wrapped: this.wrapKey(dek, `dek:${tenantId}:${version}`),
      kekId: this.kekId,
      status: 'active',
      createdAt: new Date(),
      createdBy: by,
      retiredAt: null,
      destroyAfter: null,
      destroyedAt: null,
    });
    this.cache.set(`${tenantId}:${version}`, { key: dek, at: Date.now() });
  }

  private async dataKey(tenantId: string, version: number): Promise<Buffer> {
    const k = `${tenantId}:${version}`;
    const hit = this.cache.get(k);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.key;
    const doc = await this.dataKeys.findOne({ tenantId, version });
    if (!doc) throw new Error(`No data key v${version} for this workspace`);
    if (doc.status === 'destroyed') throw new Error('This data key was destroyed');
    const key = this.unwrapKey(doc.wrapped, `dek:${tenantId}:${version}`);
    this.cache.set(k, { key, at: Date.now() });
    return key;
  }

  /** New data key version: new data uses it; older versions stay for reading until re-encrypted. */
  async rotate(tenantId: string, by: string): Promise<number> {
    const cur = await this.activeVersion(tenantId);
    await this.createVersion(tenantId, cur + 1, by);
    await this.dataKeys.updateMany(
      { tenantId, version: { $lt: cur + 1 }, status: 'active' },
      { $set: { status: 'retired', retiredAt: new Date() } },
    );
    this.active.set(tenantId, { version: cur + 1, at: Date.now() });
    return cur + 1;
  }

  async keyInfo(tenantId: string) {
    const docs = await this.dataKeys
      .find({ tenantId }, { projection: { wrapped: 0 }, sort: { version: -1 } })
      .toArray();
    const active = docs.find((d) => d.status === 'active') ?? null;
    return {
      active: active ? { version: active.version, createdAt: active.createdAt } : null,
      first: docs.at(-1)?.createdAt ?? null,
      retired: docs.filter((d) => d.status === 'retired').length,
      lastRotatedAt: docs.length > 1 ? (active?.createdAt ?? null) : null,
      versions: docs.map((d) => ({ version: d.version, status: d.status, createdAt: d.createdAt })),
    };
  }

  /** Workspace erased: destroy its keys once its backups have expired (crypto-shredding). */
  async scheduleDestroy(tenantId: string, after: Date) {
    await this.dataKeys.updateMany(
      { tenantId, status: { $ne: 'destroyed' } },
      { $set: { destroyAfter: after } },
    );
  }
  async cancelDestroy(tenantId: string) {
    await this.dataKeys.updateMany({ tenantId }, { $set: { destroyAfter: null } });
  }
  /** Destroys keys that are due. Returns the workspaces whose keys were destroyed. */
  async destroyDue(now = new Date()): Promise<string[]> {
    const due = await this.dataKeys.distinct('tenantId', {
      destroyAfter: { $lte: now },
      status: { $ne: 'destroyed' },
    });
    for (const t of due) {
      await this.dataKeys.updateMany(
        { tenantId: t, status: { $ne: 'destroyed' } },
        { $set: { status: 'destroyed', wrapped: '', destroyedAt: now } },
      );
      for (const k of this.cache.keys()) if (k.startsWith(`${t}:`)) this.cache.delete(k);
      this.active.delete(t);
    }
    return due;
  }

  // ─── sealing ──────────────────────────────────────────────────────────────

  private aad(tenantId: string, context: string) {
    return `${tenantId}|${context}`;
  }

  async seal(tenantId: string, plain: Buffer, context: string): Promise<Sealed> {
    const keyVersion = await this.activeVersion(tenantId);
    const key = await this.dataKey(tenantId, keyVersion);
    return { keyVersion, ...gcmSeal(key, plain, this.aad(tenantId, context)) };
  }

  async open(tenantId: string, s: Sealed, context: string): Promise<Buffer> {
    const key = await this.dataKey(tenantId, s.keyVersion);
    return gcmOpen(key, s.iv, s.tag, s.ct, this.aad(tenantId, context));
  }

  /**
   * A stable per-workspace key for blind search indexes (keyword tokens of encrypted text). It
   * comes from the workspace's first data key, which rotation retires but never removes, so old
   * tokens keep matching after a rotation.
   */
  async indexKey(tenantId: string): Promise<Buffer> {
    const hit = this.indexKeys.get(tenantId);
    if (hit && hit.until > Date.now()) return hit.key;
    await this.activeVersion(tenantId);
    const first = await this.dataKeys.findOne(
      { tenantId, status: { $ne: 'destroyed' } },
      { sort: { version: 1 }, projection: { version: 1 } },
    );
    const base = await this.dataKey(tenantId, first?.version ?? 1);
    const key = createHmac('sha256', base).update('sampconnect-search-index-v1').digest();
    this.indexKeys.set(tenantId, { key, until: Date.now() + CACHE_MS });
    return key;
  }
  private readonly indexKeys = new Map<string, { key: Buffer; until: number }>();

  /**
   * Streams of any size: 1 MiB chunks, each sealed with its index and an end marker in the
   * associated data, so chunks can't be reordered, dropped or truncated unnoticed.
   */
  async sealStream(
    tenantId: string,
    context: string,
  ): Promise<{ keyVersion: number; stream: Transform }> {
    const keyVersion = await this.activeVersion(tenantId);
    const key = await this.dataKey(tenantId, keyVersion);
    const aad = this.aad(tenantId, context);
    let buf: Buffer[] = [];
    let len = 0;
    let index = 0;
    let started = false;
    const emit = (t: Transform, chunk: Buffer, last: boolean) => {
      if (!started) {
        const head = Buffer.alloc(8);
        MAGIC.copy(head, 0);
        head.writeUInt32BE(keyVersion, 4);
        t.push(head);
        started = true;
      }
      const { iv, tag, ct } = gcmSeal(key, chunk, `${aad}|${index++}|${last ? 1 : 0}`);
      const n = Buffer.alloc(4);
      n.writeUInt32BE(ct.length, 0);
      t.push(Buffer.concat([n, iv, tag, ct]));
    };
    const stream = new Transform({
      transform(chunk: Buffer, _enc, cb: TransformCallback) {
        buf.push(chunk);
        len += chunk.length;
        while (len >= CHUNK) {
          const all = Buffer.concat(buf);
          emit(this, all.subarray(0, CHUNK), false);
          const rest = all.subarray(CHUNK);
          buf = rest.length ? [rest] : [];
          len = rest.length;
        }
        cb();
      },
      flush(cb: TransformCallback) {
        emit(this, Buffer.concat(buf), true);
        cb();
      },
    });
    return { keyVersion, stream };
  }

  /** The reverse of sealStream. Fails on any altered, missing or reordered chunk. */
  openStream(tenantId: string, context: string): Transform {
    const aad = this.aad(tenantId, context);
    let pending = Buffer.alloc(0);
    let version: number | null = null;
    let key: Buffer | null = null;
    let index = 0;
    let sawLast = false;
    const self = this;
    return new Transform({
      transform(chunk: Buffer, _enc, cb: TransformCallback) {
        pending = Buffer.concat([pending, chunk]);
        void (async () => {
          if (version === null) {
            if (pending.length < 8) return;
            if (!pending.subarray(0, 4).equals(MAGIC))
              throw new Error('Not an encrypted SampConnect file');
            version = pending.readUInt32BE(4);
            key = await self.dataKey(tenantId, version);
            pending = pending.subarray(8);
          }
          for (;;) {
            if (pending.length < 32) return;
            const n = pending.readUInt32BE(0);
            if (pending.length < 32 + n) return;
            const iv = pending.subarray(4, 16);
            const tag = pending.subarray(16, 32);
            const ct = pending.subarray(32, 32 + n);
            pending = pending.subarray(32 + n);
            if (sawLast) throw new Error('Data after the final chunk');
            // The writer marks only the final chunk; try "not last" first, then "last".
            let out: Buffer;
            try {
              out = gcmOpen(key!, iv, tag, ct, `${aad}|${index}|0`);
            } catch {
              out = gcmOpen(key!, iv, tag, ct, `${aad}|${index}|1`);
              sawLast = true;
            }
            index++;
            this.push(out);
          }
        })().then(() => cb(), cb);
      },
      flush(cb: TransformCallback) {
        if (!sawLast || pending.length) cb(new Error('Encrypted file is truncated'));
        else cb();
      },
    });
  }

  // ─── evidence signing (Ed25519) ───────────────────────────────────────────

  private async signingKey() {
    if (this.signing) return this.signing;
    let doc = await this.signingKeys.findOne({ _id: 'evidence' });
    if (!doc) {
      const { publicKey, privateKey } = generateKeyPairSync('ed25519');
      const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
      const pem = Buffer.from(privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());
      const fingerprint = createHash('sha256')
        .update(publicKey.export({ type: 'spki', format: 'der' }))
        .digest('hex');
      try {
        await this.signingKeys.insertOne({
          _id: 'evidence',
          publicKeyPem,
          wrappedPrivate: this.wrapKey(pem, 'sign:evidence'),
          kekId: this.kekId,
          fingerprint,
          createdAt: new Date(),
        });
      } catch (e) {
        if ((e as { code?: number }).code !== 11000) throw e;
      }
      doc = await this.signingKeys.findOne({ _id: 'evidence' });
      if (!doc) throw new Error('Could not create the evidence signing key');
    }
    const pem = this.unwrapKey(doc.wrappedPrivate, 'sign:evidence').toString();
    this.signing = { privateKey: createPrivateKey(pem), doc };
    return this.signing;
  }

  async signEvidence(data: Buffer) {
    const k = await this.signingKey();
    return {
      signature: sign(null, data, k.privateKey).toString('base64'),
      publicKeyPem: k.doc.publicKeyPem,
      fingerprint: k.doc.fingerprint,
    };
  }

  async evidencePublicKey() {
    const k = await this.signingKey();
    return {
      publicKeyPem: k.doc.publicKeyPem,
      fingerprint: k.doc.fingerprint,
      algorithm: 'Ed25519',
    };
  }

  static verifySignature(data: Buffer, signatureB64: string, publicKeyPem: string): boolean {
    try {
      return verify(null, data, createPublicKey(publicKeyPem), Buffer.from(signatureB64, 'base64'));
    } catch {
      return false;
    }
  }

  // ─── audit anchors ────────────────────────────────────────────────────────

  /** HMAC with a key derived from the master key: anchors can't be forged without it. */
  anchorMac(tenantId: string, seq: number, hash: string) {
    const k = Buffer.from(hkdfSync('sha256', this.master, Buffer.alloc(0), 'audit-anchor-v1', 32));
    return createHmac('sha256', k).update(`${tenantId}|${seq}|${hash}`).digest('hex');
  }
}
