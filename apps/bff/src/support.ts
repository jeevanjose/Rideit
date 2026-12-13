import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { currentAccount, InputError, photoValue, textValue } from './accounts.ts';
import type { Profile } from './accounts.ts';
import { db, record, transaction } from './store.ts';

const support = Router();
const summaries = `SELECT t.id, t.subject, t.created,
  EXISTS(SELECT 1 FROM support_replies r WHERE r.ticket = t.id) AS answered`;

support.get('/tickets', (request, response) => {
  const account = currentAccount(request);
  const page = Number(request.query.page ?? 0);
  if (!Number.isSafeInteger(page) || page < 0 || page > 100000) throw new InputError('Invalid page.');
  const offset = page * 20;
  const rows = account.role === 'admin' ?
    db.prepare(`${summaries}, json_extract(a.profile, '$.name') AS name
      FROM support_tickets t JOIN accounts a ON a.id = t.owner ORDER BY t.created DESC, t.rowid DESC LIMIT 21 OFFSET ?`).all(offset) :
    db.prepare(`${summaries} FROM support_tickets t WHERE t.owner = ?
      ORDER BY t.created DESC, t.rowid DESC LIMIT 21 OFFSET ?`).all(account.id, offset);
  response.json({ tickets: rows.slice(0, 20), hasMore: rows.length > 20 });
});

support.post('/tickets', (request, response) => {
  const { id: owner, role } = currentAccount(request);
  if (role !== 'member') throw new InputError('Use a member account to submit a support ticket.', 403);
  const subject = textValue(request.body?.subject, 100);
  const complaint = textValue(request.body?.complaint, 2000);
  if (!subject || !complaint) throw new InputError('Enter a subject and describe the issue.');
  const photo = photoValue(request.body?.photo);
  const id = randomUUID();
  const created = Date.now();
  transaction(() => {
    const recent = db.prepare('SELECT COUNT(*) AS total FROM support_tickets WHERE owner = ? AND created >= ?')
      .get(owner, created - 86400000);
    if (Number(recent?.total) >= 20) throw new InputError('You have reached the daily support ticket limit.', 429);
    db.prepare('INSERT INTO support_tickets VALUES (?, ?, ?, ?, ?, ?)').run(id, owner, subject, complaint, photo ?? null, created);
    record(owner, 'support_ticket_created');
  });
  response.status(201).json({ id });
});

support.get('/tickets/:id', (request, response) => {
  const account = currentAccount(request);
  const ticket = db.prepare(`SELECT t.id, t.subject, t.complaint, t.photo, t.created, a.profile
    FROM support_tickets t JOIN accounts a ON a.id = t.owner
    WHERE t.id = ? AND (t.owner = ? OR ? = 'admin')`).get(request.params.id, account.id, account.role);
  if (!ticket) throw new InputError('Support ticket unavailable.', 404);
  const { profile, ...details } = ticket;
  const replies = db.prepare('SELECT id, message, created FROM support_replies WHERE ticket = ? ORDER BY id').all(request.params.id);
  if (account.role === 'admin') {
    const { name, email, phone, photo } = JSON.parse(String(profile)) as Profile;
    response.json({ ...details, customer: { name, email, phone, photo }, replies });
  } else response.json({ ...details, replies });
});

support.post('/tickets/:id/replies', (request, response) => {
  const account = currentAccount(request);
  if (account.role !== 'admin') throw new InputError('Administrator access required.', 403);
  const message = textValue(request.body?.message, 2000);
  if (!message) throw new InputError('Enter a reply.');
  const reply = transaction(() => {
    const ticket = db.prepare('SELECT owner FROM support_tickets WHERE id = ?').get(request.params.id);
    if (!ticket) throw new InputError('Support ticket unavailable.', 404);
    const created = Date.now();
    const result = db.prepare('INSERT INTO support_replies(ticket, author, message, created) VALUES (?, ?, ?, ?)')
      .run(request.params.id, account.id, message, created);
    record(String(ticket.owner), 'support_ticket_replied');
    return { id: Number(result.lastInsertRowid), message, created };
  });
  response.status(201).json(reply);
});

export default support;
