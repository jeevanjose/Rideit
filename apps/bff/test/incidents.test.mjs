import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import test from 'node:test';

test('an outage and its recovery each send one webhook notification', { timeout: 12000 }, async (t) => {
  const messages = [];
  const receiver = createServer(async (request, response) => {
    let input = '';
    for await (const chunk of request) input += chunk;
    messages.push(JSON.parse(input).text);
    response.writeHead(204).end();
  }).listen(0, '127.0.0.1');
  await once(receiver, 'listening');
  t.after(() => new Promise((resolve) => receiver.close(resolve)));
  process.env.DATABASE_PATH = ':memory:';
  process.env.ALERT_WEBHOOK_PROVIDER = 'slack';
  process.env.ALERT_WEBHOOK_URL = 'http://127.0.0.1:' + receiver.address().port;
  const { incidentReport, observeIntegration, startIncidentDelivery } = await import('../dist/incidents.js');

  observeIntegration('mongo', true);
  observeIntegration('redis', true);
  assert.deepEqual(incidentReport().incidents, []);
  observeIntegration('redis', false);
  observeIntegration('redis', false);
  assert.equal(incidentReport().incidents[0].resolvedAt, null);
  observeIntegration('redis', true);
  observeIntegration('redis', true);
  startIncidentDelivery();

  for (let count = 0; count < 60; count++) {
    if (incidentReport().incidents[0].recoveryDelivery === 'delivered') break;
    await sleep(100);
  }
  const [incident] = incidentReport().incidents;
  assert.ok(incident.resolvedAt >= incident.openedAt);
  assert.equal(incident.failureDelivery, 'delivered');
  assert.equal(incident.recoveryDelivery, 'delivered');
  assert.equal(incidentReport().incidents.length, 1);
  assert.equal(messages.length, 2);
  assert.ok(messages[0].includes('incident #' + incident.id + ' · Redis unavailable'));
  assert.ok(messages[1].includes('incident #' + incident.id + ' · Redis recovered'));
});
