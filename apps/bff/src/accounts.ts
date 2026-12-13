import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import type { Request } from 'express';
import { db, digest, nextPublicId, token, transaction } from './store.ts';
import { disconnectAccount } from './realtime.ts';

export type Vehicle = { id: string; plate: string; model: string; seats: number; coverPhoto?: string;
  coverOriginal?: string; interiorPhoto?: string; photos?: string[] };
export type Profile = { name: string; email: string; phone: string; address: string; organisation: string;
  referral: string; referralCode: string; vehicles: Vehicle[]; photo?: string; city?: string };
export type AccountStatus = 'active' | 'restricted' | 'disabled';
type Account = { id: string; password: string; profile: string; role: 'member' | 'admin'; status: AccountStatus;
  public_id: string | null; created_at: number | null };
const adminEmail = 'admin@rideit.com';

export class InputError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function textValue(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

const number = (value: unknown) => textValue(value, 24).replace(/[()\s-]/g, '').replace(/^(\+91|91)(?=\d{10}$)/, '');
const passwordOf = (value: unknown) => typeof value === 'string' && value.length >= 8 && value.length <= 128 ? value : '';
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function photoValue(value: unknown, previous?: string) {
  if (value === undefined) return previous;
  if (value === '') return undefined;
  if (typeof value !== 'string' || value.length > 90000 ||
    !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(value) || (value.length - 23) % 4 !== 0) {
    throw new InputError('Choose a smaller JPEG photo.');
  }
  const bytes = Buffer.from(value.slice(23), 'base64');
  if (bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw new InputError('The photo is incomplete.');
  return value;
}

function parseProfile(input: Record<string, unknown>, previous?: Profile): Profile {
  const name = textValue(input.name, 80);
  const email = textValue(input.email, 150).toLowerCase();
  const phone = number(input.phone);
  const address = textValue(input.address, 240);
  const organisation = textValue(input.organisation, 100);
  const referral = previous?.referral ?? textValue(input.referral, 30).toUpperCase();
  if (!name || !emailPattern.test(email) || !/^\d{10}$/.test(phone) || !address || !organisation) {
    throw new InputError('Enter your name, email, 10-digit phone number, address, and organisation.');
  }
  if (referral && !previous) {
    const known = db.prepare("SELECT id FROM accounts WHERE json_extract(profile, '$.referralCode') = ?").get(referral);
    if (!known) throw new InputError('That referral code is unavailable.');
  }
  if (!Array.isArray(input.vehicles) || input.vehicles.length > 8) throw new InputError('Add up to eight vehicles.');
  const plates = new Set<string>();
  const ids = new Set<string>();
  const vehicles = input.vehicles.map((vehicle: unknown) => {
    if (!vehicle || typeof vehicle !== 'object') throw new InputError('Invalid vehicle.');
    const details = vehicle as Record<string, unknown>;
    const plate = textValue(details.plate, 20).toUpperCase().replace(/[\s-]/g, '');
    const model = textValue(details.model, 70);
    const seats = details.seats;
    if (!/^[A-Z0-9]{6,12}$/.test(plate) || !model || typeof seats !== 'number' ||
        !Number.isInteger(seats) || seats < 1 || seats > 8 || plates.has(plate)) {
      throw new InputError('Provide a unique vehicle number, model and 1–8 passenger seats per vehicle.');
    }
    plates.add(plate);
    const suppliedId = textValue(details.id, 40);
    const id = previous?.vehicles.some((item) => item.id === suppliedId) ? suppliedId : randomUUID();
    if (ids.has(id)) throw new InputError('Each vehicle must have its own ID.');
    ids.add(id);
    const saved = previous?.vehicles.find((item) => item.id === id);
    const photos = details.photos;
    if (photos !== undefined && (!Array.isArray(photos) || photos.length > 3 ||
      photos.some((photo) => typeof photo !== 'string'))) throw new InputError('Add up to three vehicle photos besides the cover.');
    const coverPhoto = photoValue(details.coverPhoto, saved?.coverPhoto);
    const coverOriginal = coverPhoto ? photoValue(details.coverOriginal, coverPhoto === saved?.coverPhoto ? saved?.coverOriginal : undefined) : undefined;
    return { id, plate, model, seats, coverPhoto, coverOriginal,
      interiorPhoto: photos === undefined ? photoValue(details.interiorPhoto, saved?.interiorPhoto) : undefined,
      photos: photos === undefined ? saved?.photos : photos.map((photo) => photoValue(photo) ?? '') };
  });
  return { name, email, phone, address, organisation, referral,
    referralCode: previous?.referralCode ?? randomBytes(6).toString('hex').toUpperCase(), vehicles,
    photo: photoValue(input.photo, previous?.photo),
    city: input.city === undefined ? previous?.city : textValue(input.city, 70) };
}

const derive = (password: string, salt: string) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
    (error, key) => error ? reject(error) : resolve(key));
});

export async function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + (await derive(password, salt)).toString('hex');
}

export async function bootstrapAdmin(password: string) {
  if (password.length < 16 || password.length > 128) throw new InputError('Set an admin password of 16–128 characters.');
  const hash = await passwordHash(password);
  transaction(() => {
    if (db.prepare('SELECT id FROM accounts WHERE email = ? OR role = ?').get(adminEmail, 'admin')) {
      throw new InputError('An administrator or reserved email already exists.');
    }
    const id = randomUUID();
    const profile: Profile = { name: 'rideit administrator', email: adminEmail, phone: '', address: '',
      organisation: 'rideit', referral: '', referralCode: '', vehicles: [] };
    db.prepare('INSERT INTO accounts (id, email, phone, password, recovery, profile, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      id, adminEmail, 'admin:' + id, hash, digest(token()), JSON.stringify(profile), 'admin', Date.now());
  });
}

function loginSession(owner: string) {
  const value = token();
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(value), owner, Date.now() + 12 * 60 * 60 * 1000);
  return value;
}

export function accountForToken(value: unknown) {
  if (typeof value !== 'string' || !/^[\w-]{43}$/.test(value)) throw new InputError('Sign in to continue.', 401);
  const account = db.prepare('SELECT accounts.* FROM sessions JOIN accounts ON accounts.id = sessions.owner WHERE token = ? AND expires > ?')
    .get(digest(value), Date.now()) as Account | undefined;
  if (!account || account.status === 'disabled') throw new InputError('Your session expired. Sign in again.', 401);
  return { id: account.id, profile: JSON.parse(account.profile) as Profile,
    role: account.role, status: account.status, session: digest(value), publicId: account.public_id, createdAt: account.created_at };
}

export function currentAccount(request: Request) {
  return accountForToken(request.get('authorization')?.match(/^Bearer ([\w-]{43})$/)?.[1]);
}

const attempts = new Map<string, { count: number; expires: number }>();
const auth = Router();
auth.use(['/login', '/admin-login', '/register', '/recover', '/password'], (request, _response, next) => {
  const now = Date.now();
  for (const [key, item] of attempts) if (item.expires <= now) attempts.delete(key);
  const key = request.ip || 'local';
  const item = attempts.get(key) ?? { count: 0, expires: now + 10 * 60 * 1000 };
  attempts.set(key, item);
  if (item.count++ >= 24) return next(new InputError('Too many attempts. Try again in ten minutes.', 429));
  next();
});

auth.post('/register', async (request, response) => {
  const profile = parseProfile(request.body ?? {});
  if (profile.email === adminEmail) throw new InputError('This email is reserved.', 409);
  const password = passwordOf(request.body?.password);
  if (!password) throw new InputError('Use a password of 8–128 characters.');
  const id = randomUUID();
  const recovery = token();
  const hash = await passwordHash(password);
  const account = transaction(() => {
    if (db.prepare('SELECT id FROM accounts WHERE email = ? OR phone = ?').get(profile.email, profile.phone)) {
      throw new InputError('An account already uses that email or phone number.', 409);
    }
    const publicId = nextPublicId();
    const createdAt = Date.now();
    db.prepare('INSERT INTO accounts (id, email, phone, password, recovery, profile, public_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, profile.email, profile.phone, hash, digest(recovery), JSON.stringify(profile), publicId, createdAt);
    return { publicId, createdAt, token: loginSession(id) };
  });
  response.status(201).json({ id, profile, role: 'member', ...account, recovery });
});

auth.post(['/login', '/admin-login'], async (request, response) => {
  const identifier = textValue(request.body?.identifier, 150);
  const password = passwordOf(request.body?.password);
  if (!identifier || !password) throw new InputError('Check your email or phone and password.', 401);
  const account = db.prepare('SELECT * FROM accounts WHERE email = ? OR phone = ?').get(identifier.toLowerCase(), number(identifier)) as Account | undefined;
  const [salt, hash] = account?.password.split(':') ?? ['00000000000000000000000000000000', '00'.repeat(64)];
  const key = await derive(password, salt);
  if (!timingSafeEqual(key, Buffer.from(hash, 'hex')) || !account) throw new InputError('Check your email or phone and password.', 401);
  const latest = db.prepare('SELECT * FROM accounts WHERE id = ? AND password = ?').get(account.id, account.password) as Account | undefined;
  if (!latest || latest.status === 'disabled' || (request.path === '/admin-login' && latest.role !== 'admin')) {
    throw new InputError('Check your email or phone and password.', 401);
  }
  response.json({ id: latest.id, profile: JSON.parse(latest.profile), role: latest.role, token: loginSession(latest.id),
    publicId: latest.public_id, createdAt: latest.created_at });
});

auth.post('/recover', async (request, response) => {
  const recovery = textValue(request.body?.recovery, 43);
  const password = passwordOf(request.body?.password);
  if (!/^[\w-]{43}$/.test(recovery) || !password) throw new InputError('Enter your saved recovery code and a new password of at least 8 characters.');
  const hash = await passwordHash(password);
  const next = token();
  transaction(() => {
    const owner = db.prepare("SELECT id FROM accounts WHERE recovery = ? AND role = 'member' AND status <> 'disabled'").get(digest(recovery));
    if (typeof owner?.id !== 'string') throw new InputError('This recovery code is invalid or was already used.');
    db.prepare('UPDATE accounts SET password = ?, recovery = ? WHERE id = ?').run(hash, digest(next), owner.id);
    db.prepare('DELETE FROM sessions WHERE owner = ?').run(owner.id);
  });
  response.json({ recovery: next });
});

auth.get('/me', (request, response) => {
  const { id, profile, role, publicId, createdAt } = currentAccount(request);
  response.json({ id, profile, role, publicId, createdAt });
});

auth.patch('/me', (request, response) => {
  const { id, profile: previous, role, publicId, createdAt } = currentAccount(request);
  if (role === 'admin') throw new InputError('Manage administrator credentials from the local setup.', 403);
  const profile = parseProfile(request.body ?? {}, previous);
  if (profile.email === adminEmail) throw new InputError('This email is reserved.', 409);
  if (db.prepare('SELECT id FROM accounts WHERE (email = ? OR phone = ?) AND id <> ?').get(profile.email, profile.phone, id)) {
    throw new InputError('An account already uses that email or phone number.', 409);
  }
  db.prepare('UPDATE accounts SET email = ?, phone = ?, profile = ? WHERE id = ?').run(profile.email, profile.phone, JSON.stringify(profile), id);
  response.json({ id, profile, role, publicId, createdAt });
});

auth.patch('/password', async (request, response) => {
  const account = currentAccount(request);
  const current = passwordOf(request.body?.currentPassword);
  const next = passwordOf(request.body?.newPassword);
  const minimum = account.role === 'admin' ? 16 : 8;
  if (!current || !next || next.length < minimum || current === next) {
    throw new InputError('Enter your current password and a different new password of ' + minimum + '–128 characters.');
  }
  const row = db.prepare('SELECT password FROM accounts WHERE id = ?').get(account.id);
  const previous = String(row?.password);
  const [salt, expected] = previous.split(':');
  if (!expected || !timingSafeEqual(await derive(current, salt), Buffer.from(expected, 'hex'))) {
    throw new InputError('The current password is incorrect.', 403);
  }
  const hash = await passwordHash(next);
  transaction(() => {
    currentAccount(request);
    const result = db.prepare('UPDATE accounts SET password = ? WHERE id = ? AND password = ?').run(hash, account.id, previous);
    if (!result.changes) throw new InputError('The password changed. Sign in again.', 409);
    db.prepare('DELETE FROM sessions WHERE owner = ? AND token <> ?').run(account.id, account.session);
  });
  disconnectAccount(account.id, account.session);
  response.sendStatus(204);
});

auth.post('/logout', (request, response) => {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(currentAccount(request).session);
  response.sendStatus(204);
});

export default auth;

