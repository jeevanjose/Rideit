import { randomInt, randomUUID } from 'node:crypto';
import { Router } from 'express';
import { googleMapsEnabled, nearbyPlaces, placePoint, roadLegDistances, roadRoute, suggestPlaces } from './maps.ts';
import { stopsAlongRoad, suggestedCorridor } from './route-stops.ts';
import { currentAccount, InputError, textValue } from './accounts.ts';
import type { Profile } from './accounts.ts';
import { db, digest, record, token, transaction } from './store.ts';
import { cachedOfferData, integrationStatus, invalidateOffers } from './integrations.ts';
import { notifyAccounts } from './realtime.ts';
import { answer } from './assistant.ts';

const cities: Record<string, [number, number]> = {
  Palakkad: [10.7867, 76.6548],
  Kochi: [9.98, 76.28], Thrissur: [10.52, 76.21], Kozhikode: [11.26, 75.78],
  Kottayam: [9.59, 76.52], Alappuzha: [9.50, 76.34], Kollam: [8.89, 76.59],
  Thiruvananthapuram: [8.52, 76.94],
};

type Offer = {
  id: string; owner: string; driver: string; organisation: string; plate: string; car: string;
  vehicleId?: string;
  from: string; to: string; stops: string[]; pickup: string; stopPickup?: string; date: string; departure: string; arrival: string;
  stopPickups?: Record<string, string>;
  roadLegMeters?: number[];
  seats: number; luggage: string; fuel: number; toll: number; active: boolean;
  exterior: string; interior: string; portrait: string;
};
type RidePoint = { label: string; lat?: number; lng?: number; placeId?: string };
type TripRequest = {
  id: string; offer: string; passenger: string; passengerName: string; pickup: string;
  from: string; to: string; seats: number; total: number; bid?: number;
  estimate?: ReturnType<typeof quote>;
  status: 'pending' | 'accepted' | 'declined' | 'arrived' | 'cancelled';
  boardingCode?: string;
  boardingAttempts?: number;
  boardingRetryAt?: number;
  stage?: 'approaching' | 'at_pickup' | 'in_progress';
  pickupPoint?: RidePoint;
  dropoffPoint?: RidePoint;
  messages: { by: string; text: string; at: number }[];
  location?: { lat: number; lng: number; updated: number };
  checkIns: string[];
  rating?: number; passengerRating?: number;
  driverReviewComment?: string; passengerReviewComment?: string;
  lastSos?: number; deviation?: boolean;
  shareHash?: string; shareExpires?: number;
};

function ridePoint(value: unknown): RidePoint | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object') throw new InputError('Invalid trip point.');
  const { label, lat, lng, placeId } = value as Record<string, unknown>;
  const name = textValue(label, 100);
  if (!name) throw new InputError('Enter a name for the trip point.');
  if (typeof placeId === 'string' && /^[\w-]{1,250}$/.test(placeId)) return { label: name, placeId };
  if (lat === undefined && lng === undefined) return { label: name };
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng) ||
      Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new InputError('Invalid trip point coordinates.');
  return { label: name, lat, lng };
}

const parse = <T>(value: unknown): T => JSON.parse(String(value)) as T;
const offers = () => db.prepare('SELECT payload FROM offers ORDER BY rowid DESC').all().map((row) => parse<Offer>(row.payload));
const byOffer = (id: string) => db.prepare('SELECT payload FROM requests WHERE offer = ?').all(id).map((row) => parse<TripRequest>(row.payload));
const getOffer = (id: string) => {
  const row = db.prepare('SELECT payload FROM offers WHERE id = ?').get(id);
  if (!row) throw new InputError('Ride unavailable.', 404);
  return parse<Offer>(row.payload);
};
const getRequest = (id: string) => {
  const row = db.prepare('SELECT payload FROM requests WHERE id = ?').get(id);
  if (!row) throw new InputError('Request unavailable.', 404);
  return parse<TripRequest>(row.payload);
};
const save = (trip: TripRequest) => db.prepare('UPDATE requests SET payload = ? WHERE id = ?').run(JSON.stringify(trip), trip.id);
const canBook = (id: string) => Boolean(db.prepare("SELECT id FROM accounts WHERE id = ? AND role = 'member' AND status = 'active'").get(id));
function requireBookingAccess(id: string) {
  if (!canBook(id)) throw new InputError('This account is restricted from new bookings and rides.', 403);
}

const route = (offer: Offer) => [offer.from, ...offer.stops, offer.to];
const coordinateFor = (city: string) => ({ lat: cities[city][0], lng: cities[city][1] });
const segment = (offer: Offer, from: string, to: string) => [route(offer).indexOf(from), route(offer).indexOf(to)];
function amount(value: unknown, max: number, minimum = 0) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > max) throw new InputError('Enter a valid amount or seat count.');
  return value;
}
function distance(from: string, to: string) {
  const [a, b] = cities[from];
  const [c, d] = cities[to];
  const rad = Math.PI / 180;
  const h = Math.sin((c - a) * rad / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin((d - b) * rad / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h)) * 1.25;
}

function deviation(offer: Offer, lat: number, lng: number) {
  const points = route(offer).map((city) => cities[city]);
  return points.slice(1).every(([endLat, endLng], index) => {
    const [startLat, startLng] = points[index];
    const x = (endLng - startLng) * 109;
    const y = (endLat - startLat) * 111;
    const px = (lng - startLng) * 109;
    const py = (lat - startLat) * 111;
    const projection = Math.max(0, Math.min(1, (px * x + py * y) / (x * x + y * y)));
    return Math.hypot(px - projection * x, py - projection * y) > 20;
  });
}

function quote(offer: Offer, from: string, to: string, seats: number) {
  const [start, end] = segment(offer, from, to);
  if (start < 0 || end <= start) throw new InputError('Choose pickup and drop-off in the order of travel.');
  const points = route(offer);
  const legs = offer.roadLegMeters ?? points.slice(1).map((city, index) => distance(points[index], city) * 1000);
  const segmentMeters = legs.slice(start, end).reduce((total, leg) => total + leg, 0);
  const routeMeters = legs.reduce((total, leg) => total + leg, 0);
  // Every offered passenger seat and the driver's seat have the same per-kilometre share.
  const fraction = segmentMeters / routeMeters * seats / (offer.seats + 1);
  const fuel = Math.round(offer.fuel * fraction * 100) / 100;
  const toll = Math.round(offer.toll * fraction * 100) / 100;
  return { distance: Math.round(segmentMeters / 100) / 10, routeDistance: Math.round(routeMeters / 100) / 10,
    distanceSource: offer.roadLegMeters ? 'road' : 'estimate', fuel, toll, total: Math.round((fuel + toll) * 100) / 100 };
}

function capacity(offer: Offer, from: string, to: string) {
  const [start, end] = segment(offer, from, to);
  const accepted = byOffer(offer.id).filter((trip) => trip.status === 'accepted' || trip.status === 'arrived');
  let remaining = offer.seats;
  for (let leg = start; leg < end; leg++) {
    const occupied = accepted.reduce((total, trip) => {
      const [on, off] = segment(offer, trip.from, trip.to);
      return total + (on <= leg && leg < off ? trip.seats : 0);
    }, 0);
    remaining = Math.min(remaining, offer.seats - occupied);
  }
  return remaining;
}

function visibleTrip(trip: TripRequest, viewer: string) {
  const { shareHash, shareExpires, boardingCode, boardingAttempts, boardingRetryAt, ...details } = trip;
  if (trip.status !== 'accepted') delete details.location;
  return { ...details, boardingRequired: Boolean(boardingCode),
    ...(viewer === trip.passenger && trip.status === 'accepted' && boardingCode ? { boardingCode } : {}) };
}

let cached: { expires: number; offers: Offer[] } | undefined;
let hits = 0;
let misses = 0;
let seatHits = 0;
let seatMisses = 0;
const seatCache = new Map<string, { expires: number; remaining: number }>();

function cachedCapacity(offer: Offer, from: string, to: string) {
  const key = JSON.stringify([offer.id, from, to]);
  const now = Date.now();
  const previous = seatCache.get(key);
  if (previous && previous.expires > now) {
    seatHits++;
    return previous.remaining;
  }
  seatMisses++;
  const remaining = capacity(offer, from, to);
  if (seatCache.size >= 500) seatCache.clear();
  seatCache.set(key, { expires: now + 15000, remaining });
  return remaining;
}

function cachedOffers() {
  if (cached && cached.expires > Date.now()) { hits++; return cached.offers; }
  misses++;
  const results = offers();
  cached = { expires: Date.now() + 15000, offers: results };
  return results;
}
function media(value: unknown) {
  const url = textValue(value, 500);
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) return parsed.href;
  } catch { /* Validate below. */ }
  throw new InputError('Use an HTTPS image link.');
}

const api = Router();

api.post('/assistant', async (request, response) => {
  const account = currentAccount(request);
  const input = request.body ?? {};
  const date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
  const resolveCity = (value: unknown) => Object.keys(cities)
    .find((city) => city.toLowerCase() === textValue(value, 40).toLowerCase());
  const validDate = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const validSeats = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 8;
  const search = input.search;
  const from = resolveCity(search?.from);
  const to = resolveCity(search?.to);
  const context = 'Today in Kerala: ' + date + '. Supported cities: ' + Object.keys(cities).join(', ') + '.' +
    (from && to && validDate(search.date) && validSeats(search.seats) ?
      ' Selected search: ' + from + ' to ' + to + ' on ' + search.date + ' for ' + search.seats + ' seats.' : '');

  response.json(await answer(account.id, input.messages, context, (name, args) => {
    if (name === 'find_rides') {
      const from = resolveCity(args.from);
      const to = resolveCity(args.to);
      const { seats, date: travelDate } = args;
      if (!from || !to || from === to || !validDate(travelDate) || !validSeats(seats)) {
        return { error: 'Use two distinct supported cities, a calendar date, and 1–8 seats.' };
      }
      const rides = cachedOffers().flatMap((offer) => {
        if (!offer.active || offer.owner === account.id || offer.date !== travelDate || !canBook(offer.owner)) return [];
        const [start, end] = segment(offer, from, to);
        if (start < 0 || end <= start) return [];
        return [{
          route: route(offer), departureCity: offer.from, departure: offer.departure, arrival: offer.arrival,
          arrivalCity: offer.to, seatsAvailable: cachedCapacity(offer, from, to), luggage: offer.luggage,
          estimatedContributionINR: quote(offer, from, to, seats).total,
        }];
      }).sort((first, second) => Number(second.seatsAvailable >= seats) - Number(first.seatsAvailable >= seats) ||
        first.estimatedContributionINR - second.estimatedContributionINR);
      return { from, to, date: travelDate, requestedSeats: seats, matchingOffers: rides.length, rides: rides.slice(0, 8) };
    }
    if (name === 'my_requests') {
      if (args.role !== 'all' && args.role !== 'passenger' && args.role !== 'driver') return { error: 'Select a valid role.' };
      const rows = db.prepare(`SELECT requests.payload AS trip, offers.payload AS ride
        FROM requests JOIN offers ON requests.offer = offers.id
        WHERE (? AND requests.passenger = ?) OR (? AND offers.owner = ?)
        ORDER BY requests.rowid DESC LIMIT 12`).all(Number(args.role !== 'driver'), account.id, Number(args.role !== 'passenger'), account.id);
      return { latestRequests: rows.map((row) => {
        const trip = parse<TripRequest>(row.trip);
        const ride = parse<Offer>(row.ride);
        return {
          role: trip.passenger === account.id ? 'passenger' : 'driver', from: trip.from, to: trip.to,
          date: ride.date, status: trip.status, stage: trip.stage, seats: trip.seats, contributionINR: trip.total,
          remainingSeatsOnSegment: cachedCapacity(ride, trip.from, trip.to),
        };
      }) };
    }
    if (name === 'my_offers') {
      return { latestOffers: cachedOffers().filter((offer) => offer.owner === account.id).slice(0, 12).map((offer) => ({
        route: route(offer), date: offer.date, departure: offer.departure, active: offer.active,
        seats: offer.seats, availableOnBusiestSegment: cachedCapacity(offer, offer.from, offer.to),
      })) };
    }
    return { error: 'Unknown rideit tool.' };
  }));
});

const mapsLimits = new Map<string, { times: number; until: number }>();
function limitMaps(id: string) {
  const now = Date.now();
  const previous = mapsLimits.get(id);
  const current = previous && previous.until > now ? previous : { times: 0, until: now + 60000 };
  if (mapsLimits.size >= 1000) for (const [owner, bucket] of mapsLimits) if (bucket.until <= now) mapsLimits.delete(owner);
  if (!mapsLimits.has(id) && mapsLimits.size >= 1000) throw new InputError('Maps are busy. Try again in a minute.', 429);
  if (++current.times > 30) throw new InputError('Maps request limit reached. Try again in a minute.', 429);
  mapsLimits.set(id, current);
}

api.get('/route-stops', async (request, response) => {
  const { id } = currentAccount(request);
  const from = textValue(request.query.from, 30);
  const to = textValue(request.query.to, 30);
  if (from === to || !Object.hasOwn(cities, from) || !Object.hasOwn(cities, to)) throw new InputError('Choose two different Kerala cities.');
  if (googleMapsEnabled) {
    limitMaps(id);
    const road = await roadRoute(coordinateFor(from), coordinateFor(to)).catch(() => null);
    const stops = road?.polyline ? stopsAlongRoad(road.polyline, cities, from, to) : undefined;
    if (stops) { response.json({ stops, source: 'road' }); return; }
  }
  response.json({ stops: suggestedCorridor(from, to), source: 'estimate' });
});

api.get('/places', async (request, response) => {
  const { id } = currentAccount(request);
  const query = textValue(request.query.query, 120);
  const session = textValue(request.query.session, 36);
  if (!googleMapsEnabled || query.length < 3) { response.json([]); return; }
  if (!/^[\w-]{8,36}$/.test(session)) throw new InputError('Open a new place search.');
  limitMaps(id);
  response.json(await suggestPlaces(query, session));
});

api.post('/places/nearby', async (request, response) => {
  const { id } = currentAccount(request);
  const { lat, lng } = request.body ?? {};
  if (typeof lat !== 'number' || typeof lng !== 'number' ||
    !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new InputError('Provide valid latitude and longitude.');
  }
  limitMaps(id);
  response.json(await nearbyPlaces({ lat, lng }));
});

api.get('/places/:id', async (request, response) => {
  const { id } = currentAccount(request);
  const session = textValue(request.query.session, 36);
  if (!/^[\w-]{8,36}$/.test(session) || !/^[\w-]{1,250}$/.test(request.params.id)) throw new InputError('Invalid place selection.');
  limitMaps(id);
  response.json(await placePoint(request.params.id, session));
});

api.get('/requests/:id/route', async (request, response) => {
  const account = currentAccount(request);
  const trip = getRequest(request.params.id);
  if (trip.passenger !== account.id && getOffer(trip.offer).owner !== account.id) throw new InputError('Request unavailable.', 404);
  const leg = trip.stage === 'in_progress' ? 'dropoff' : 'pickup';
  if (!googleMapsEnabled || trip.status !== 'accepted' || !trip.location || Date.now() - trip.location.updated > 90000) {
    response.json({ leg, route: null }); return;
  }
  const point = leg === 'dropoff' ? trip.dropoffPoint : trip.pickupPoint;
  const target = point?.placeId ? { placeId: point.placeId } : point?.lat !== undefined && point.lng !== undefined ? { lat: point.lat, lng: point.lng } :
    (leg === 'dropoff' ? (point?.label ?? trip.to) + ', ' + trip.to : trip.pickup + ', ' + trip.from) + ', Kerala, India';
  limitMaps(account.id);
  response.json({ leg, route: await roadRoute(trip.location, target) });
});
api.get('/offers', async (request, response) => {
  const account = currentAccount(request);
  const from = textValue(request.query.from, 30);
  const to = textValue(request.query.to, 30);
  const date = textValue(request.query.date, 10);
  const count = Number(request.query.count ?? 1);
  if (!Number.isInteger(count) || count < 1 || count > 8) throw new InputError('Select 1–8 seats.');
  const result = (await cachedOfferData(cachedOffers)).flatMap<Offer & { mine: boolean; available: number; quote: ReturnType<typeof quote> | null }>((offer) => {
    if (offer.owner === account.id) return [{ ...offer, mine: true, available: cachedCapacity(offer, offer.from, offer.to), quote: null }];
    if (!offer.active || offer.date !== date || !canBook(offer.owner)) return [];
    const [start, end] = segment(offer, from, to);
    if (start < 0 || end <= start) return [];
    const available = cachedCapacity(offer, from, to);
    return available >= count || request.query.includeFull === 'true' ?
      [{ ...offer, mine: false, available, quote: quote(offer, from, to, count) }] : [];
  });
  const ratings = db.prepare(`SELECT offers.owner AS owner,
      AVG(json_extract(requests.payload, '$.rating')) AS rating, COUNT(json_extract(requests.payload, '$.rating')) AS count
      FROM requests JOIN offers ON requests.offer = offers.id GROUP BY offers.owner`).all();
  const byDriver = new Map(ratings.map((row) => [row.owner, row]));
  response.json(result.map((offer) => ({
    ...offer, rating: byDriver.get(offer.owner)?.rating ?? null, ratingCount: byDriver.get(offer.owner)?.count ?? 0,
  })));
});

api.get('/offers/:id/driver', (request, response) => {
  const viewer = currentAccount(request);
  const offer = getOffer(request.params.id);
  if ((!offer.active || !canBook(offer.owner)) && offer.owner !== viewer.id &&
      !byOffer(offer.id).some((trip) => trip.passenger === viewer.id &&
        (trip.status === 'accepted' || trip.status === 'arrived'))) {
    throw new InputError('Driver profile unavailable.', 404);
  }
  const row = db.prepare('SELECT profile FROM accounts WHERE id = ?').get(offer.owner);
  if (typeof row?.profile !== 'string') throw new InputError('Driver profile unavailable.', 404);
  const profile = parse<Profile>(row.profile);
  const vehicle = profile.vehicles.find((item) => offer.vehicleId ? item.id === offer.vehicleId : item.plate === offer.plate);
  const stats = db.prepare(`SELECT COUNT(DISTINCT CASE WHEN json_extract(requests.payload, '$.status') = 'arrived'
      THEN offers.id END) AS completed, AVG(json_extract(requests.payload, '$.rating')) AS rating,
      COUNT(json_extract(requests.payload, '$.rating')) AS ratingCount
    FROM offers JOIN requests ON requests.offer = offers.id WHERE offers.owner = ?`).get(offer.owner);
  response.json({
    name: profile.name, city: profile.city || offer.from, organisation: profile.organisation,
    photo: profile.photo || offer.portrait, coverPhoto: vehicle?.coverPhoto || offer.exterior,
    coverOriginal: vehicle?.coverOriginal,
    interiorPhoto: vehicle?.interiorPhoto || offer.interior, car: offer.car, plate: offer.plate,
    photos: (vehicle?.photos ?? [vehicle?.interiorPhoto || offer.interior]).filter(Boolean),
    completed: stats?.completed ?? 0, rating: stats?.rating ?? null, ratingCount: stats?.ratingCount ?? 0,
  });
});

api.post('/offers', async (request, response) => {
  const owner = currentAccount(request);
  requireBookingAccess(owner.id);
  const input = request.body ?? {};
  const vehicle = owner.profile.vehicles.find((item) => item.id === input.vehicle);
  if (!vehicle) throw new InputError('Save a vehicle in your profile before publishing.');
  const from = textValue(input.from, 30);
  const to = textValue(input.to, 30);
  const stop = textValue(input.stop, 30);
  const date = textValue(input.date, 10);
  const departure = textValue(input.departure, 5);
  const arrival = textValue(input.arrival, 5);
  const pickup = textValue(input.pickup, 100);
  const stopPickup = textValue(input.stopPickup, 100);
  if (input.pickups !== undefined && (!Array.isArray(input.pickups) || input.pickups.length > 4)) {
    throw new InputError('Add up to four intermediate pickups.');
  }
  const pickups: { city: string; landmark: string }[] = input.pickups === undefined ?
    (stop ? [{ city: stop, landmark: stopPickup }] : []) :
    input.pickups.map((item: { city?: unknown; landmark?: unknown } | null) => ({
      city: textValue(item?.city, 30), landmark: textValue(item?.landmark, 100),
    }));
  const times = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const points = [from, ...pickups.map((item) => item.city), to];
  if (!points.every((city) => Object.hasOwn(cities, city)) || new Set(points).size !== points.length ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      !times.test(departure) || !times.test(arrival) || departure >= arrival || !pickup || pickups.some((item) => !item.landmark)) {
    throw new InputError('Check the route, schedule and highway pickup landmark.');
  }
  const seats = amount(input.seats, vehicle.seats, 1);
  const fuel = amount(input.fuel, 50000, 1);
  const toll = amount(input.toll, 20000);
  if (googleMapsEnabled) limitMaps(owner.id);
  const roadLegMeters = await roadLegDistances(points.map(coordinateFor)).catch(() => undefined);
  requireBookingAccess(currentAccount(request).id);
  const offer: Offer = {
    id: randomUUID(), owner: owner.id, driver: owner.profile.name, organisation: owner.profile.organisation, vehicleId: vehicle.id,
    plate: vehicle.plate, car: vehicle.model, from, to, stops: pickups.map((item) => item.city), pickup,
    stopPickup: pickups[0]?.landmark, stopPickups: Object.fromEntries(pickups.map((item) => [item.city, item.landmark])), date, departure, arrival,
    seats, roadLegMeters, luggage: input.boot === true ? 'Boot space available' : 'No boot space',
    fuel, toll, active: true,
    interior: media(input.interior), exterior: media(input.exterior), portrait: media(input.portrait),
  };
  transaction(() => {
    db.prepare('INSERT INTO offers VALUES (?, ?, ?)').run(offer.id, owner.id, JSON.stringify(offer));
    record(owner.id, 'offer_published');
  });
  cached = undefined;
  await invalidateOffers();
  response.status(201).json(offer);
});

api.patch('/offers/:id', async (request, response) => {
  const account = currentAccount(request);
  const offer = getOffer(request.params.id);
  if (offer.owner !== account.id) throw new InputError('Ride unavailable.', 404);
  if (typeof request.body?.active !== 'boolean') throw new InputError('Choose whether to receive requests.');
  if (request.body.active) requireBookingAccess(account.id);
  offer.active = request.body.active;
  db.prepare('UPDATE offers SET payload = ? WHERE id = ?').run(JSON.stringify(offer), offer.id);
  cached = undefined;
  await invalidateOffers();
  response.json(offer);
});

api.get('/requests', (request, response) => {
  const account = currentAccount(request);
  const rows = db.prepare('SELECT requests.payload AS trip, offers.payload AS ride FROM requests JOIN offers ON requests.offer = offers.id WHERE requests.passenger = ? OR offers.owner = ? ORDER BY requests.rowid DESC')
    .all(account.id, account.id);
  response.json(rows.map((row) => {
    const trip = parse<TripRequest>(row.trip);
    const ride = parse<Offer>(row.ride);
    return { ...visibleTrip(trip, account.id), ride, seatsLeft: cachedCapacity(ride, trip.from, trip.to) };
  }));
});

api.post('/requests', (request, response) => {
  const account = currentAccount(request);
  requireBookingAccess(account.id);
  const input = request.body ?? {};
  const trip = transaction(() => {
    const offer = getOffer(textValue(input.offer, 40));
    if (!offer.active || offer.owner === account.id || !canBook(offer.owner)) throw new InputError('This ride is unavailable for requests.', 409);
    const from = textValue(input.from, 40);
    const to = textValue(input.to, 40);
    const seats = amount(input.seats, offer.seats, 1);
    const estimate = quote(offer, from, to, seats);
    if (capacity(offer, from, to) < seats) throw new InputError('Requests full for the selected seats on this segment.', 409);
    if (byOffer(offer.id).some((entry) => entry.passenger === account.id && (entry.status === 'pending' || entry.status === 'accepted'))) {
      throw new InputError('You already have a request for this ride.', 409);
    }
    const pickup = textValue(input.pickup, 100);
    if (!pickup) throw new InputError('Enter a pickup landmark within your chosen city.');
    const pickupPoint = ridePoint(input.pickupPoint);
    const dropoffPoint = ridePoint(input.dropoffPoint);
    if (pickupPoint && pickupPoint.label !== pickup) throw new InputError('The pickup pin and landmark must match.');
    const bid = input.bid === undefined ? undefined : amount(input.bid, Math.floor(estimate.total), 1);
    const trip: TripRequest = {
      id: randomUUID(), offer: offer.id, passenger: account.id, passengerName: account.profile.name,
      from, to, pickup, pickupPoint, dropoffPoint, seats, bid, estimate, total: bid ?? estimate.total, status: 'pending', messages: [], checkIns: [],
    };
    db.prepare('INSERT INTO requests VALUES (?, ?, ?, ?)').run(trip.id, offer.id, account.id, JSON.stringify(trip));
    record(account.id, 'request_created');
    return trip;
  });
  notifyAccounts(getOffer(trip.offer).owner, account.id);
  response.status(201).json(trip);
});

api.post('/requests/:id/action', (request, response) => {
  const account = currentAccount(request);
  const input = request.body ?? {};
  const result = transaction(() => {
    const trip = getRequest(request.params.id);
    const offer = getOffer(trip.offer);
    const driver = offer.owner === account.id;
    if (!driver && trip.passenger !== account.id) throw new InputError('Request unavailable.', 404);
    let share: string | undefined;
    switch (input.kind) {
      case 'accept':
      case 'decline':
        if (!driver || trip.status !== 'pending') throw new InputError('This request cannot be changed.', 409);
        if (input.kind === 'accept') {
          requireBookingAccess(account.id);
          requireBookingAccess(trip.passenger);
        }
        if (input.kind === 'accept' && !offer.active) throw new InputError('Resume this ride before accepting requests.', 409);
        if (input.kind === 'accept' && capacity(offer, trip.from, trip.to) < trip.seats) throw new InputError('Requests full for the selected seats on this segment.', 409);
        trip.status = input.kind === 'accept' ? 'accepted' : 'declined';
        if (trip.status === 'accepted') {
          trip.stage = 'approaching';
          trip.boardingCode = String(randomInt(100000, 1000000));
        }
        break;
      case 'cancel':
        if (driver || (trip.status !== 'pending' && trip.status !== 'accepted') || trip.stage === 'in_progress') {
          throw new InputError('Passengers can cancel before boarding.', 409);
        }
        trip.status = 'cancelled';
        delete trip.stage;
        delete trip.boardingCode;
        delete trip.boardingAttempts;
        delete trip.boardingRetryAt;
        delete trip.location;
        delete trip.shareHash;
        delete trip.shareExpires;
        break;
      case 'pickup_arrived':
        if (!driver || trip.status !== 'accepted' || (trip.stage && trip.stage !== 'approaching')) {
          throw new InputError('Only the driver can mark arrival at pickup.', 409);
        }
        trip.stage = 'at_pickup';
        break;
      case 'trip_started': {
        if (!driver || trip.status !== 'accepted' || trip.stage !== 'at_pickup') {
          throw new InputError('Confirm arrival at pickup before starting the trip.', 409);
        }
        if (trip.boardingCode) {
          const now = Date.now();
          if (trip.boardingRetryAt && trip.boardingRetryAt > now) throw new InputError('Too many attempts. Try again in five minutes.', 429);
          if (trip.boardingRetryAt) { delete trip.boardingRetryAt; trip.boardingAttempts = 0; }
          if (textValue(input.code, 12) !== trip.boardingCode) {
            trip.boardingAttempts = (trip.boardingAttempts ?? 0) + 1;
            if (trip.boardingAttempts >= 5) trip.boardingRetryAt = now + 300000;
            save(trip);
            return { boardingError: true as const };
          }
          delete trip.boardingCode;
          delete trip.boardingAttempts;
          delete trip.boardingRetryAt;
        }
        trip.stage = 'in_progress';
        break;
      }
      case 'message': {
        const message = textValue(input.text, 400);
        if (!message || trip.status === 'declined' || trip.status === 'cancelled' || trip.messages.length >= 120) throw new InputError('Message unavailable for this request.');
        trip.messages.push({ by: account.id, text: message, at: Date.now() });
        break;
      }
      case 'location': {
        const { lat, lng } = input;
        if (!driver || trip.status !== 'accepted') throw new InputError('Location is only shared for accepted trips.', 403);
        if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng) ||
            Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new InputError('Invalid coordinates.');
        trip.location = { lat, lng, updated: Date.now() };
        if (process.env.MONGODB_URI) {
          db.prepare('INSERT INTO gps_outbox VALUES (?, ?, ?, ?, ?)').run(randomUUID(), offer.id, lat, lng, trip.location.updated);
        }
        const outside = deviation(offer, lat, lng);
        for (const other of byOffer(offer.id)) {
          if (other.status !== 'accepted') continue;
          if (outside && !other.deviation) record(other.passenger, 'route_corridor_alert');
          if (other.id === trip.id) continue;
          other.location = trip.location;
          other.deviation = outside;
          save(other);
        }
        if (outside && !trip.deviation) record(offer.owner, 'route_corridor_alert');
        trip.deviation = outside;
        break;
      }
      case 'checkin': {
        const city = textValue(input.city, 30);
        if (driver || trip.status !== 'accepted' || (trip.stage && trip.stage !== 'in_progress') ||
            city !== trip.to) throw new InputError('Confirm your drop-off after the driver starts the trip.', 409);
        trip.checkIns.push(city);
        if (city === trip.to) { trip.status = 'arrived'; delete trip.location; delete trip.shareHash; delete trip.shareExpires; }
        break;
      }
      case 'sos':
        if (trip.status !== 'accepted') throw new InputError('SOS check-in requires an accepted trip.', 409);
        trip.lastSos = Date.now();
        record(driver ? trip.passenger : offer.owner, 'trip_sos_received');
        break;
      case 'rate': {
        if (trip.status !== 'arrived' || (driver ? trip.passengerRating : trip.rating)) {
          throw new InputError('You can review your trip partner once after drop-off.', 409);
        }
        const rating = amount(input.rating, 5, 1);
        const comment = textValue(input.comment, 400);
        if (driver) {
          trip.passengerRating = rating;
          trip.passengerReviewComment = comment;
        } else {
          trip.rating = rating;
          trip.driverReviewComment = comment;
        }
        db.prepare('INSERT INTO review_outbox(id, ride, rating, time, reviewer_role, comment) VALUES (?, ?, ?, ?, ?, ?)')
          .run(driver ? trip.id + ':driver' : trip.id, offer.id, rating, Date.now(), driver ? 'driver' : 'passenger', comment || null);
        break;
      }
      case 'share':
        if (driver || trip.status !== 'accepted') throw new InputError('Share an accepted trip as the passenger.', 403);
        share = token();
        trip.shareHash = digest(share);
        trip.shareExpires = Date.now() + 2 * 60 * 60 * 1000;
        break;
      default: throw new InputError('Unknown trip action.');
    }
    save(trip);
    if (input.kind !== 'location' && input.kind !== 'message') record(account.id, 'trip_' + input.kind);
    return { trip: visibleTrip(trip, account.id), share };
  });
  if ('boardingError' in result) throw new InputError('Incorrect boarding code. Ask the passenger for their code.', 409);
  if (input.kind === 'accept' || input.kind === 'cancel') seatCache.clear();
  const offer = getOffer(result.trip.offer);
  const additional = input.kind === 'location' ? byOffer(offer.id).filter((trip) => trip.status === 'accepted').map((trip) => trip.passenger) : [];
  notifyAccounts(offer.owner, result.trip.passenger, ...additional);
  response.json(result);
});

api.get('/metrics', (request, response) => {
  const account = currentAccount(request);
  response.json({ cache: { hits, misses, seatHits, seatMisses }, integrations: integrationStatus(),
    activity: db.prepare('SELECT kind, time FROM events WHERE owner = ? ORDER BY id DESC LIMIT 25').all(account.id) });
});

api.get('/campaign', (request, response) => {
  currentAccount(request);
  const title = textValue(process.env.SPONSOR_TITLE, 60);
  const detail = textValue(process.env.SPONSOR_DETAIL, 120);
  response.json(title && detail ? { title, detail } : null);
});

api.get('/shared/:key', (request, response) => {
  if (!/^[\w-]{43}$/.test(request.params.key)) throw new InputError('Trip link unavailable.', 404);
  const row = db.prepare("SELECT payload FROM requests WHERE json_extract(payload, '$.shareHash') = ?").get(digest(request.params.key));
  const trip = row && parse<TripRequest>(row.payload);
  if (!trip || trip.status !== 'accepted' || (trip.shareExpires ?? 0) < Date.now()) throw new InputError('Trip link expired.', 404);
  const location = trip.location;
  const details = location ? `<p>Updated ${new Date(location.updated).toISOString()}</p><a rel="noreferrer" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(location.lat + ',' + location.lng)}">View latest position in Google Maps</a>` :
    '<p>Waiting for the driver to share a location.</p>';
  response.set('Referrer-Policy', 'no-referrer').send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="10"><title>rideit shared trip</title><main><h1>rideit shared trip</h1><p>${trip.from} → ${trip.to}</p>${details}</main></html>`);
});

export default api;

