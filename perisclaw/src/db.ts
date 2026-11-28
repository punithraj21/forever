import { DatabaseSync } from "node:sqlite";

export const db = new DatabaseSync(process.env.DB_PATH ?? "perisclaw.db");

db.exec(`
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  chat TEXT NOT NULL,
  chat_name TEXT,
  from_me INTEGER NOT NULL,
  sender TEXT,
  body TEXT NOT NULL,
  ts INTEGER NOT NULL,
  processed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS commitments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id TEXT NOT NULL,
  chat TEXT NOT NULL,
  chat_name TEXT,
  direction TEXT NOT NULL CHECK (direction IN ('i_owe','owed_to_me')),
  who TEXT,
  what TEXT NOT NULL,
  due TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL
);
`);

export type Commitment = {
  id: number; chat: string; chat_name: string | null;
  direction: "i_owe" | "owed_to_me"; who: string | null;
  what: string; due: string | null; status: string; created_at: number;
};

export function saveMessage(m: { id: string; chat: string; chatName?: string; fromMe: boolean; sender?: string; body: string; ts: number }) {
  db.prepare(
    "INSERT OR IGNORE INTO messages (id,chat,chat_name,from_me,sender,body,ts) VALUES (?,?,?,?,?,?,?)",
  ).run(m.id, m.chat, m.chatName ?? null, m.fromMe ? 1 : 0, m.sender ?? null, m.body, m.ts);
}

export function pendingChats(quietSeconds: number): string[] {
  const cutoff = Math.floor(Date.now() / 1000) - quietSeconds;
  return (db.prepare(
    "SELECT chat FROM messages WHERE processed=0 GROUP BY chat HAVING MAX(ts) <= ?",
  ).all(cutoff) as { chat: string }[]).map((r) => r.chat);
}

export function unprocessed(chat: string) {
  return db.prepare("SELECT * FROM messages WHERE chat=? AND processed=0 ORDER BY ts").all(chat) as any[];
}

export function recentContext(chat: string, limit = 15) {
  return (db.prepare("SELECT * FROM messages WHERE chat=? AND processed=1 ORDER BY ts DESC LIMIT ?").all(chat, limit) as any[]).reverse();
}

export function markProcessed(ids: string[]) {
  const s = db.prepare("UPDATE messages SET processed=1 WHERE id=?");
  for (const id of ids) s.run(id);
}

export function addCommitment(c: Omit<Commitment, "id" | "status" | "created_at"> & { message_id: string }) {
  db.prepare(
    "INSERT INTO commitments (message_id,chat,chat_name,direction,who,what,due,created_at) VALUES (?,?,?,?,?,?,?,?)",
  ).run(c.message_id, c.chat, c.chat_name, c.direction, c.who, c.what, c.due, Math.floor(Date.now() / 1000));
}

export function openCommitments(chat?: string) {
  return (chat
    ? db.prepare("SELECT * FROM commitments WHERE status='open' AND chat=? ORDER BY created_at").all(chat)
    : db.prepare("SELECT * FROM commitments WHERE status='open' ORDER BY (due IS NULL), due, created_at").all()) as Commitment[];
}

export function setStatus(id: number, status: "open" | "done" | "dropped") {
  db.prepare("UPDATE commitments SET status=? WHERE id=?").run(status, id);
}
