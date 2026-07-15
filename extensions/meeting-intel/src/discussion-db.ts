// Structured discussion records: who a discussion was with, when, what topic, and what was
// concluded. Not append-only (unlike jarvis-policy's audit log) - a discussion record is a fact
// that can be corrected, so update/delete by id are supported, mirroring agent-proposal-db.ts's
// CRUD shape. idx_discussion_records_person exists so a future proactive-recap feature can look
// up "all past discussions with person X" without a schema migration.
import { getDb } from "./db.js";

export type DiscussionSource = "owner-explicit" | "agent-inferred";

export type DiscussionRecord = {
  id: number;
  personName: string;
  discussionDate: string;
  topic: string;
  conclusion: string;
  rawTranscript?: string;
  source: DiscussionSource;
  sessionKey?: string;
  createdAt: string;
  updatedAt?: string;
};

export type DiscussionQueryFilter = {
  personName?: string;
  dateFrom?: string;
  dateTo?: string;
  topicKeyword?: string;
  limit?: number;
};

let initialized = false;

function hasColumn(tableName: string, columnName: string): boolean {
  const rows = getDb().prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return rows.some((row) => row.name === columnName);
}

function ensureSchema(): void {
  if (initialized) {
    return;
  }
  const opened = getDb();
  opened.exec(`
    CREATE TABLE IF NOT EXISTS discussion_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      person_name TEXT NOT NULL,
      discussion_date TEXT NOT NULL,
      topic TEXT NOT NULL,
      conclusion TEXT NOT NULL,
      source TEXT NOT NULL,
      session_key TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_discussion_records_person ON discussion_records(person_name);
    CREATE INDEX IF NOT EXISTS idx_discussion_records_date ON discussion_records(discussion_date);
  `);
  // Added after the initial release: holds the full, untruncated live-capture transcript
  // alongside the (possibly summarized-and-truncated) conclusion, so a slow/unreliable
  // summarizer step never loses source material - conclusion stays the best-effort summary.
  if (!hasColumn("discussion_records", "raw_transcript")) {
    opened.exec(`ALTER TABLE discussion_records ADD COLUMN raw_transcript TEXT`);
  }
  initialized = true;
}

function rowToRecord(row: {
  id: number;
  person_name: string;
  discussion_date: string;
  topic: string;
  conclusion: string;
  raw_transcript: string | null;
  source: string;
  session_key: string | null;
  created_at: string;
  updated_at: string | null;
}): DiscussionRecord {
  return {
    id: row.id,
    personName: row.person_name,
    discussionDate: row.discussion_date,
    topic: row.topic,
    conclusion: row.conclusion,
    rawTranscript: row.raw_transcript ?? undefined,
    source: row.source as DiscussionSource,
    sessionKey: row.session_key ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? undefined,
  };
}

export function createDiscussionRecord(input: {
  personName: string;
  discussionDate: string;
  topic: string;
  conclusion: string;
  rawTranscript?: string;
  source?: DiscussionSource;
  sessionKey?: string;
}): DiscussionRecord {
  ensureSchema();
  const createdAt = new Date().toISOString();
  const source = input.source ?? "owner-explicit";
  const result = getDb()
    .prepare(
      `INSERT INTO discussion_records
        (person_name, discussion_date, topic, conclusion, raw_transcript, source, session_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.personName,
      input.discussionDate,
      input.topic,
      input.conclusion,
      input.rawTranscript ?? null,
      source,
      input.sessionKey ?? null,
      createdAt,
    );
  return {
    id: Number(result.lastInsertRowid),
    personName: input.personName,
    discussionDate: input.discussionDate,
    topic: input.topic,
    conclusion: input.conclusion,
    rawTranscript: input.rawTranscript,
    source,
    sessionKey: input.sessionKey,
    createdAt,
  };
}

/** Distinct person names on file, used as the candidate list for fuzzy-matching calendar
 * event text against known discussion history (proactive pre-meeting recap). */
export function listKnownPersonNames(): string[] {
  ensureSchema();
  const rows = getDb()
    .prepare("SELECT DISTINCT person_name FROM discussion_records ORDER BY person_name")
    .all() as Array<{
    person_name: string;
  }>;
  return rows.map((r) => r.person_name);
}

export function queryDiscussionRecords(filter: DiscussionQueryFilter): DiscussionRecord[] {
  ensureSchema();
  const clauses: string[] = [];
  const args: (string | number)[] = [];
  if (filter.personName) {
    clauses.push("person_name LIKE ?");
    args.push(`%${filter.personName}%`);
  }
  if (filter.dateFrom) {
    clauses.push("discussion_date >= ?");
    args.push(filter.dateFrom);
  }
  if (filter.dateTo) {
    clauses.push("discussion_date <= ?");
    args.push(filter.dateTo);
  }
  if (filter.topicKeyword) {
    clauses.push("(topic LIKE ? OR conclusion LIKE ?)");
    args.push(`%${filter.topicKeyword}%`, `%${filter.topicKeyword}%`);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const limit = Math.min(Math.max(filter.limit ?? 20, 1), 100);
  const rows = getDb()
    .prepare(
      `SELECT * FROM discussion_records ${where} ORDER BY discussion_date DESC, id DESC LIMIT ?`,
    )
    .all(...args, limit);
  return (rows as Parameters<typeof rowToRecord>[0][]).map(rowToRecord);
}

export function getDiscussionRecord(id: number): DiscussionRecord | undefined {
  ensureSchema();
  const row = getDb().prepare("SELECT * FROM discussion_records WHERE id = ?").get(id) as
    | Parameters<typeof rowToRecord>[0]
    | undefined;
  return row ? rowToRecord(row) : undefined;
}

export function updateDiscussionRecord(
  id: number,
  patch: Partial<{
    personName: string;
    discussionDate: string;
    topic: string;
    conclusion: string;
  }>,
): DiscussionRecord | undefined {
  ensureSchema();
  const existing = getDiscussionRecord(id);
  if (!existing) {
    return undefined;
  }
  const updatedAt = new Date().toISOString();
  getDb()
    .prepare(
      `UPDATE discussion_records
       SET person_name = ?, discussion_date = ?, topic = ?, conclusion = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      patch.personName ?? existing.personName,
      patch.discussionDate ?? existing.discussionDate,
      patch.topic ?? existing.topic,
      patch.conclusion ?? existing.conclusion,
      updatedAt,
      id,
    );
  return getDiscussionRecord(id);
}

export function deleteDiscussionRecord(id: number): boolean {
  ensureSchema();
  const result = getDb().prepare("DELETE FROM discussion_records WHERE id = ?").run(id);
  return result.changes > 0;
}
