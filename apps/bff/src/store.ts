import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomInt } from 'node:crypto';

export const db = new DatabaseSync(process.env.DATABASE_PATH || 'ridemate.sqlite', { timeout: 3000 });
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, phone TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL, recovery TEXT UNIQUE NOT NULL, profile TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admin_audit (
    id INTEGER PRIMARY KEY, actor TEXT NOT NULL REFERENCES accounts(id),
    target TEXT NOT NULL REFERENCES accounts(id), action TEXT NOT NULL, time INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS support_tickets (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id),
    subject TEXT NOT NULL, complaint TEXT NOT NULL, photo TEXT, created INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS support_replies (
    id INTEGER PRIMARY KEY, ticket TEXT NOT NULL REFERENCES support_tickets(id),
    author TEXT NOT NULL REFERENCES accounts(id), message TEXT NOT NULL, created INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS support_ticket_owner ON support_tickets(owner, created);
  CREATE INDEX IF NOT EXISTS support_reply_ticket ON support_replies(ticket, id);
  CREATE TABLE IF NOT EXISTS offers (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id), payload TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY, offer TEXT NOT NULL REFERENCES offers(id),
    passenger TEXT NOT NULL REFERENCES accounts(id), payload TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, time INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS booking_changes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, request TEXT NOT NULL, status TEXT NOT NULL, time INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sync_offsets (stream TEXT PRIMARY KEY, cursor INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS service_incidents (
    id INTEGER PRIMARY KEY, component TEXT NOT NULL, opened_at INTEGER NOT NULL, resolved_at INTEGER
  );
  CREATE UNIQUE INDEX IF NOT EXISTS open_service_incident ON service_incidents(component) WHERE resolved_at IS NULL;
  CREATE TABLE IF NOT EXISTS incident_notifications (
    id INTEGER PRIMARY KEY, incident INTEGER NOT NULL REFERENCES service_incidents(id),
    state TEXT NOT NULL, created_at INTEGER NOT NULL, next_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
    sent_at INTEGER, failed_at INTEGER, UNIQUE(incident, state)
  );
  CREATE TABLE IF NOT EXISTS gps_outbox (
    id TEXT PRIMARY KEY, ride TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, time INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS review_outbox (
    id TEXT PRIMARY KEY, ride TEXT NOT NULL, rating INTEGER NOT NULL, time INTEGER NOT NULL,
    reviewer_role TEXT NOT NULL DEFAULT 'passenger', comment TEXT
  );
  CREATE TRIGGER IF NOT EXISTS request_created AFTER INSERT ON requests BEGIN
    INSERT INTO booking_changes(request, status, time)
      VALUES (new.id, json_extract(new.payload, '$.status'), unixepoch() * 1000);
  END;
  CREATE TRIGGER IF NOT EXISTS request_state_changed AFTER UPDATE OF payload ON requests
    WHEN json_extract(new.payload, '$.status') != json_extract(old.payload, '$.status')
    BEGIN
      INSERT INTO booking_changes(request, status, time)
        VALUES (new.id, json_extract(new.payload, '$.status'), unixepoch() * 1000);
    END;
`);
transaction(() => {
  const accounts = db.prepare('PRAGMA table_info(accounts)').all();
  if (!accounts.some((column) => column.name === 'role')) {
    db.exec("ALTER TABLE accounts ADD COLUMN role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('member','admin'))");
  }
  if (!accounts.some((column) => column.name === 'status')) {
    db.exec("ALTER TABLE accounts ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','restricted','disabled'))");
  }
  if (!accounts.some((column) => column.name === 'public_id')) db.exec('ALTER TABLE accounts ADD COLUMN public_id TEXT');
  if (!accounts.some((column) => column.name === 'created_at')) db.exec('ALTER TABLE accounts ADD COLUMN created_at INTEGER');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS accounts_public_id ON accounts(public_id)');
  for (const account of db.prepare("SELECT id FROM accounts WHERE role = 'member' AND public_id IS NULL").all()) {
    db.prepare('UPDATE accounts SET public_id = ? WHERE id = ?').run(nextPublicId(), account.id);
  }
  const columns = db.prepare('PRAGMA table_info(review_outbox)').all();
  if (!columns.some((column) => column.name === 'reviewer_role')) {
    db.exec(`ALTER TABLE review_outbox ADD COLUMN reviewer_role TEXT NOT NULL DEFAULT 'passenger';
      ALTER TABLE review_outbox ADD COLUMN comment TEXT;
      INSERT OR IGNORE INTO review_outbox(id, ride, rating, time)
      SELECT id, offer, json_extract(payload, '$.rating'), 0
      FROM requests WHERE json_extract(payload, '$.rating') BETWEEN 1 AND 5;`);
  }
});

// Call inside the same write transaction that saves the ID.
export function nextPublicId() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const size = alphabet.length ** 2;
  const start = alphabet.indexOf('R') * alphabet.length + alphabet.indexOf('D');
  const count = db.prepare('SELECT COUNT(*) AS total FROM accounts WHERE public_id >= ? AND public_id <= ?');
  const exists = db.prepare('SELECT 1 FROM accounts WHERE public_id = ?');

  for (let offset = 0; offset < size; offset++) {
    const index = (start + offset) % size;
    const prefix = alphabet[Math.floor(index / alphabet.length)] + alphabet[index % alphabet.length];
    const floor = prefix + '0000';
    const ceiling = prefix + '9999';
    if (count.get(floor, ceiling)?.total === 10000) continue;
    const format = (suffix: number) => prefix + String(suffix).padStart(4, '0');
    for (let trial = 0; trial < 12; trial++) {
      const candidate = format(randomInt(10000));
      if (!exists.get(candidate)) return candidate;
    }
    const used = new Set(db.prepare('SELECT public_id FROM accounts WHERE public_id BETWEEN ? AND ?')
      .all(floor, ceiling).map((row) => row.public_id));
    const available = Array.from({ length: 10000 }, (_, suffix) => format(suffix)).filter((id) => !used.has(id));
    return available[randomInt(available.length)];
  }
  throw new Error('No public account IDs remain.');
}
export const token = () => randomBytes(32).toString('base64url');
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const record = (owner: string, kind: string) =>
  db.prepare('INSERT INTO events(owner, kind, time) VALUES (?, ?, ?)').run(owner, kind, Date.now());

export function transaction<T>(work: () => T) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const value = work();
    db.exec('COMMIT');
    return value;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

