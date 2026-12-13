import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import test from 'node:test';

test('credentials, trips, Gemini tools, recovery and administrator access', { timeout: 60000 }, async (t) => {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  const stub = `const { pathToFileURL } = await import('node:url');
  const { bootstrapAdmin } = await import(pathToFileURL(process.cwd() + '/dist/accounts.js'));
  await bootstrapAdmin('local-test-admin-password');
  globalThis.fetch = async (url, options) => {
    if (url.includes(':generateContent')) {
      if (options.headers['x-goog-api-key'] !== 'mock-gemini-key') throw new Error('Expected Gemini key');
      const body = JSON.parse(options.body);
      const previous = body.contents.at(-1).parts;
      if (!previous[0].functionResponse) return Response.json({ candidates: [{ content: { role: 'model', parts: [
        { thoughtSignature: 'kept', functionCall: { id: 'ride-call', name: 'find_rides',
          args: { from: 'Palakkad', to: 'Kozhikode', date: '2026-12-30', seats: 1 } } },
        { functionCall: { id: 'requests-call', name: 'my_requests', args: { role: 'all' } } }
      ] } }] });
      const [rides, requests] = previous.map((part) => part.functionResponse);
      if (body.contents.at(-2).parts[0].thoughtSignature !== 'kept' || rides.id !== 'ride-call') throw new Error('Lost tool metadata');
      if (rides.response.rides[0].seatsAvailable !== 3) throw new Error('Incorrect available seats');
      const trips = requests.response.latestRequests;
      if (trips.length !== 2 || trips.some((trip) => trip.role !== 'passenger' || trip.from !== 'Palakkad' && trip.status !== 'declined')) throw new Error('Unscoped requests');
      if (JSON.stringify(trips).match(/boardingCode|pickupPoint|phone|messages/)) throw new Error('Private data reached the model');
      return Response.json({ candidates: [{ content: { role: 'model', parts: [{ text: 'Three seats are available.' }] } }] });
    }
    if (options.headers['X-Goog-Api-Key'] !== 'mock-maps-key') throw new Error('Expected test key');
    if (url.includes('places:autocomplete')) return Response.json({ suggestions: [
      { placePrediction: { placeId: 'test_place', text: { text: 'Test Station' } } }
    ] });
    if (url.includes('/places/test_place')) return Response.json({
      formattedAddress: 'Test Station', location: { latitude: 10.44, longitude: 76.25 }
    });
    const data = JSON.parse(options.body);
    const target = data.destination.location.latLng;
    if (options.headers['X-Goog-FieldMask'] === 'routes.legs.distanceMeters') {
      const lengths = data.intermediates.length === 2 ? [85000, 65000, 150000] : [85000, 120000];
      return Response.json({ routes: [{ legs: lengths.map(distanceMeters => ({ distanceMeters })) }] });
    }
    return Response.json({ routes: [{ duration: target.latitude === 10.44 ? '120s' : '1800s',
      distanceMeters: 1000, polyline: { encodedPolyline: target.latitude === 11.26 ? '_f|{@_mqpM_nhBntL_poCn~rA' : 'mock-line' } }] });
  };`;
  const service = spawn(process.execPath, ['--import=data:text/javascript,' + encodeURIComponent(stub), 'dist/index.js'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATABASE_PATH: ':memory:', REDIS_URL: '', MONGODB_URI: '',
      GOOGLE_MAPS_SERVER_API_KEY: 'mock-maps-key', GEMINI_API_KEY: 'mock-gemini-key', GEMINI_MODEL: 'mock-model' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => service.kill());
  const base = 'http://127.0.0.1:' + port;
  const ready = new Promise((resolve, reject) => {
    let errors = '';
    service.stdout.on('data', (data) => { if (String(data).includes('BFF listening')) resolve(); });
    service.stderr.on('data', (data) => { errors += String(data); });
    service.on('exit', (code) => reject(new Error('Backend exited ' + code + ': ' + errors)));
    service.on('error', reject);
  });
  await ready;

  async function call(path, body, token, status = 200, method = body === undefined ? 'GET' : 'POST') {
    const response = await fetch(base + '/api' + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }

  const password = 'integration test password';
  const register = (name, index, vehicles = [], referral = '', photo) => call('/account/register', {
    name, email: name.toLowerCase() + '@example.invalid', phone: '900000000' + index,
    organisation: 'Test Organisation', address: 'Demo address', password, vehicles, referral, photo,
  }, undefined, 201);
  const photo = 'data:image/jpeg;base64,' + Buffer.concat([
    Buffer.from([255, 216, 255]), Buffer.alloc(25000), Buffer.from([255, 217]),
  ]).toString('base64');
  const driver = await register('Driver', 1,
    [{ id: '', model: 'Tata Nexon', plate: 'KL07AB1234', seats: 2, coverPhoto: photo, coverOriginal: photo, photos: [photo, photo, photo] },
      { id: '', model: 'Toyota Innova', plate: 'KL07AB1235', seats: 5 }], '', photo);
  assert.equal(driver.profile.photo, photo);
  await call('/account/me', { ...driver.profile, city: 'Edappally' }, driver.token, 200, 'PATCH');
  await call('/account/me', { ...driver.profile, photo: 'data:image/svg+xml;base64,PHN2Zz4=' }, driver.token, 400, 'PATCH');
  const passenger = await register('Passenger', 2, [], driver.profile.referralCode);
  const third = await register('Another', 3);
  assert.match(driver.publicId, /^RD\d{4}$/);
  assert.equal(new Set([driver.publicId, passenger.publicId, third.publicId]).size, 3);
  assert.ok(driver.createdAt <= Date.now() && driver.createdAt > Date.now() - 60000);
  const loggedIn = await call('/account/login', { identifier: '+91 9000000002', password });
  assert.equal(loggedIn.id, passenger.id);
  assert.equal(loggedIn.publicId, passenger.publicId);
  assert.equal(loggedIn.createdAt, passenger.createdAt);
  assert.equal(passenger.profile.referral, driver.profile.referralCode);
  assert.deepEqual(await call('/market/places?query=Station&session=session123', undefined, passenger.token),
    [{ id: 'test_place', label: 'Test Station' }]);
  assert.deepEqual(await call('/market/places/test_place?session=session123', undefined, passenger.token),
    { label: 'Test Station', placeId: 'test_place', lat: 10.44, lng: 76.25 });
  const draft = {
    vehicle: driver.profile.vehicles[0].id, from: 'Kochi', stop: 'Thrissur', to: 'Kozhikode',
    date: '2026-12-30', departure: '08:00', arrival: '12:00', pickup: 'Edappally exit', stopPickup: 'Paliyekkara toll exit',
    fuel: 900, toll: 150, boot: true, seats: 2,
  };
  await call('/market/offers', { ...draft, seats: 3 }, driver.token, 400);
  const offer = await call('/market/offers', draft, driver.token, 201);
  const driverPath = '/market/offers/' + offer.id + '/driver';
  await call(driverPath, undefined, undefined, 401);
  const publicDriver = await call(driverPath, undefined, passenger.token);
  assert.deepEqual(publicDriver, { name: 'Driver', city: 'Edappally', organisation: 'Test Organisation',
    photo, coverPhoto: photo, coverOriginal: photo, interiorPhoto: '', photos: [photo, photo, photo], car: 'Tata Nexon', plate: 'KL07AB1234',
    completed: 0, rating: null, ratingCount: 0 });
  const [match] = await call('/market/offers?from=Thrissur&to=Kozhikode&date=2026-12-30&count=2', undefined, passenger.token);
  assert.equal(match.id, offer.id);
  assert.ok(match.quote.total > 0 && match.quote.total < 700);
  assert.equal(match.plate, 'KL07AB1234');
  assert.equal(match.stopPickup, 'Paliyekkara toll exit');
  assert.deepEqual(await call('/market/route-stops?from=Kochi&to=Kozhikode', undefined, driver.token),
    { stops: ['Thrissur'], source: 'road' });
  assert.equal('phone' in match, false);
  await call('/market/offers?from=Thrissur&to=Kozhikode&date=2026-12-30&count=2', undefined, passenger.token);
  const { cache } = await call('/market/metrics', undefined, passenger.token);
  assert.ok(cache.seatHits > 0 && cache.seatMisses > 0);
  const request = { offer: offer.id, from: 'Thrissur', to: 'Kozhikode', seats: 2, pickup: 'Paliyekkara toll exit',
    pickupPoint: { label: 'Paliyekkara toll exit', lat: 10.44, lng: 76.25 },
    dropoffPoint: { label: 'Kozhikode Railway Station', lat: 11.2496, lng: 75.7799 } };
  const trip = await call('/market/requests', { ...request, bid: 250 }, passenger.token, 201);
  const other = await call('/market/requests', request, third.token, 201);
  const action = (id, kind, token, data = {}, expected = 200) =>
    call('/market/requests/' + id + '/action', { kind, ...data }, token, expected);
  await action(trip.id, 'message', third.token, { text: 'private' }, 404);
  await action(trip.id, 'message', passenger.token, { text: 'Meet at the service road.' });
  await action(trip.id, 'accept', passenger.token, {}, 409);
  await action(trip.id, 'accept', driver.token);
  assert.deepEqual(await call('/market/offers?from=Thrissur&to=Kozhikode&date=2026-12-30&count=1', undefined, third.token), []);
  await action(other.id, 'accept', driver.token, {}, 409);
  await action(other.id, 'decline', driver.token);
  await action(trip.id, 'location', passenger.token, { lat: 10.55, lng: 76.22 }, 403);
  await action(trip.id, 'location', driver.token, { lat: 10.55, lng: 76.22 });
  const routePath = '/market/requests/' + trip.id + '/route';
  await call(routePath, undefined, third.token, 404);
  assert.equal((await call(routePath, undefined, passenger.token)).route.seconds, 120);
  await action(trip.id, 'sos', passenger.token);
  const [accepted] = await call('/market/requests', undefined, passenger.token);
  assert.equal(accepted.location.lat, 10.55);
  assert.ok(accepted.lastSos);
  assert.equal(accepted.total, 250);
  assert.equal(accepted.stage, 'approaching');
  assert.match(accepted.boardingCode, /^\d{6}$/);
  assert.equal((await call('/market/requests', undefined, driver.token)).find((item) => item.id === trip.id).boardingCode, undefined);
  assert.equal(accepted.pickupPoint.lat, 10.44);
  assert.equal(accepted.dropoffPoint.label, 'Kozhikode Railway Station');
  await action(trip.id, 'checkin', passenger.token, { city: 'Kozhikode' }, 409);
  await action(trip.id, 'trip_started', driver.token, {}, 409);
  await action(trip.id, 'pickup_arrived', driver.token);
  await action(trip.id, 'trip_started', driver.token, { code: '000000' }, 409);
  assert.equal((await action(trip.id, 'trip_started', driver.token, { code: accepted.boardingCode })).trip.stage, 'in_progress');
  await action(trip.id, 'cancel', passenger.token, {}, 409);
  assert.equal((await call(routePath, undefined, passenger.token)).route.seconds, 1800);
  const { share } = await action(trip.id, 'share', passenger.token);
  assert.match(await (await fetch(base + '/api/market/shared/' + share)).text(), /google\.com\/maps\/search\/\?api=1&amp;query=10\.55%2C76\.22/);
  assert.equal((await action(trip.id, 'checkin', passenger.token, { city: 'Kozhikode' })).trip.status, 'arrived');
  assert.equal((await fetch(base + '/api/market/shared/' + share)).status, 404);
  await action(trip.id, 'rate', passenger.token, { rating: 5, comment: 'Clear pickup directions.' });
  await call('/market/offers/' + offer.id, { active: false }, driver.token, 200, 'PATCH');
  await call(driverPath, undefined, third.token, 404);
  const pastDriver = await call(driverPath, undefined, passenger.token);
  assert.equal(pastDriver.completed, 1);
  assert.equal(pastDriver.rating, 5);
  await action(trip.id, 'rate', driver.token, { rating: 4, comment: 'Ready at the meeting point.' });
  await action(trip.id, 'rate', driver.token, { rating: 5 }, 409);
  const [reviewed] = await call('/market/requests', undefined, passenger.token);
  assert.equal(reviewed.rating, 5);
  assert.equal(reviewed.passengerRating, 4);
  assert.equal(reviewed.driverReviewComment, 'Clear pickup directions.');
  assert.equal(reviewed.passengerReviewComment, 'Ready at the meeting point.');
  const multi = await call('/market/offers', { ...draft, vehicle: driver.profile.vehicles[1].id, seats: 5, fuel: 900, toll: 100,
    pickups: [{ city: 'Thrissur', landmark: 'Sakthan Bus Stand' }, { city: 'Palakkad', landmark: 'Palakkad Junction' }] }, driver.token, 201);
  assert.deepEqual(multi.stops, ['Thrissur', 'Palakkad']);
  const first = await call('/market/requests', { ...request, offer: multi.id }, passenger.token, 201);
  const secondInput = { ...request, offer: multi.id, from: 'Palakkad', seats: 3,
    pickup: 'Palakkad Junction', pickupPoint: { label: 'Palakkad Junction', lat: 10.8023, lng: 76.6415 } };
  const second = await call('/market/requests', secondInput, third.token, 201);
  const statusPath = '/market/offers?from=Palakkad&to=Kozhikode&date=2026-12-30&count=1&includeFull=true';
  const [middleRide] = await call(statusPath, undefined, third.token);
  assert.deepEqual(middleRide.quote, { distance: 150, routeDistance: 300, distanceSource: 'road', fuel: 75, toll: 8.33, total: 83.33 });
  assert.equal(second.estimate.distance, middleRide.quote.distance);
  assert.equal(second.estimate.total, 250);
  const available = async () => (await call(statusPath, undefined, third.token)).find((ride) => ride.id === multi.id).available;
  assert.equal(await available(), 5);
  await action(first.id, 'accept', driver.token);
  assert.equal(await available(), 3);
  await action(second.id, 'accept', driver.token);
  assert.equal(await available(), 0);
  const driverRequests = await call('/market/requests', undefined, driver.token);
  assert.equal(driverRequests.find((item) => item.id === second.id).pickupPoint.label, 'Palakkad Junction');
  assert.equal(driverRequests.find((item) => item.id === second.id).boardingCode, undefined);
  assert.equal((await action(second.id, 'cancel', third.token)).trip.status, 'cancelled');
  assert.equal(await available(), 3);
  assert.equal((await call('/market/requests', undefined, third.token)).find((item) => item.id === second.id).boardingCode, undefined);
  const chat = { messages: [{ role: 'user', text: 'Find rides from Palakkad and check my requests.' }] };
  await call('/market/assistant', chat, undefined, 401);
  assert.deepEqual(await call('/market/assistant', chat, third.token), {
    reply: 'Three seats are available.', tools: ['find_rides', 'my_requests'],
  });
  await call('/account/recover', { recovery: passenger.recovery, password: 'rotated test password' });
  await call('/account/recover', { recovery: passenger.recovery, password }, undefined, 400);
  await call('/account/me', undefined, loggedIn.token, 401);
  await call('/account/login', { identifier: 'passenger@example.invalid', password: 'rotated test password' });
  await call('/admin/users', undefined, undefined, 401);
  await call('/admin/users', undefined, driver.token, 403);
  await call('/admin/incidents', undefined, driver.token, 403);
  await call('/account/admin-login', { identifier: 'driver@example.invalid', password }, undefined, 401);
  const admin = await call('/account/login', { identifier: 'admin@rideit.com', password: 'local-test-admin-password' });
  assert.equal(admin.role, 'admin');
  const { users } = await call('/admin/users?q=Another', undefined, admin.token);
  assert.deepEqual(users.map((item) => item.id), [third.id]);
  assert.equal('recovery' in users[0], false);
  assert.equal('password' in users[0], false);
  const manage = '/admin/users/' + third.id;
  await call(manage, { action: 'status', status: 'restricted' }, driver.token, 403, 'PATCH');
  await call('/admin/users/' + admin.id, { action: 'status', status: 'disabled' }, admin.token, 404, 'PATCH');
  assert.equal((await call(manage, { action: 'profile', name: 'Another Member', city: 'Palakkad', organisation: 'Test Organisation' }, admin.token, 200, 'PATCH')).city, 'Palakkad');
  await call(manage, { action: 'status', status: 'restricted' }, admin.token, 200, 'PATCH');
  await call('/market/requests', secondInput, third.token, 403);
  await call('/account/me', undefined, third.token);
  await call(manage, { action: 'status', status: 'disabled' }, admin.token, 200, 'PATCH');
  await call('/account/me', undefined, third.token, 401);
  await call('/account/login', { identifier: 'another@example.invalid', password }, undefined, 401);
  await call(manage, { action: 'status', status: 'active' }, admin.token, 200, 'PATCH');
  const reenabled = await call('/account/login', { identifier: 'another@example.invalid', password });
  await call(manage, { action: 'password', password: 'new member password' }, admin.token, 200, 'PATCH');
  await call('/account/me', undefined, reenabled.token, 401);
  await call('/account/login', { identifier: 'another@example.invalid', password: 'new member password' });
  const adminLogin = await call('/account/admin-login', { identifier: 'admin@rideit.com', password: 'local-test-admin-password' });
  assert.equal(adminLogin.role, 'admin');
  const support = '/support/tickets';
  const complaint = { subject: 'Pickup issue', complaint: 'The map pin shows the other gate.', photo };
  await call(support, complaint, undefined, 401);
  const ticket = await call(support, complaint, driver.token, 201);
  const detail = support + '/' + ticket.id;
  assert.equal((await call(support, undefined, driver.token)).tickets[0].subject, complaint.subject);
  assert.equal((await call(support, undefined, adminLogin.token)).tickets[0].name, 'Driver');
  assert.deepEqual((await call(support, undefined, loggedIn.token, 401)).error, 'Your session expired. Sign in again.');
  const outsider = await call('/account/login', { identifier: 'another@example.invalid', password: 'new member password' });
  assert.deepEqual((await call(support, undefined, outsider.token)).tickets, []);
  await call(detail, undefined, outsider.token, 404);
  await call(detail + '/replies', { message: 'Unauthorized' }, driver.token, 403);
  const opened = await call(detail, undefined, adminLogin.token);
  assert.equal(opened.complaint, complaint.complaint);
  assert.equal(opened.photo, photo);
  assert.deepEqual(opened.customer, { name: 'Driver', email: 'driver@example.invalid', phone: '9000000001', photo });
  const reply = await call(detail + '/replies', { message: 'Thanks. We will review the pickup point.' }, adminLogin.token, 201);
  const visible = await call(detail, undefined, driver.token);
  assert.deepEqual(visible.replies, [reply]);
  assert.equal('customer' in visible, false);
  assert.equal((await call(support, undefined, driver.token)).tickets[0].answered, 1);
  const extraDriverSession = await call('/account/login', { identifier: 'driver@example.invalid', password });
  const change = { currentPassword: 'incorrect credential', newPassword: 'changed driver test password' };
  await call('/account/password', change, driver.token, 403, 'PATCH');
  const changed = await fetch(base + '/api/account/password', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + driver.token },
    body: JSON.stringify({ ...change, currentPassword: password }),
  });
  assert.equal(changed.status, 204);
  await call('/account/me', undefined, extraDriverSession.token, 401);
  assert.equal((await call('/account/me', undefined, driver.token)).publicId, driver.publicId);
  await call('/account/login', { identifier: 'driver@example.invalid', password }, undefined, 401);
  await call('/account/login', { identifier: 'driver@example.invalid', password: change.newPassword });
});

test('public IDs use the remaining RD number and roll over to RE', async () => {
  const previous = process.env.DATABASE_PATH;
  process.env.DATABASE_PATH = ':memory:';
  try {
    const { db, nextPublicId, transaction } = await import('../dist/store.js');
    db.exec(`WITH RECURSIVE n(value) AS (VALUES(0) UNION ALL SELECT value + 1 FROM n WHERE value < 9999)
      INSERT INTO accounts(id,email,phone,password,recovery,profile,public_id)
      SELECT 'id' || value, 'email' || value, 'phone' || value, '', 'recovery' || value, '{}', printf('RD%04d',value)
      FROM n WHERE value <> 42`);
    transaction(() => {
      assert.equal(nextPublicId(), 'RD0042');
      db.prepare("INSERT INTO accounts(id,email,phone,password,recovery,profile,public_id) VALUES ('last','last','last','','last','{}',?)").run(nextPublicId());
      assert.match(nextPublicId(), /^RE\d{4}$/);
    });
    db.close();
  } finally {
    if (previous === undefined) delete process.env.DATABASE_PATH;
    else process.env.DATABASE_PATH = previous;
  }
});

