import {
  emptyKhDoc,
  khFingerprint,
  khSanitize,
  mergeKhDocs,
  sameKhNode,
  type KhDoc,
  type KhItem,
  type KhKind,
  type KhLayout,
  type SaveKhItemRequest,
  type SaveKhItemResult,
} from '@sampledge/contracts';

/**
 * Saves what people write in the Knowledge Hub (docs/knowledge-hub.md → Saving).
 *
 * - "Saved" means the server confirmed it. Until then the text is a draft on this device,
 *   written a moment after every change and deleted only once the server has it.
 * - A failed save is tried again for as long as it takes, also after the note, the tab or the
 *   browser was closed: the next tab picks up drafts that a closed one left behind.
 * - A refusal (locked, access taken away, deleted) keeps the draft and says why.
 * - Changes others saved in the meantime are merged with what is being written here.
 */

export type KhSaveStatus = 'saved' | 'saving' | 'local' | 'retrying' | 'refused';
export interface KhSaveState {
  status: KhSaveStatus;
  /** Why it isn't saved yet, or was refused. */
  message: string | null;
  /** Machine-readable reason of a refusal: locked, role, disabled, too_large, gone. */
  reason: string | null;
  savedAt: string | null;
}

/** One draft as it is kept on the device. */
export interface KhDraftRow {
  itemId: string;
  kind: KhKind;
  content: KhDoc | null;
  title?: string;
  layout?: KhLayout;
  baseRev: number;
  /** Fingerprints of saves that were sent but never answered: they may have arrived. */
  uncertain?: string[];
  changedAt: number;
}

export interface KhSaverDeps {
  store: {
    put(key: string, value: unknown): Promise<unknown>;
    get(key: string): Promise<unknown>;
    delete(keys: string[]): Promise<unknown>;
    /** Keys that start with `prefix`. */
    keys(prefix: string): Promise<string[]>;
  };
  send(id: string, body: SaveKhItemRequest): Promise<SaveKhItemResult>;
  load(id: string): Promise<KhItem>;
  online(): boolean;
  /** Something that must reach the server first (creating the note). */
  before?(id: string): Promise<void>;
  /** The server has it: update the copy lists and pages open from. */
  saved?(id: string, item: KhItem, content: KhDoc | null): void;
  /** Written while the page closes, when IndexedDB may not finish in time. */
  mirror?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
  mirrorPrefix?: string;
  /** This tab, and whether another one is still open. */
  tab: string;
  tabOpen(tab: string): Promise<boolean>;
}

interface Refusal {
  status: number;
  code: string;
  message: string;
  details?: { reason?: string };
}
interface Entry {
  id: string;
  kind: KhKind;
  /** The last copy the server and this device agree on. */
  base: KhDoc | null;
  baseRev: number;
  /** What is written here; null = ask `source`. */
  content: KhDoc | null;
  source: (() => KhDoc) | null;
  onRemote: ((doc: KhDoc) => void) | null;
  title?: string;
  layout?: KhLayout;
  /** Counts edits, to know whether more was written while a save was on its way. */
  edits: number;
  savedEdits: number;
  manual: boolean;
  uncertain: string[];
  sending: boolean;
  live: boolean;
  /** A newer revision was announced while a save was on its way. */
  newerRev: number;
  attempts: number;
  baseStored: boolean;
  unstored: boolean;
  storeTimer: ReturnType<typeof setTimeout> | null;
  sendTimer: ReturnType<typeof setTimeout> | null;
  firstUnsentAt: number;
  pullMs: number;
  state: KhSaveState;
}

export const KH_SAVE_AFTER_MS = 1000;
const LIVE_SAVE_AFTER_MS = 350;
/** Someone who never stops typing is still saved this often. */
const SAVE_AT_LEAST_MS = 5000;
const STORE_AFTER_MS = 150;
const DRAFT = 'kh-draft|';
const BASE = 'kh-base|';

const clean = (d: KhDoc) => khSanitize(d).doc;

export class KhSaver {
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Set<() => void>();
  private stopped = false;
  private adopting: Promise<void> | null = null;

  constructor(private readonly deps: KhSaverDeps) {}

  // ── What pages and lists show ──

  state(id: string): KhSaveState | null {
    return this.entries.get(id)?.state ?? null;
  }
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private unsentCache: { itemId: string; title: string | null; state: KhSaveState }[] = [];
  /** Notes with changes the server doesn't have yet. */
  unsent = () => this.unsentCache;

  private emit(e?: Entry, patch?: Partial<KhSaveState>) {
    if (e && patch) e.state = { ...e.state, ...patch };
    const list = [...this.entries.values()].filter((x) => this.dirty(x));
    this.unsentCache = list.map((x) => ({
      itemId: x.id,
      title: x.title ?? null,
      state: x.state,
    }));
    for (const l of this.listeners) l();
  }

  // ── A page being written on ──

  /**
   * Starts (or resumes) writing on an item. Answers what to show: the draft when this device has
   * one the server doesn't, otherwise the item as it is.
   */
  open(
    item: Pick<KhItem, 'itemId' | 'kind' | 'content' | 'rev' | 'title' | 'layout' | 'updatedAt'>,
  ): { content: KhDoc; title: string; layout: KhLayout; recovered: boolean } {
    let e = this.entries.get(item.itemId);
    const theirs = item.content ? clean(item.content) : emptyKhDoc();
    if (!e || !this.dirty(e)) {
      e ??= this.entry(item.itemId, item.kind);
      e.kind = item.kind;
      if (item.rev >= e.baseRev) {
        e.base = theirs;
        e.baseRev = item.rev;
        e.content = theirs;
        e.baseStored = false;
      }
      e.state = { ...e.state, status: 'saved', savedAt: item.updatedAt };
      return {
        content: e.content ?? theirs,
        title: item.title,
        layout: item.layout,
        recovered: false,
      };
    }
    this.receive(item);
    return {
      content: this.pull(e),
      title: e.title ?? item.title,
      layout: e.layout ?? item.layout,
      recovered: this.contentDirty(e),
    };
  }

  /** The editor: where the text is read from, and where merged changes go. */
  attach(id: string, source: () => KhDoc, onRemote: (doc: KhDoc) => void): () => void {
    const e = this.entries.get(id);
    if (!e) return () => undefined;
    e.source = source;
    e.onRemote = onRemote;
    // Something arrived between opening the note and its editor being ready.
    if (e.content && !sameKhNode(e.content, clean(source()))) onRemote(e.content);
    return () => {
      if (e.source !== source) return;
      if (this.contentDirty(e)) this.pull(e);
      e.source = null;
      e.onRemote = null;
      e.live = false;
      if (this.dirty(e)) {
        void this.storeDraft(e);
        void this.run(e);
      }
    };
  }

  /** The text changed. Cheap: the text itself is read a moment later. */
  touch(id: string) {
    const e = this.entries.get(id);
    if (!e) return;
    e.edits++;
    e.content = null;
    this.changed(e);
  }
  setFields(id: string, patch: { title?: string; layout?: KhLayout }) {
    const e = this.entries.get(id);
    if (!e) return;
    Object.assign(e, patch);
    this.changed(e);
  }
  /** Waits until the item itself is on the server (files need it there). */
  async ready(id: string) {
    await this.deps.before?.(id);
  }
  /** Someone else has it open: save sooner. */
  setLive(id: string, live: boolean) {
    const e = this.entries.get(id);
    if (e) e.live = live;
  }

  private changed(e: Entry) {
    e.unstored = true;
    e.firstUnsentAt ||= Date.now();
    if (e.state.status === 'saved') this.emit(e, { status: 'saving', message: null, reason: null });
    // Reading a very long note takes a moment: do it less often there.
    e.storeTimer ??= setTimeout(
      () => void this.storeDraft(e),
      Math.max(STORE_AFTER_MS, e.pullMs * 12),
    );
    if (e.state.status === 'refused' || e.state.status === 'retrying') return;
    this.schedule(e, e.live ? LIVE_SAVE_AFTER_MS : KH_SAVE_AFTER_MS);
  }
  private schedule(e: Entry, wait: number) {
    if (e.sendTimer) clearTimeout(e.sendTimer);
    const left = e.firstUnsentAt ? e.firstUnsentAt + SAVE_AT_LEAST_MS - Date.now() : wait;
    e.sendTimer = setTimeout(() => void this.run(e), Math.max(0, Math.min(wait, left)));
  }

  /** Saves now. True once the server has everything. */
  async flush(id: string, opts: { manual?: boolean } = {}): Promise<boolean> {
    const e = this.entries.get(id);
    if (!e) return true;
    if (opts.manual) e.manual = true;
    if (e.state.status === 'refused' && opts.manual) e.state = { ...e.state, status: 'saving' };
    await this.settle(e);
    return !this.dirty(e);
  }
  private async settle(e: Entry) {
    if (e.sending)
      await new Promise<void>((done) => {
        const off = this.subscribe(() => {
          if (e.sending) return;
          off();
          done();
        });
      });
    await this.run(e);
  }

  /** Everything, for up to `ms` (signing out). Answers how many notes are still unsent. */
  async flushAll(ms: number): Promise<number> {
    const all = [...this.entries.values()].filter((e) => this.dirty(e));
    await Promise.race([
      Promise.all(all.map((e) => this.settle(e))),
      new Promise((r) => setTimeout(r, ms)),
    ]);
    return all.filter((e) => this.dirty(e)).length;
  }

  /** Lets go of a draft (after its text was kept somewhere else). */
  async discard(id: string) {
    const e = this.entries.get(id);
    if (!e) return;
    this.settled(e);
    this.entries.delete(id);
    await this.deps.store.delete(this.rowKeys(id));
    this.dropMirror(this.deps.tab, id);
    this.emit();
  }
  /** What a draft holds, for "keep a copy". */
  draft(id: string): KhDraftRow | null {
    const e = this.entries.get(id);
    return e && this.dirty(e) ? this.row(e) : null;
  }

  // ── Others' changes ──

  /** A newer copy from the server: merged with what is being written here. */
  receive(
    item: Pick<KhItem, 'itemId' | 'rev' | 'content'> & Partial<Pick<KhItem, 'updatedAt' | 'kind'>>,
  ) {
    const e = this.entries.get(item.itemId);
    if (!e || item.rev <= e.baseRev) return;
    // A note put into a notebook is a page there.
    if (item.kind) e.kind = item.kind;
    if (e.sending) {
      e.newerRev = Math.max(e.newerRev, item.rev);
      return;
    }
    const theirs = item.content ? clean(item.content) : emptyKhDoc();
    const sentBefore = e.uncertain.length > 0 && e.uncertain.includes(khFingerprint(theirs));
    if (!this.contentDirty(e)) {
      const changed = !sameKhNode(theirs, e.content);
      e.content = theirs;
      if (changed) this.show(e, theirs);
      if (!this.dirty(e) && item.updatedAt) e.state = { ...e.state, savedAt: item.updatedAt };
    } else if (!sentBefore && e.base) {
      // (When the server's copy is a save of ours that was never confirmed, ours just goes on.)
      const mine = this.pull(e);
      const both = mergeKhDocs(e.base, mine, theirs);
      if (!sameKhNode(both, mine)) this.show(e, both);
      e.content = both;
    }
    if (e.base || !this.contentDirty(e)) {
      e.base = theirs;
      e.baseRev = item.rev;
      e.baseStored = false;
      e.uncertain = [];
    }
    if (this.dirty(e)) void this.storeDraft(e);
    this.emit(e, {});
  }
  private show(e: Entry, doc: KhDoc) {
    e.onRemote?.(doc);
  }

  // ── Sending ──

  private contentDirty = (e: Entry) => e.edits !== e.savedEdits;
  private dirty = (e: Entry) =>
    this.contentDirty(e) || e.title !== undefined || e.layout !== undefined;

  private pull(e: Entry): KhDoc {
    if (e.content) return e.content;
    if (!e.source) return e.base ?? emptyKhDoc();
    const t = Date.now();
    e.content = clean(e.source());
    e.pullMs = Date.now() - t;
    return e.content;
  }

  /** Connected again, or something else that makes another try worthwhile. */
  resume() {
    for (const e of this.entries.values())
      if (this.dirty(e) && e.state.status !== 'refused') {
        e.attempts = 0;
        void this.run(e);
      }
  }
  retry(id: string) {
    const e = this.entries.get(id);
    if (!e) return;
    e.attempts = 0;
    e.state = { ...e.state, status: 'saving' };
    void this.run(e);
  }

  private async run(e: Entry): Promise<void> {
    if (e.sendTimer) clearTimeout(e.sendTimer);
    e.sendTimer = null;
    if (this.stopped || e.sending) return;
    if (!this.dirty(e) && !e.manual) return;
    if (e.state.status === 'refused') return;
    if (!this.deps.online()) {
      await this.storeDraft(e);
      if (this.dirty(e)) this.emit(e, { status: 'local', message: null });
      return;
    }
    e.sending = true;
    e.firstUnsentAt = 0;
    this.emit(e, { status: 'saving', message: null, reason: null });
    let error: Refusal | null = null;
    try {
      await this.deps.before?.(e.id);
      for (let round = 0; ; round++) {
        const again = await this.sendOnce(e, round);
        if (!again) break;
        if (round >= 6) throw { status: 0, code: 'BUSY', message: 'Many people are saving this.' };
      }
      e.attempts = 0;
    } catch (x) {
      error = asRefusal(x);
    }
    e.sending = false;
    if (error) return this.failed(e, error);
    if (e.newerRev > e.baseRev) {
      e.newerRev = 0;
      await this.deps.load(e.id).then(
        (item) => this.receive(item),
        () => undefined,
      );
    }
    if (this.dirty(e)) {
      e.firstUnsentAt = Date.now();
      this.schedule(e, e.live ? LIVE_SAVE_AFTER_MS : KH_SAVE_AFTER_MS);
      this.emit(e, { status: 'saving' });
    } else {
      this.settled(e);
      await this.deps.store.delete(this.rowKeys(e.id));
      this.dropMirror(this.deps.tab, e.id);
      // More may have been written while the draft was being deleted.
      if (this.dirty(e)) return void this.storeDraft(e);
      this.emit(e, { status: 'saved', message: null, reason: null });
    }
  }

  /** One request. True = the copy it was based on was old; go again with the newer one. */
  private async sendOnce(e: Entry, round: number): Promise<boolean> {
    const edits = e.edits;
    const withText = this.contentDirty(e) || e.manual;
    const sent = withText ? this.pull(e) : null;
    const { title, layout, manual } = e;
    if (sent) {
      e.uncertain = [...e.uncertain.slice(-4), khFingerprint(sent)];
      await this.storeDraft(e, true);
    }
    const body: SaveKhItemRequest = {
      kind: e.kind,
      ...(sent ? { content: sent, baseRev: e.baseRev } : {}),
      // Drafts of older versions have no base: the server keeps the other copy in history.
      ...(e.base || !sent ? { strict: true } : {}),
      ...(sent && e.base && round > 0 ? { base: e.base } : {}),
      ...(title !== undefined ? { title } : {}),
      ...(layout ? { layout } : {}),
      ...(manual ? { manual: true } : {}),
    };
    let r: SaveKhItemResult;
    try {
      r = await this.deps.send(e.id, body);
    } catch (x) {
      const err = asRefusal(x);
      if (err.details?.reason !== 'stale') {
        // Answered: it did not land.
        if (sent && err.status >= 400 && err.status < 500) e.uncertain.pop();
        throw x;
      }
      e.uncertain.pop();
      if (e.uncertain.length) {
        // An earlier save may have arrived without us hearing: look before merging.
        const item = await this.deps.load(e.id);
        e.sending = false;
        this.receive(item);
        e.sending = true;
        e.uncertain = [];
      }
      return true;
    }
    const theirs = r.merged && r.item.content ? clean(r.item.content) : sent;
    if (sent && theirs) {
      if (e.edits === edits) {
        e.savedEdits = edits;
        e.content = theirs;
        if (r.merged && !sameKhNode(theirs, sent)) this.show(e, theirs);
      } else if (r.merged) {
        const mine = this.pull(e);
        const both = mergeKhDocs(sent, mine, theirs);
        e.content = both;
        if (!sameKhNode(both, mine)) this.show(e, both);
      }
      e.base = theirs;
      e.baseStored = false;
      e.uncertain = [];
      e.baseRev = r.item.rev;
    } else if (!this.contentDirty(e) && r.item.rev === e.baseRev + 1) e.baseRev = r.item.rev;
    if (e.title === title) e.title = undefined;
    if (e.layout === layout) e.layout = undefined;
    if (manual) e.manual = false;
    e.state = { ...e.state, savedAt: r.item.updatedAt };
    this.deps.saved?.(e.id, r.item, theirs);
    return false;
  }

  private failed(e: Entry, x: Refusal) {
    void this.storeDraft(e);
    const reason = x.details?.reason ?? null;
    const temporary =
      x.status === 0 ||
      x.status === 401 ||
      x.status === 408 ||
      x.status === 429 ||
      x.status >= 500 ||
      reason === 'busy' ||
      reason === 'stale';
    if (!temporary) {
      e.manual = false;
      return this.emit(e, {
        status: 'refused',
        message: x.message,
        reason: reason ?? (x.status === 404 ? 'gone' : null),
      });
    }
    const wait =
      Math.min(60_000, 1500 * 2 ** Math.min(e.attempts++, 6)) * (0.8 + Math.random() / 2);
    e.firstUnsentAt = 0;
    if (e.sendTimer) clearTimeout(e.sendTimer);
    e.sendTimer = setTimeout(() => void this.run(e), wait);
    this.emit(e, { status: this.deps.online() ? 'retrying' : 'local', message: x.message });
  }

  private settled(e: Entry) {
    if (e.storeTimer) clearTimeout(e.storeTimer);
    if (e.sendTimer) clearTimeout(e.sendTimer);
    e.storeTimer = null;
    e.sendTimer = null;
    e.unstored = false;
    e.firstUnsentAt = 0;
  }

  // ── Drafts on the device ──

  private rowKeys = (id: string, tab = this.deps.tab) => [
    `${DRAFT}${tab}|${id}`,
    `${BASE}${tab}|${id}`,
  ];
  private row(e: Entry): KhDraftRow {
    return {
      itemId: e.id,
      kind: e.kind,
      content: this.contentDirty(e) ? this.pull(e) : null,
      ...(e.title !== undefined ? { title: e.title } : {}),
      ...(e.layout ? { layout: e.layout } : {}),
      baseRev: e.baseRev,
      uncertain: e.uncertain,
      changedAt: Date.now(),
    };
  }
  private async storeDraft(e: Entry, always = false) {
    if (e.storeTimer) clearTimeout(e.storeTimer);
    e.storeTimer = null;
    if (!this.dirty(e) || (!e.unstored && !always && e.baseStored)) return;
    const [draft, base] = this.rowKeys(e.id);
    e.unstored = false;
    try {
      if (!e.baseStored && e.base) {
        e.baseStored = true;
        await this.deps.store.put(base!, { doc: e.base, rev: e.baseRev });
      }
      await this.deps.store.put(draft!, this.row(e));
      this.dropMirror(this.deps.tab, e.id);
    } catch {
      // The device is out of space: the text is still in the page, and the save goes on.
      e.unstored = true;
      e.baseStored = false;
    }
  }

  /** The page is closing: a last write that finishes at once. */
  closing() {
    for (const e of this.entries.values()) {
      if (!this.dirty(e) || (!e.unstored && !e.storeTimer)) continue;
      try {
        this.deps.mirror?.setItem(this.mirrorKey(this.deps.tab, e.id), JSON.stringify(this.row(e)));
      } catch {
        // Too long for this store; IndexedDB below usually still makes it.
      }
      void this.storeDraft(e);
    }
  }
  private mirrorKey = (tab: string, id: string) =>
    `${DRAFT}${this.deps.mirrorPrefix ?? ''}|${tab}|${id}`;
  private dropMirror(tab: string, id: string) {
    try {
      this.deps.mirror?.removeItem(this.mirrorKey(tab, id));
    } catch {
      /* storage blocked */
    }
  }

  /** Takes over the drafts that closed (or crashed) tabs left, and sends them. */
  adopt(): Promise<void> {
    this.adopting ??= this.adoptAll().finally(() => (this.adopting = null));
    return this.adopting;
  }
  private async adoptAll() {
    const found = new Map<string, { tab: string; id: string }>();
    const add = (rest: string) => {
      const [tab, id] = rest.split('|');
      if (tab && id && tab !== this.deps.tab) found.set(`${tab}|${id}`, { tab, id });
    };
    for (const k of await this.deps.store.keys(DRAFT)) add(k.slice(DRAFT.length));
    const m = this.deps.mirror;
    const mp = `${DRAFT}${this.deps.mirrorPrefix ?? ''}|`;
    try {
      for (let i = 0; m && i < m.length; i++) {
        const k = m.key(i);
        if (k?.startsWith(mp)) add(k.slice(mp.length));
      }
    } catch {
      /* storage blocked */
    }
    for (const { tab, id } of found.values()) {
      if (this.stopped || (await this.deps.tabOpen(tab))) continue;
      const [draftKey, baseKey] = this.rowKeys(id, tab);
      let row = (await this.deps.store.get(draftKey!)) as KhDraftRow | undefined;
      try {
        const raw = m?.getItem(this.mirrorKey(tab, id));
        const last = raw ? (JSON.parse(raw) as KhDraftRow) : null;
        if (last && (!row || last.changedAt >= row.changedAt)) row = last;
      } catch {
        /* unreadable: the IndexedDB copy stands */
      }
      const base = (await this.deps.store.get(baseKey!)) as { doc: KhDoc; rev: number } | undefined;
      if (row && !this.take(row, base?.rev === row.baseRev ? base.doc : null)) continue;
      const e = this.entries.get(id);
      if (e) await this.storeDraft(e, true);
      await this.deps.store.delete([draftKey!, baseKey!]);
      this.dropMirror(tab, id);
    }
  }

  /** Adds a left-behind draft here. False = not now (this tab has unsent changes of its own). */
  take(row: KhDraftRow, base: KhDoc | null): boolean {
    let e = this.entries.get(row.itemId);
    if (e && (this.dirty(e) || e.sending)) return false;
    if (!e || !e.base) {
      e ??= this.entry(row.itemId, row.kind);
      e.base = base;
      e.baseRev = row.baseRev;
      e.uncertain = row.uncertain ?? [];
      if (row.content) {
        e.content = row.content;
        e.edits++;
      }
    } else if (row.content && base) {
      // The note is open here on a newer copy: bring the draft's changes into it.
      const both = mergeKhDocs(base, row.content, e.base);
      if (!sameKhNode(both, e.base)) {
        e.content = both;
        e.edits++;
        this.show(e, both);
      }
    } else if (row.content && !sameKhNode(row.content, e.base)) {
      e.content = row.content;
      e.baseRev = row.baseRev;
      e.base = null;
      e.edits++;
      this.show(e, row.content);
    }
    if (row.title !== undefined) e.title = row.title;
    if (row.layout) e.layout = row.layout;
    e.unstored = true;
    e.firstUnsentAt = Date.now();
    if (this.dirty(e)) {
      this.emit(e, { status: 'saving' });
      this.schedule(e, 0);
    }
    return true;
  }

  private entry(id: string, kind: KhKind): Entry {
    const e: Entry = {
      id,
      kind,
      base: null,
      baseRev: 0,
      content: null,
      source: null,
      onRemote: null,
      edits: 0,
      savedEdits: 0,
      manual: false,
      uncertain: [],
      sending: false,
      live: false,
      newerRev: 0,
      attempts: 0,
      baseStored: false,
      unstored: false,
      storeTimer: null,
      sendTimer: null,
      firstUnsentAt: 0,
      pullMs: 0,
      state: { status: 'saved', message: null, reason: null, savedAt: null },
    };
    this.entries.set(id, e);
    return e;
  }

  stop() {
    this.stopped = true;
    for (const e of this.entries.values()) {
      if (e.storeTimer) clearTimeout(e.storeTimer);
      if (e.sendTimer) clearTimeout(e.sendTimer);
    }
  }
}

/** ApiFailure (lib/api) or anything else that was thrown. */
function asRefusal(x: unknown): Refusal {
  const f = x as {
    status?: number;
    message?: string;
    error?: { code?: string; message?: string; details?: { reason?: string } };
    code?: string;
  };
  const said = f?.error?.message ?? f?.message ?? 'Something went wrong.';
  return {
    status: typeof f?.status === 'number' ? f.status : 0,
    code: f?.error?.code ?? f?.code ?? 'UNAVAILABLE',
    // "HTTP 503" and the like say nothing to the person writing.
    message: /^HTTP \d/.test(said) ? 'The server didn’t answer.' : said,
    details: f?.error?.details,
  };
}
