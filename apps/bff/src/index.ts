import express from 'express';
import type { ErrorRequestHandler } from 'express';
import { createServer } from 'node:http';
import accounts, { InputError } from './accounts.ts';
import admin from './admin.ts';
import market from './market.ts';
import support from './support.ts';
import { startIntegrations } from './integrations.ts';
import { allowedWebOrigin, attachRealtime } from './realtime.ts';

const app = express();
const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 4000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

app.disable('x-powered-by');
app.use('/api', (request, response, next) => {
  const origin = request.get('origin');
  if (origin && allowedWebOrigin(origin)) {
    response.set('Access-Control-Allow-Origin', origin);
    response.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    response.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    response.vary('Origin');
  }
  response.set('Cache-Control', 'no-store');
  if (request.method === 'OPTIONS') { response.sendStatus(204); return; }
  next();
});
const accountPhotoBody = express.json({ limit: '3800kb' });
app.post('/api/account/register', accountPhotoBody);
app.patch('/api/account/me', accountPhotoBody);
app.post('/api/support/tickets', express.json({ limit: '110kb' }));
app.use('/api', express.json({ limit: '24kb' }));
app.use('/api/account', accounts);
app.use('/api/admin', admin);
app.use('/api/market', market);
app.use('/api/support', support);
app.get('/health', (_request, response) => {
  response.set('Cache-Control', 'no-store').json({ status: 'ok', service: 'ridemate-bff' });
});

const errors: ErrorRequestHandler = (error, request, response, _next) => {
  if (error instanceof InputError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  if (error.status === 400 || error.status === 413) {
    response.status(error.status).json({ error: 'Invalid request body.' });
    return;
  }
  console.error(JSON.stringify({ type: 'request_error', method: request.method, time: new Date().toISOString() }));
  response.status(500).json({ error: 'rideit could not complete this request.' });
};
app.use(errors);

const server = createServer(app);
attachRealtime(server);
server.once('error', (error) => { console.error(error); process.exitCode = 1; });
server.listen(port, host, () => {
  console.log(`rideit BFF listening on http://${host}:${port}`);
  startIntegrations();
});
