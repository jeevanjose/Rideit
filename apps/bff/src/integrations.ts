import { createClient } from 'redis';
import { MongoClient } from 'mongodb';
import { db } from './store.ts';
import { observeIntegration, startIncidentDelivery } from './incidents.ts';

const namespace = process.env.REDIS_PREFIX || 'ridemate-local';
const redis = process.env.REDIS_URL ? createClient({ url: process.env.REDIS_URL, disableOfflineQueue: true,
  socket: { connectTimeout: 2000, reconnectStrategy: (attempt) => Math.min(5000, 500 * (attempt + 1)) } }) : undefined;
const mongo = process.env.MONGODB_URI ? new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 2500 }) : undefined;
let mongoReady = false;
let gpsDocumentsSynced = 0;
let reviewDocumentsSynced = 0;
const mongoDb = mongo?.db(process.env.MONGODB_DATABASE || 'ridemate');
const docs = mongoDb?.collection<{
  _id: string; ride: string; type: 'Point'; coordinates: [number, number]; recordedAt: Date; expiresAt: Date;
}>('trip_positions');
const reviews = mongoDb?.collection<{
  _id: string; ride: string; request: string; reviewerRole: 'passenger' | 'driver';
  reviewedRole: 'driver' | 'passenger'; rating: number; recordedAt?: Date; comment?: string;
}>('trip_reviews');
const offerKey = namespace + ':offers';

const alertTimes = new Map<string, number>();
function alert(component: string) {
  const now = Date.now();
  if (now - (alertTimes.get(component) ?? 0) < 60000) return;
  alertTimes.set(component, now);
  console.error(JSON.stringify({ level: 'error', event: 'integration_unavailable', component, time: new Date().toISOString() }));
}

export function integrationStatus() {
  return {
    redis: redis ? (redis.isReady ? 'connected' : 'unavailable') : 'disabled',
    mongo: mongo ? (mongoReady ? 'connected' : 'unavailable') : 'disabled',
    gpsDocumentsSynced,
    reviewDocumentsSynced,
  };
}

export async function cachedOfferData<T>(load: () => T): Promise<T> {
  if (!redis?.isReady) return load();
  try {
    const previous = await redis.get(offerKey);
    if (previous) return JSON.parse(previous) as T;
    const data = load();
    await redis.set(offerKey, JSON.stringify(data), { EX: 15, NX: true });
    return data;
  } catch { alert('redis_cache'); return load(); }
}

export async function invalidateOffers() {
  if (!redis?.isReady) return;
  try { await redis.del(offerKey); } catch { alert('redis_cache'); }
}

async function deliver() {
  if (redis?.isReady) {
    try {
      const previous = db.prepare("SELECT cursor FROM sync_offsets WHERE stream = 'booking'").get();
      const cursor = Number(previous?.cursor ?? 0);
      const events = db.prepare('SELECT * FROM booking_changes WHERE id > ? ORDER BY id LIMIT 75').all(cursor);
      for (const event of events) {
        await redis.xAdd(namespace + ':booking-changes', '*', {
          eventId: String(event.id), requestId: String(event.request), status: String(event.status), at: String(event.time),
        });
        db.prepare("INSERT INTO sync_offsets VALUES ('booking', ?) ON CONFLICT(stream) DO UPDATE SET cursor = excluded.cursor").run(event.id ?? 0);
      }
    } catch { alert('redis_stream'); }
  }
  if (docs && reviews) {
    try {
      const earliest = Date.now() - 24 * 60 * 60 * 1000;
      db.prepare('DELETE FROM gps_outbox WHERE time < ?').run(earliest);
      if (!mongoReady) {
        await docs.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
        await docs.createIndex({ ride: 1, recordedAt: 1 });
        await reviews.updateMany({ reviewerRole: { $exists: false } }, [
          { $set: { request: '$_id', reviewerRole: 'passenger', reviewedRole: 'driver' } },
        ]);
        await reviews.createIndex({ request: 1, reviewerRole: 1 });
      }
      const points = db.prepare('SELECT * FROM gps_outbox ORDER BY time LIMIT 75').all();
      for (const point of points) {
        const id = String(point.id);
        await docs.updateOne({ _id: id }, { $setOnInsert: {
          ride: String(point.ride), type: 'Point', coordinates: [Number(point.lng), Number(point.lat)],
          recordedAt: new Date(Number(point.time)), expiresAt: new Date(Number(point.time) + 24 * 60 * 60 * 1000),
        } }, { upsert: true });
        db.prepare('DELETE FROM gps_outbox WHERE id = ?').run(id);
        gpsDocumentsSynced++;
      }
      for (const review of db.prepare('SELECT * FROM review_outbox ORDER BY time LIMIT 75').all()) {
        const id = String(review.id);
        const driver = review.reviewer_role === 'driver';
        await reviews.updateOne({ _id: id }, {
          $set: { request: id.split(':')[0], reviewerRole: driver ? 'driver' : 'passenger',
            reviewedRole: driver ? 'passenger' : 'driver' },
          $setOnInsert: {
            ride: String(review.ride), rating: Number(review.rating),
            ...(review.time ? { recordedAt: new Date(Number(review.time)) } : {}),
            ...(typeof review.comment === 'string' ? { comment: review.comment } : {}),
          },
        }, { upsert: true });
        db.prepare('DELETE FROM review_outbox WHERE id = ?').run(id);
        reviewDocumentsSynced++;
      }
      mongoReady = true;
      observeIntegration('mongo', true);
    } catch { mongoReady = false; observeIntegration('mongo', false); alert('mongo_trip_sync'); }
  }
}

export function startIntegrations() {
  startIncidentDelivery();
  if (redis) {
    redis.on('error', () => { if (!redis.isReady) observeIntegration('redis', false); });
    redis.on('reconnecting', () => observeIntegration('redis', false));
    redis.on('ready', () => {
      observeIntegration('redis', true);
      void invalidateOffers();
    });
    void redis.connect().catch(() => observeIntegration('redis', false));
  }
  if (!redis && !mongo) return;
  async function tick() {
    try { await deliver(); }
    finally { setTimeout(() => void tick(), 2000).unref(); }
  }
  void tick();
}

