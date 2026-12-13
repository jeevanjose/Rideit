import { Router } from 'express';
import { currentAccount, InputError, passwordHash, textValue } from './accounts.ts';
import type { AccountStatus, Profile } from './accounts.ts';
import { disconnectAccount } from './realtime.ts';
import { incidentReport } from './incidents.ts';
import { db, digest, token, transaction } from './store.ts';

const admin = Router();
admin.use((request, response, next) => {
  const account = currentAccount(request);
  if (account.role !== 'admin') throw new InputError('Administrator access required.', 403);
  response.locals.adminId = account.id;
  next();
});

admin.get('/incidents', (_request, response) => {
  response.json(incidentReport());
});

type Member = { id: string; status: AccountStatus; profile: string };
function summary(row: Member) {
  const { name, email, phone, city, organisation, vehicles } = JSON.parse(row.profile) as Profile;
  return { id: row.id, status: row.status, name, email, phone, city, organisation,
    vehicles: vehicles.map(({ plate, model, seats }) => ({ plate, model, seats })) };
}

admin.get('/users', (request, response) => {
  const page = Number(request.query.page ?? 0);
  if (!Number.isSafeInteger(page) || page < 0 || page > 100000) throw new InputError('Invalid page.');
  const query = '%' + textValue(request.query.q, 100).replace(/[\\%_]/g, '\\$&') + '%';
  const rows = db.prepare(`SELECT id, status, profile FROM accounts WHERE role = 'member'
    AND (email LIKE ? ESCAPE '\\' OR json_extract(profile, '$.name') LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')
    ORDER BY email LIMIT 26 OFFSET ?`).all(query, query, query, page * 25) as Member[];
  response.json({ users: rows.slice(0, 25).map(summary), hasMore: rows.length > 25 });
});

admin.patch('/users/:id', async (request, response) => {
  const actor = String(response.locals.adminId);
  const id = request.params.id;
  const { action, status, password, name, city, organisation } = request.body ?? {};
  if (action !== 'status' && action !== 'profile' && action !== 'password') throw new InputError('Choose an account action.');
  if (action === 'status' && status !== 'active' && status !== 'restricted' && status !== 'disabled') {
    throw new InputError('Choose an account status.');
  }
  if (action === 'password' && (typeof password !== 'string' || password.length < 12 || password.length > 128)) {
    throw new InputError('Use a new password of 12–128 characters.');
  }
  const hash = action === 'password' ? await passwordHash(password) : undefined;
  const member = transaction(() => {
    if (!db.prepare("SELECT id FROM accounts WHERE id = ? AND role = 'member'").get(id)) throw new InputError('User unavailable.', 404);
    if (action === 'status') db.prepare('UPDATE accounts SET status = ? WHERE id = ?').run(status, id);
    if (action === 'profile') {
      const nextName = textValue(name, 80);
      const nextOrganisation = textValue(organisation, 100);
      if (!nextName || !nextOrganisation) throw new InputError('Enter the name and organisation.');
      db.prepare("UPDATE accounts SET profile = json_set(profile, '$.name', ?, '$.organisation', ?, '$.city', ?) WHERE id = ?")
        .run(nextName, nextOrganisation, textValue(city, 70), id);
    }
    if (hash) db.prepare('UPDATE accounts SET password = ?, recovery = ? WHERE id = ?').run(hash, digest(token()), id);
    if (hash || (action === 'status' && status === 'disabled')) db.prepare('DELETE FROM sessions WHERE owner = ?').run(id);
    db.prepare('INSERT INTO admin_audit(actor, target, action, time) VALUES (?, ?, ?, ?)')
      .run(actor, id, action === 'status' ? 'status:' + status : action, Date.now());
    return db.prepare('SELECT id, status, profile FROM accounts WHERE id = ?').get(id) as Member;
  });
  if (hash || (action === 'status' && status === 'disabled')) disconnectAccount(id);
  response.json(summary(member));
});

export default admin;
