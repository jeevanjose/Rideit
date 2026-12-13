import { db, transaction } from './store.ts';

type Component = 'redis' | 'mongo';
type State = 'unavailable' | 'recovered';
const rawWebhook = process.env.ALERT_WEBHOOK_URL?.trim();
const provider = process.env.ALERT_WEBHOOK_PROVIDER?.trim().toLowerCase() || 'slack';
const webhook = (() => {
  if (!rawWebhook || (provider !== 'slack' && provider !== 'discord')) return undefined;
  try {
    const url = new URL(rawWebhook);
    const loopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]';
    if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))) return undefined;
    if (provider === 'discord') url.searchParams.set('wait', 'true');
    return url;
  } catch { return undefined; }
})();

const observed = new Map<Component, boolean>();
export function observeIntegration(component: Component, connected: boolean) {
  if (observed.get(component) === connected) return;
  const now = Date.now();
  const state = connected ? 'recovered' : 'unavailable';
  const incident = transaction(() => {
    const open = db.prepare('SELECT id FROM service_incidents WHERE component = ? AND resolved_at IS NULL').get(component);
    if (connected ? !open : open) return undefined;
    const id = open ? Number(open.id) : Number(db.prepare(
      'INSERT INTO service_incidents(component, opened_at) VALUES (?, ?)').run(component, now).lastInsertRowid);
    if (connected) db.prepare('UPDATE service_incidents SET resolved_at = ? WHERE id = ?').run(now, id);
    if (webhook) db.prepare('INSERT INTO incident_notifications(incident, state, created_at, next_at) VALUES (?, ?, ?, ?)')
      .run(id, state, now, now);
    return id;
  });
  observed.set(component, connected);
  if (incident !== undefined) {
    const log = { level: connected ? 'info' : 'error', event: 'service_' + state, component, incident, time: new Date(now).toISOString() };
    if (connected) console.log(JSON.stringify(log));
    else console.error(JSON.stringify(log));
  }
}

export function incidentReport() {
  const delivery = (name: string) => `CASE WHEN ${name}.id IS NULL THEN 'not_configured'
    WHEN ${name}.sent_at IS NOT NULL THEN 'delivered' WHEN ${name}.failed_at IS NOT NULL THEN 'failed' ELSE 'pending' END`;
  const incidents = db.prepare(`SELECT i.id, i.component, i.opened_at AS openedAt, i.resolved_at AS resolvedAt,
    ${delivery('outage')} AS failureDelivery, ${delivery('recovery')} AS recoveryDelivery
    FROM service_incidents i
    LEFT JOIN incident_notifications outage ON outage.incident = i.id AND outage.state = 'unavailable'
    LEFT JOIN incident_notifications recovery ON recovery.incident = i.id AND recovery.state = 'recovered'
    ORDER BY i.resolved_at IS NOT NULL, i.id DESC LIMIT 25`).all();
  return { webhook: webhook ? provider : rawWebhook ? 'invalid' : 'disabled', incidents };
}

type Notification = { id: number; incident: number; component: Component; state: State; created_at: number; attempts: number; next_at: number };

export function startIncidentDelivery() {
  if (!webhook) return;
  const destination = webhook;
  async function tick() {
    try {
      const item = db.prepare(`SELECT n.*, i.component FROM incident_notifications n JOIN service_incidents i ON i.id = n.incident
        WHERE n.sent_at IS NULL AND n.failed_at IS NULL AND n.next_at <= ?
        AND NOT EXISTS (SELECT 1 FROM incident_notifications prior WHERE prior.incident = n.incident
          AND prior.id < n.id AND prior.sent_at IS NULL AND prior.failed_at IS NULL)
        ORDER BY n.id LIMIT 1`).get(Date.now()) as Notification | undefined;
      if (!item) return;
      const name = item.component === 'redis' ? 'Redis' : 'MongoDB';
      const message = 'rideit incident #' + item.incident + ' · ' + name + ' ' + item.state + ' · ' + new Date(item.created_at).toISOString();
      let status = 0;
      try {
        const response = await fetch(destination, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(provider === 'discord' ? { content: message, allowed_mentions: { parse: [] } } : { text: message }),
        });
        status = response.status;
        await response.body?.cancel().catch(() => undefined);
        if (response.ok) {
          db.prepare('UPDATE incident_notifications SET sent_at = ? WHERE id = ?').run(Date.now(), item.id);
          return;
        }
      } catch { /* A network failure is retried without logging the secret URL. */ }
      const attempts = item.attempts + 1;
      const retry = attempts < 5 && (status === 0 || status === 429 || status >= 500);
      const now = Date.now();
      db.prepare('UPDATE incident_notifications SET attempts = ?, next_at = ?, failed_at = ? WHERE id = ?')
        .run(attempts, now + 5000 * 2 ** (attempts - 1), retry ? null : now, item.id);
      if (!retry) console.error(JSON.stringify({ level: 'error', event: 'webhook_delivery_failed', incident: item.incident, status }));
    } catch {
      console.error(JSON.stringify({ level: 'error', event: 'incident_queue_unavailable' }));
    } finally { setTimeout(() => void tick(), 2000).unref(); }
  }
  void tick();
}
