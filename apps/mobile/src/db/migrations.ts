import type { SqlDriver, SqlExecutor } from './driver';

/**
 * Versioned schema for the on-device cache. Append new migrations; never edit old ones.
 * The schema version lives in SQLite's `PRAGMA user_version`.
 */
export const MIGRATIONS: ReadonlyArray<(tx: SqlExecutor) => Promise<void>> = [
  // v1: initial cache, outbox and settings
  async (tx) => {
    await tx.exec(`
      CREATE TABLE conversations (
        conversation_id   TEXT PRIMARY KEY,
        kind              TEXT NOT NULL,
        name              TEXT,
        topic             TEXT,
        member_ids        TEXT NOT NULL DEFAULT '[]',
        archived_at       TEXT,
        my_role           TEXT,
        last_change_seq   INTEGER NOT NULL DEFAULT 0,
        cursor            INTEGER NOT NULL DEFAULT 0,
        last_message_at   TEXT,
        last_preview      TEXT,
        read_up_to        INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE messages (
        client_id         TEXT PRIMARY KEY,
        message_id        TEXT UNIQUE,
        conversation_id   TEXT NOT NULL,
        sender_id         TEXT NOT NULL,
        text              TEXT NOT NULL,
        mentions          TEXT NOT NULL DEFAULT '[]',
        reply_to          TEXT,
        server_seq        INTEGER,
        change_seq        INTEGER,
        status            TEXT NOT NULL,
        created_at        TEXT NOT NULL,
        edited_at         TEXT,
        deleted_at        TEXT,
        error             TEXT
      );
      CREATE INDEX messages_by_conversation ON messages (conversation_id, server_seq);
      CREATE TABLE receipts (
        conversation_id   TEXT NOT NULL,
        user_id           TEXT NOT NULL,
        delivered_up_to   INTEGER NOT NULL DEFAULT 0,
        read_up_to        INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (conversation_id, user_id)
      );
      CREATE TABLE outbox (
        client_id         TEXT PRIMARY KEY REFERENCES messages(client_id) ON DELETE CASCADE,
        conversation_id   TEXT NOT NULL,
        state             TEXT NOT NULL,
        attempts          INTEGER NOT NULL DEFAULT 0,
        next_attempt_at   INTEGER NOT NULL DEFAULT 0,
        last_error        TEXT,
        enqueued_at       INTEGER NOT NULL
      );
      CREATE INDEX outbox_due ON outbox (state, next_attempt_at, enqueued_at);
      CREATE TABLE drafts (
        conversation_id   TEXT PRIMARY KEY,
        text              TEXT NOT NULL,
        updated_at        INTEGER NOT NULL
      );
      CREATE TABLE kv (
        key               TEXT PRIMARY KEY,
        value             TEXT NOT NULL
      );
    `);
  },
  // v2: offline edits and deletes of sent messages
  async (tx) => {
    await tx.exec(`
      CREATE TABLE message_ops (
        client_id         TEXT PRIMARY KEY REFERENCES messages(client_id) ON DELETE CASCADE,
        message_id        TEXT NOT NULL,
        conversation_id   TEXT NOT NULL,
        kind              TEXT NOT NULL,
        text              TEXT,
        mentions          TEXT,
        prev_text         TEXT NOT NULL,
        prev_mentions     TEXT NOT NULL,
        prev_edited_at    TEXT,
        attempts          INTEGER NOT NULL DEFAULT 0,
        next_attempt_at   INTEGER NOT NULL DEFAULT 0,
        last_error        TEXT,
        enqueued_at       INTEGER NOT NULL
      );
      CREATE INDEX message_ops_due ON message_ops (next_attempt_at, enqueued_at);
    `);
  },
  // v3: reactions, and the queue of your reaction changes not yet confirmed
  async (tx) => {
    await tx.exec(`
      ALTER TABLE messages ADD COLUMN reactions TEXT NOT NULL DEFAULT '[]';
      CREATE TABLE reaction_ops (
        message_id        TEXT NOT NULL,
        emoji             TEXT NOT NULL,
        op                TEXT NOT NULL,
        conversation_id   TEXT NOT NULL,
        attempts          INTEGER NOT NULL DEFAULT 0,
        next_attempt_at   INTEGER NOT NULL DEFAULT 0,
        last_error        TEXT,
        enqueued_at       INTEGER NOT NULL,
        PRIMARY KEY (message_id, emoji)
      );
      CREATE INDEX reaction_ops_due ON reaction_ops (next_attempt_at, enqueued_at);
    `);
  },
  // v4: attachments (server snapshot on the message) and files waiting to upload
  async (tx) => {
    await tx.exec(`
      ALTER TABLE messages ADD COLUMN attachments TEXT NOT NULL DEFAULT '[]';
      CREATE TABLE message_files (
        client_id         TEXT NOT NULL REFERENCES messages(client_id) ON DELETE CASCADE,
        position          INTEGER NOT NULL,
        local_uri         TEXT NOT NULL,
        file_name         TEXT NOT NULL,
        mime_type         TEXT NOT NULL,
        size_bytes        INTEGER NOT NULL,
        width             INTEGER,
        height            INTEGER,
        attachment_id     TEXT,
        PRIMARY KEY (client_id, position)
      );
    `);
  },
  // v5: notification feed cache (last page from the server) and read marks waiting to send
  async (tx) => {
    await tx.exec(`
      CREATE TABLE notifications (
        notification_id   TEXT PRIMARY KEY,
        kind              TEXT NOT NULL,
        conversation_id   TEXT NOT NULL,
        message_id        TEXT NOT NULL,
        actor_id          TEXT NOT NULL,
        preview           TEXT NOT NULL,
        created_at        TEXT NOT NULL,
        read_at           TEXT
      );
      CREATE INDEX notifications_created ON notifications(created_at DESC);
      CREATE TABLE notification_reads (
        id                INTEGER PRIMARY KEY AUTOINCREMENT,
        body              TEXT NOT NULL,
        attempts          INTEGER NOT NULL DEFAULT 0
      );
    `);
  },
  // v6: your notification level per conversation, and a change made here not yet sent
  async (tx) => {
    await tx.exec(`
      ALTER TABLE conversations ADD COLUMN notify_level TEXT NOT NULL DEFAULT 'all';
      ALTER TABLE conversations ADD COLUMN pending_notify_level TEXT;
    `);
  },
  // v7: message type and server metadata, so system messages (calls, ...) render offline
  async (tx) => {
    await tx.exec(`
      ALTER TABLE messages ADD COLUMN message_type TEXT NOT NULL DEFAULT 'text';
      ALTER TABLE messages ADD COLUMN metadata TEXT NOT NULL DEFAULT '{}';
    `);
  },
  // v8: scheduled meetings you are invited to, and RSVPs made offline
  async (tx) => {
    await tx.exec(`
      CREATE TABLE meetings (
        meeting_id      TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        starts_at       TEXT NOT NULL,
        ends_at         TEXT NOT NULL,
        status          TEXT NOT NULL,
        updated_at      TEXT NOT NULL,
        data            TEXT NOT NULL,
        pending_rsvp    TEXT
      );
      CREATE INDEX meetings_by_start ON meetings (starts_at);
    `);
  },
  // v9: voice and video clips recorded on this device keep their kind and length until uploaded
  async (tx) => {
    await tx.exec(`
      ALTER TABLE message_files ADD COLUMN recording TEXT;
      ALTER TABLE message_files ADD COLUMN duration_ms INTEGER;
    `);
  },
  // v10: pins and polls ride on the message. Messages pinned or voted on before this version
  // carry no newer change, so re-download history once to pick them up.
  async (tx) => {
    await tx.exec(`
      ALTER TABLE messages ADD COLUMN pinned TEXT;
      ALTER TABLE messages ADD COLUMN poll TEXT;
      UPDATE messages SET change_seq = 0 WHERE change_seq IS NOT NULL;
      UPDATE conversations SET cursor = 0;
    `);
  },
  // v11: announcement channels (only owners and moderators post)
  async (tx) => {
    await tx.exec(
      "ALTER TABLE conversations ADD COLUMN posting_policy TEXT NOT NULL DEFAULT 'everyone';",
    );
  },
  // v12: every other action works offline. `actions` is a durable queue of changes made on this
  // device (pins, saved messages, polls, tasks, approvals, scheduled messages), drained in order
  // after messages. `work_cache` keeps the server's copy of lists that do not ride on messages,
  // so they open offline; queued actions are overlaid on it when read. `id_map` links a record
  // created offline (local id) to the id the server gave it.
  async (tx) => {
    await tx.exec(`
      CREATE TABLE actions (
        id               TEXT PRIMARY KEY,
        kind             TEXT NOT NULL,
        target           TEXT NOT NULL,
        payload          TEXT NOT NULL,
        state            TEXT NOT NULL DEFAULT 'pending',
        attempts         INTEGER NOT NULL DEFAULT 0,
        next_attempt_at  INTEGER NOT NULL DEFAULT 0,
        last_error       TEXT,
        enqueued_at      INTEGER NOT NULL
      );
      CREATE INDEX actions_due ON actions (state, enqueued_at);
      CREATE INDEX actions_target ON actions (target);
      CREATE TABLE work_cache (
        kind             TEXT NOT NULL,
        id               TEXT NOT NULL,
        conversation_id  TEXT,
        data             TEXT NOT NULL,
        updated_at       TEXT NOT NULL,
        PRIMARY KEY (kind, id)
      );
      CREATE TABLE id_map (
        local_id         TEXT PRIMARY KEY,
        server_id        TEXT NOT NULL
      );
    `);
  },
  // v13: recurring meetings. An answer can cover the whole series ('series'); the other
  // meetings of that series then show it ('shadow') without sending it again. rsvp_seq keeps
  // answers in the order they were given.
  async (tx) => {
    await tx.exec(`
      ALTER TABLE meetings ADD COLUMN rsvp_scope TEXT;
      ALTER TABLE meetings ADD COLUMN rsvp_seq INTEGER;
    `);
  },
  // v14: private channels and groups can stop messages being forwarded out.
  async (tx) => {
    await tx.exec(
      'ALTER TABLE conversations ADD COLUMN allow_forwarding INTEGER NOT NULL DEFAULT 1;',
    );
  },
  // v15: SampConnect Network notifications (connection requests, accepts, follows) name the
  // person, since they may not be in the directory yet, and have no conversation (stored '').
  async (tx) => {
    await tx.exec(`
      ALTER TABLE notifications ADD COLUMN actor_name TEXT;
      ALTER TABLE notifications ADD COLUMN actor_avatar_url TEXT;
    `);
  },
  // v16: the chat picture shared by everyone in a conversation (JSON), and project guests
  // who can read but not post (issues #142, #144).
  async (tx) => {
    await tx.exec(`
      ALTER TABLE conversations ADD COLUMN background TEXT;
      ALTER TABLE conversations ADD COLUMN my_read_only INTEGER NOT NULL DEFAULT 0;
    `);
  },
  // v17: post notifications (likes, comments, reposts...) open the post.
  async (tx) => {
    await tx.exec('ALTER TABLE notifications ADD COLUMN post_id TEXT;');
  },
  // v18: Archived Chats and Favourites, private to you (docs/chat-spaces.md). The server's
  // value, plus a change made here and not sent yet (1 on, 0 off).
  async (tx) => {
    await tx.exec(`
      ALTER TABLE conversations ADD COLUMN my_archived_at TEXT;
      ALTER TABLE conversations ADD COLUMN pending_archive INTEGER;
      ALTER TABLE conversations ADD COLUMN my_favourite_at TEXT;
      ALTER TABLE conversations ADD COLUMN pending_favourite INTEGER;
      ALTER TABLE conversations ADD COLUMN created_by TEXT;
    `);
  },
  // v19: Delete chat (for me) and disappearing messages (docs/messaging.md).
  async (tx) => {
    await tx.exec(`
      ALTER TABLE conversations ADD COLUMN my_cleared_through INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE conversations ADD COLUMN my_deleted_at TEXT;
      ALTER TABLE conversations ADD COLUMN disappearing_seconds INTEGER;
    `);
  },
  // v20: a chat theme shared with everyone in the chat ("Apply for both", docs/chat-themes.md).
  async (tx) => {
    await tx.exec(`ALTER TABLE conversations ADD COLUMN shared_theme TEXT;`);
  },
  // v21: pinned chats on top of your list, private to you (docs/unified-app.md).
  async (tx) => {
    await tx.exec(`
      ALTER TABLE conversations ADD COLUMN my_pinned_at TEXT;
      ALTER TABLE conversations ADD COLUMN pending_pin INTEGER;
    `);
  },
  // v22: when a notification was dealt with (wished, done, decided, cleared): it leaves Home
  // and the "Needs you" list but stays in history (docs/home.md → Notification lifecycle).
  async (tx) => {
    await tx.exec(`ALTER TABLE notifications ADD COLUMN done_at TEXT;`);
  },
  // v23: group chats (docs/groups.md): icon, admins, owner, permissions and invite link, kept
  // together as JSON because they always change together (conversation:upsert).
  async (tx) => {
    await tx.exec(`ALTER TABLE conversations ADD COLUMN group_info TEXT;`);
  },
  // v24: your own view of a chat (marked unread, hidden, your name for it, your section), as
  // JSON like the server sends it (docs/messaging.md → Your chat list).
  async (tx) => {
    await tx.exec(`ALTER TABLE conversations ADD COLUMN my_view TEXT;`);
  },
  // v25: what else a notification opens (task, approval, call record, My Calendar event), so a
  // tap in Notifications opens the same screen as a tapped push.
  async (tx) => {
    await tx.exec(`ALTER TABLE notifications ADD COLUMN target TEXT;`);
  },
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export interface MigrationResult {
  fromVersion: number;
  toVersion: number;
  /** True when the cache could not be migrated and was rebuilt (unsent messages are preserved). */
  recovered: boolean;
}

/** Rows rescued from a broken cache before it is rebuilt. Only unsent work matters; the rest re-syncs. */
interface Salvage {
  messages: Record<string, unknown>[];
  outbox: Record<string, unknown>[];
  drafts: Record<string, unknown>[];
  actions: Record<string, unknown>[];
}

export async function migrate(db: SqlDriver): Promise<MigrationResult> {
  const fromVersion =
    (await db.get<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
  try {
    if (fromVersion > SCHEMA_VERSION) {
      throw new Error(`cache schema v${fromVersion} is newer than this app (v${SCHEMA_VERSION})`);
    }
    for (let v = fromVersion; v < SCHEMA_VERSION; v++) {
      await db.transaction(async (tx) => {
        await MIGRATIONS[v]!(tx);
        await tx.exec(`PRAGMA user_version = ${v + 1}`);
      });
    }
    return { fromVersion, toVersion: SCHEMA_VERSION, recovered: false };
  } catch (err) {
    await rebuildPreservingUnsent(db);
    return { fromVersion, toVersion: SCHEMA_VERSION, recovered: true };
  }
}

async function tryAll(db: SqlExecutor, sql: string): Promise<Record<string, unknown>[]> {
  try {
    return await db.all<Record<string, unknown>>(sql);
  } catch {
    return [];
  }
}

/**
 * Cache recovery: rescue queued/failed messages and drafts, drop everything,
 * recreate the schema from scratch and put the rescued rows back.
 * Server-confirmed data is not rescued; cursor sync downloads it again.
 */
export async function rebuildPreservingUnsent(db: SqlDriver): Promise<void> {
  const salvage: Salvage = {
    messages: await tryAll(
      db,
      `SELECT client_id, conversation_id, sender_id, text, mentions, reply_to, created_at FROM messages
       WHERE client_id IN (SELECT client_id FROM outbox) OR status IN ('queued','sending','failed')`,
    ),
    outbox: await tryAll(db, 'SELECT client_id, conversation_id, enqueued_at FROM outbox'),
    drafts: await tryAll(db, 'SELECT conversation_id, text, updated_at FROM drafts'),
    actions: await tryAll(db, 'SELECT * FROM actions'),
  };
  // Polls made offline wait in `actions`, not the outbox; never rescue one as a text message.
  if ((await tryAll(db, 'PRAGMA table_info(messages)')).some((c) => c.name === 'poll')) {
    const polls = new Set(
      (await tryAll(db, 'SELECT client_id FROM messages WHERE poll IS NOT NULL')).map((r) =>
        String(r.client_id),
      ),
    );
    salvage.messages = salvage.messages.filter((m) => !polls.has(String(m.client_id)));
  }
  const tables = await tryAll(
    db,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
  );
  await db.exec('PRAGMA foreign_keys = OFF');
  for (const t of tables)
    await db.exec(`DROP TABLE IF EXISTS "${String(t.name).replace(/"/g, '""')}"`);
  await db.exec('PRAGMA foreign_keys = ON');
  await db.transaction(async (tx) => {
    for (const m of MIGRATIONS) await m(tx);
    await tx.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    const now = Date.now();
    for (const m of salvage.messages) {
      await tx.run(
        `INSERT OR IGNORE INTO messages (client_id, conversation_id, sender_id, text, mentions, reply_to, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'queued', ?)`,
        [
          str(m.client_id),
          str(m.conversation_id),
          str(m.sender_id),
          str(m.text),
          str(m.mentions ?? '[]'),
          nullable(m.reply_to),
          str(m.created_at),
        ],
      );
      // Every rescued unsent message goes back into the queue, even if its outbox row was lost.
      await tx.run(
        `INSERT OR IGNORE INTO outbox (client_id, conversation_id, state, enqueued_at) VALUES (?, ?, 'pending', ?)`,
        [
          str(m.client_id),
          str(m.conversation_id),
          Number(salvage.outbox.find((o) => o.client_id === m.client_id)?.enqueued_at ?? now),
        ],
      );
    }
    for (const a of salvage.actions) {
      await tx.run(
        `INSERT OR IGNORE INTO actions (id, kind, target, payload, state, enqueued_at)
         VALUES (?, ?, ?, ?, 'pending', ?)`,
        [str(a.id), str(a.kind), str(a.target), str(a.payload), Number(a.enqueued_at ?? now)],
      );
    }
    for (const d of salvage.drafts) {
      await tx.run(
        'INSERT OR IGNORE INTO drafts (conversation_id, text, updated_at) VALUES (?, ?, ?)',
        [str(d.conversation_id), str(d.text), Number(d.updated_at ?? now)],
      );
    }
    await tx.run("INSERT OR REPLACE INTO kv (key, value) VALUES ('cache.recoveredAt', ?)", [
      new Date(now).toISOString(),
    ]);
  });
}

const str = (v: unknown): string => (v == null ? '' : String(v));
const nullable = (v: unknown): string | null => (v == null ? null : String(v));
