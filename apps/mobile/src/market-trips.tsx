import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import { Linking, Platform, Share, Text, View } from 'react-native';
import { Button, Card, Copy, Empty, Field, money, Notice, Pill, Title, ui } from '@ridemate/ui';
import { DriverWallet } from '@ridemate/wallet';
import { formatRideTime } from '@ridemate/ride-search';
import { RouteProgress } from '@ridemate/live-tracker';
import { api, apiBase, errorText } from './api';
import { dateLabel } from './demo';
import { Counter } from './forms';
import { useIdentity } from './identity';
import { useRequests } from './market-api';
import type { RequestTrip } from './market-api';
import { useGo } from './navigation';
import { TripMap } from './trip-map';
import { decodeRoute } from './route-line';
import { DriverProfile } from './profile-photos';

type TripRoute = { leg: 'pickup' | 'dropoff'; route: { seconds: number; meters: number; polyline: string } | null };

const relayNumber = process.env.EXPO_PUBLIC_RIDE_RELAY_NUMBER;

export function MarketTrips({ id }: { id?: string }) {
  const go = useGo();
  const { session } = useIdentity();
  const { trips, error, loading, load } = useRequests();
  const trip = trips.find((item) => item.id === id);
  if (id && trip && session) return <TripView key={id} trip={trip} owner={session.id} token={session.token} load={load} />;
  return <>
    <Title>My trips and requests</Title>
    {!!error && <Notice error>{error}</Notice>}
    {loading ? <Copy>Loading your trips…</Copy> : !trips.length ? <Empty title="No requests yet" text="Request a ride or publish a route to see activity here." /> :
      trips.map((item) => <Card key={item.id}>
        <View style={ui.between}><Title small>{item.from + ' → ' + item.to}</Title><Pill>{item.status}</Pill></View>
        <Copy>{(item.ride.owner === session?.id ? 'Passenger · ' + item.passengerName : 'Driver · ' + item.ride.driver) + ' · ' + money(item.total)}</Copy>
        <Copy>{'Pickup · ' + item.from + ' · ' + item.pickup + ' · ' + item.seats + ' seats'}</Copy>
        <Button tone="secondary" onPress={() => go('trips', item.id)}>Open request</Button>
      </Card>)}
  </>;
}

function TripView({ trip, token, owner, load }: { trip: RequestTrip; token: string; owner: string; load: () => Promise<void> }) {
  const go = useGo();
  const driver = trip.ride.owner === owner;
  const accepted = trip.status === 'accepted';
  const [message, setMessage] = useState('');
  const [share, setShare] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [showDriver, setShowDriver] = useState(false);
  const [boardCode, setBoardCode] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [road, setRoad] = useState<TripRoute>();
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState('');
  const watcher = useRef<Location.LocationSubscription | undefined>(undefined);
  const mounted = useRef(true);
  const status = useRef(trip.status);
  status.current = trip.status;
  const path = '/market/requests/' + trip.id + '/action';

  useEffect(() => {
    if (!accepted) { watcher.current?.remove(); watcher.current = undefined; setTracking(false); setShare(''); }
  }, [accepted]);
  useFocusEffect(useCallback(() => {
    mounted.current = true;
    setTracking(false);
    return () => { mounted.current = false; watcher.current?.remove(); watcher.current = undefined; };
  }, []));

  async function act(kind: string, extra: Record<string, unknown> = {}) {
    setBusy(true); setError(''); setInfo('');
    try {
      const result = await api<{ share?: string }>(path, { token, method: 'POST', body: { kind, ...extra } });
      if (kind === 'message') setMessage('');
      if (kind === 'sos') setInfo('SOS check-in recorded. For immediate help, use your phone’s emergency calling feature.');
      if (result.share) {
        const link = apiBase + '/api/market/shared/' + result.share;
        setShare(link);
        if (Platform.OS !== 'web') await Share.share({ message: link });
      }
      await load();
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  async function track() {
    if (watcher.current) {
      watcher.current.remove(); watcher.current = undefined; setTracking(false); return;
    }
    setBusy(true); setError('');
    let sending = false;
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error('Allow location access to share your position for this accepted ride.');
      const subscription = await Location.watchPositionAsync({
        accuracy: Location.Accuracy.Balanced, distanceInterval: 40, timeInterval: 8000,
      }, ({ coords }) => {
        if (sending || !mounted.current || status.current !== 'accepted') return;
        sending = true;
        void api(path, { token, method: 'POST', body: { kind: 'location', lat: coords.latitude, lng: coords.longitude } })
          .catch((failure) => { if (mounted.current) setError(errorText(failure)); }).finally(() => { sending = false; });
      });
      if (!mounted.current || status.current !== 'accepted') { subscription.remove(); return; }
      watcher.current = subscription;
      setTracking(true);
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  const route = [trip.ride.from, ...trip.ride.stops, trip.ride.to];
  const routeStops = route.slice(route.indexOf(trip.from) + 1, route.indexOf(trip.to) + 1);
  const position = trip.location;
  const leg = trip.stage === 'in_progress' ? 'dropoff' : 'pickup';
  const hasPosition = !!position;
  useFocusEffect(useCallback(() => {
    setRoad(undefined);
    if (!accepted || !hasPosition) return;
    let active = true;
    const refresh = () => void api<TripRoute>('/market/requests/' + trip.id + '/route', { token })
      .then((result) => { if (active) setRoad(result); })
      .catch(() => { if (active) setRoad(undefined); });
    refresh();
    const timer = setInterval(refresh, 45000);
    return () => { active = false; clearInterval(timer); };
  }, [accepted, hasPosition, trip.id, leg, token]));
  const estimate = road?.leg === leg ? road.route : null;
  const encodedLine = estimate?.polyline;
  const routeLine = useMemo(() => encodedLine ? decodeRoute(encodedLine) : undefined, [encodedLine]);
  const destination = trip.stage === 'in_progress' ? trip.dropoffPoint : trip.pickupPoint;
  const stop = destination?.lat !== undefined && destination.lng !== undefined ?
    { lat: destination.lat, lng: destination.lng, title: destination.label } : undefined;
  const waypoint = destination?.lat !== undefined && destination.lng !== undefined ?
    destination.lat + ',' + destination.lng :
    (trip.stage === 'in_progress' ? (trip.dropoffPoint?.label ?? trip.to) + ', ' + trip.to : trip.pickup + ', ' + trip.from);
  const directions = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(waypoint) +
    (destination?.placeId ? '&destination_place_id=' + encodeURIComponent(destination.placeId) : '');
  const stageLabel = trip.stage === 'approaching' ? 'Driver heading to pickup' : trip.stage === 'at_pickup' ?
    'Driver at pickup' : trip.stage === 'in_progress' ? 'On the way to drop-off' : 'Trip accepted';
  const map = position ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(position.lat + ',' + position.lng) : '';
  const counterpart = driver ? trip.passengerName : trip.ride.driver;
  const canCancel = !driver && (trip.status === 'pending' || (accepted && trip.stage !== 'in_progress'));
  const pickupQuery = trip.pickupPoint?.lat !== undefined && trip.pickupPoint.lng !== undefined ?
    trip.pickupPoint.lat + ',' + trip.pickupPoint.lng : trip.pickup + ', ' + trip.from;
  const submittedRating = driver ? trip.passengerRating : trip.rating;
  const receivedRating = driver ? trip.rating : trip.passengerRating;
  const receivedComment = driver ? trip.driverReviewComment : trip.passengerReviewComment;

  return <>
    <View style={ui.between}><Title>Ride request</Title><Button tone="secondary" onPress={() => go('trips')}>All trips</Button></View>
    {!!error && <Notice error>{error}</Notice>}
    {!!info && <Notice>{info}</Notice>}
    <Card>
      <View style={ui.between}><Title small>{trip.from + ' → ' + trip.to}</Title><Pill>{trip.status}</Pill></View>
      <Copy>{counterpart + ' · ' + trip.ride.car + ' · ' + trip.ride.plate}</Copy>
      {!driver && (trip.ride.active || accepted || trip.status === 'arrived') &&
        <Button tone="secondary" icon="person-outline" onPress={() => setShowDriver(true)}>View driver profile</Button>}
      {showDriver && <DriverProfile offerId={trip.ride.id} token={token} onClose={() => setShowDriver(false)} />}
      <Copy>{dateLabel(trip.ride.date) + ' · ' + formatRideTime(trip.ride.departure) + '–' + formatRideTime(trip.ride.arrival)}</Copy>
      <Copy>{'Pickup near ' + trip.pickup + ' · ' + trip.seats + ' seats'}</Copy>
      {driver && (trip.status === 'pending' || accepted) && <Button tone="secondary" icon="map-outline"
        onPress={() => void Linking.openURL('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(pickupQuery))
          .catch((failure) => setError(errorText(failure)))}>View passenger pickup on map</Button>}
      <Copy>{'Drop-off · ' + (trip.dropoffPoint?.label ?? trip.to)}</Copy>
      <Title small>{(trip.bid ? 'Passenger bid ' : 'Trip contribution ') + money(trip.total)}</Title>
      {trip.estimate && <>
        <Copy>{trip.estimate.distance + ' of ' + trip.estimate.routeDistance + ' km' +
          (trip.estimate.distanceSource === 'estimate' ? ' (estimated)' : ' by road')}</Copy>
        <Copy>{(trip.bid ? 'Before the bid · ' : '') + 'Fuel share ' + money(trip.estimate.fuel) + ' · Toll share ' + money(trip.estimate.toll)}</Copy>
      </>}
      {driver && <Copy>{'Trip fuel budget ' + money(trip.ride.fuel) + ' · Toll budget ' + money(trip.ride.toll)}</Copy>}
      {driver && trip.status === 'pending' && <View style={ui.row}>
        <Button busy={busy} disabled={trip.seatsLeft < trip.seats || !trip.ride.active} icon="checkmark-outline" onPress={() => void act('accept')}>
          {trip.seatsLeft < trip.seats ? 'Requests full' : 'Accept request'}
        </Button>
        <Button disabled={busy} tone="secondary" onPress={() => void act('decline')}>Decline request</Button>
      </View>}
      {canCancel && (confirmCancel ? <View style={ui.row}>
        <Button busy={busy} tone="danger" onPress={() => void act('cancel')}>Confirm cancellation</Button>
        <Button disabled={busy} tone="secondary" onPress={() => setConfirmCancel(false)}>Keep request</Button>
      </View> : <Button disabled={busy} tone="secondary" onPress={() => setConfirmCancel(true)}>Cancel ride request</Button>)}
      {relayNumber && accepted ? <Button tone="secondary" icon="call-outline"
        onPress={() => void Linking.openURL('tel:' + relayNumber).catch((failure) => setError(errorText(failure)))}>Call rideit relay</Button> :
        <Copy>Private calling becomes available when a rideit relay is configured and the trip is accepted.</Copy>}
    </Card>
    {trip.status !== 'declined' && trip.status !== 'cancelled' && <Card><Title small>Trip chat</Title>
      {trip.messages.length ? trip.messages.map((item, index) => <View key={index} style={ui.stack}>
        <Text style={ui.label}>{item.by === owner ? 'You' : counterpart}</Text><Copy>{item.text}</Copy>
      </View>) : <Copy>Confirm the highway exit, pickup time or fare details here.</Copy>}
      <Field label="Message" value={message} onChangeText={setMessage} maxLength={400} />
      <Button disabled={!message.trim()} busy={busy} onPress={() => void act('message', { text: message })}>Send message</Button>
    </Card>}
    {accepted && <Card>
      <View style={ui.between}><Title small>Live trip and safety</Title><Pill>{stageLabel}</Pill></View>
      {!driver && !!trip.boardingCode && <>
        <Copy>Show this one-time boarding code to your driver when you get in.</Copy>
        <Text selectable style={ui.h2}>{trip.boardingCode}</Text>
      </>}
      {estimate && <View style={ui.between}>
        <Title small>{Math.max(1, Math.ceil(estimate.seconds / 60)) + ' min to ' + (leg === 'pickup' ? 'pickup' : 'drop-off')}</Title>
        <Copy>{(estimate.meters / 1000).toFixed(1) + ' km · Google Maps estimate'}</Copy>
      </View>}
      <RouteProgress route={[trip.from, ...routeStops]} reached={(city) => trip.checkIns.includes(city)} />
      {trip.lastSos && <Notice error>{'SOS check-in recorded at ' + new Date(trip.lastSos).toLocaleTimeString('en-IN')}</Notice>}
      {trip.deviation && <Notice error>Location is outside the estimated route corridor. Check in with your trip partner.</Notice>}
      {position ? <><Copy>{'Latest location at ' + new Date(position.updated).toLocaleTimeString('en-IN')}</Copy>
        {showMap && <TripMap position={position} stop={stop} route={routeLine} showVehicle />}
        <View style={ui.row}>
          <Button tone="secondary" icon="map-outline" onPress={() => setShowMap(!showMap)}>{showMap ? 'Hide live map' : 'Show live map'}</Button>
          <Button tone="secondary" icon="open-outline" onPress={() => void Linking.openURL(map).catch((failure) => setError(errorText(failure)))}>Open in Google Maps</Button>
        </View></> :
        <Copy>Waiting for the driver to share a live position.</Copy>}
      {driver ? <>
        <Button tone="secondary" icon="map-outline" onPress={() => void Linking.openURL(directions).catch((failure) => setError(errorText(failure)))}>
          {trip.stage === 'in_progress' ? 'Directions to drop-off' : 'Directions to pickup'}
        </Button>
        {(!trip.stage || trip.stage === 'approaching') && <Button busy={busy} onPress={() => void act('pickup_arrived')}>Arrived at pickup</Button>}
        {trip.stage === 'at_pickup' && <>
          {trip.boardingRequired && <Field label="Passenger boarding code" value={boardCode}
            onChangeText={(value) => setBoardCode(value.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} />}
          <Button busy={busy} disabled={!!trip.boardingRequired && boardCode.length !== 6}
            onPress={() => void act('trip_started', { code: boardCode })}>
            {trip.boardingRequired ? 'Verify code and start trip' : 'Start trip'}
          </Button>
        </>}
        <Copy>Location is shared while this screen is open and you have sharing turned on.</Copy>
        <Button busy={busy} icon="navigate-outline" onPress={() => void track()}>{tracking ? 'Stop sharing GPS' : 'Start sharing GPS'}</Button></> : <>
        {(!trip.stage || trip.stage === 'in_progress') && <Button busy={busy} icon="checkmark-circle-outline" onPress={() => void act('checkin', { city: trip.to })}>
          {'Confirm safe drop-off at ' + trip.to}
        </Button>}
        <Button busy={busy} icon="share-social-outline" tone="secondary" onPress={() => void act('share')}>Share trip with family</Button>
        {!!share && <><Copy>Anyone with this link can view the trip location for up to two hours. The link must be reachable from their network.</Copy>
          <Text selectable style={ui.label}>{share}</Text></>}
      </>}
      <Button busy={busy} tone="danger" icon="warning-outline" onPress={() => void act('sos')}>Record SOS check-in</Button>
    </Card>}
    {trip.status === 'arrived' && <Card><Title small>Trip review</Title>
      {submittedRating ? <Copy>{'You rated your ' + (driver ? 'passenger' : 'driver') + ' ' + submittedRating + ' out of 5.'}</Copy> : <>
        <Counter label="Stars out of five" value={rating} max={5} onChange={setRating} />
        <Field label="Leave a comment (optional)" value={review} onChangeText={setReview} maxLength={400} multiline />
        <Button busy={busy} onPress={() => void act('rate', { rating, comment: review })}>Submit review</Button>
      </>}
      {receivedRating && <Copy>{'Rating from ' + counterpart + ' · ' + receivedRating + ' out of 5'}</Copy>}
      {!!receivedComment && <Copy>{receivedComment}</Copy>}
    </Card>}
  </>;
}

export function MarketWallet() {
  const { session } = useIdentity();
  const { trips } = useRequests();
  const completed = trips.filter((trip) => trip.ride.owner === session?.id && trip.status === 'arrived');
  return <><Title>Driver wallet</Title><DriverWallet
    description="Passenger contributions are recorded after safe drop-off."
    entries={completed.map((trip) => ({ id: trip.id, label: trip.passengerName + ' · ' + trip.to, amount: trip.total }))} /></>;
}

export function MarketAdmin() {
  const { session } = useIdentity();
  const [metrics, setMetrics] = useState<{ cache: { hits: number; misses: number; seatHits: number; seatMisses: number }; integrations: { redis: string; mongo: string; gpsDocumentsSynced: number; reviewDocumentsSynced: number }; activity: { kind: string; time: number }[] }>();
  const [error, setError] = useState('');
  const token = session?.token;
  useEffect(() => {
    let active = true;
    const reload = () => void api<NonNullable<typeof metrics>>('/market/metrics', { token }).then((data) => {
      if (active) { setMetrics(data); setError(''); }
    }).catch((failure) => { if (active) setError(errorText(failure)); });
    reload();
    const timer = setInterval(reload, 5000);
    return () => { active = false; clearInterval(timer); };
  }, [token]);
  return <><Title>{session?.role === 'admin' ? 'Service monitoring' : 'rideit activity'}</Title>
    {!!error && <Notice error>{error}</Notice>}
    {metrics && <Card><Title small>Offer cache</Title><Copy>{metrics.cache.hits + ' local hits · ' + metrics.cache.misses + ' local misses'}</Copy>
      <Copy>{'Seat cache ' + metrics.cache.seatHits + ' hits · ' + metrics.cache.seatMisses + ' misses'}</Copy>
      <Copy>{'Redis ' + metrics.integrations.redis + ' · MongoDB ' + metrics.integrations.mongo}</Copy>
      {metrics.integrations.mongo !== 'disabled' && <Copy>{metrics.integrations.gpsDocumentsSynced + ' GPS documents and ' +
        metrics.integrations.reviewDocumentsSynced + ' reviews synced since startup'}</Copy>}</Card>}
    {session?.role === 'admin' && <IncidentPanel token={session.token} />}
    {metrics?.activity.length ? <Card><Title small>Your account event log</Title>
      {metrics.activity.map((event, index) => <View key={index} style={ui.between}>
        <Copy>{event.kind.replace(/_/g, ' ')}</Copy><Copy>{new Date(event.time).toLocaleTimeString('en-IN')}</Copy>
      </View>)}
    </Card> : <Empty title="No activity yet" text="Publish a ride or create a request to generate an event." />}
  </>;
}

type DeliveryStatus = 'not_configured' | 'pending' | 'delivered' | 'failed';
type IncidentReport = {
  webhook: 'slack' | 'discord' | 'disabled' | 'invalid';
  incidents: { id: number; component: 'redis' | 'mongo'; openedAt: number; resolvedAt: number | null;
    failureDelivery: DeliveryStatus; recoveryDelivery: DeliveryStatus }[];
};
const deliveryLabels: Record<DeliveryStatus, string> = {
  not_configured: 'no webhook set', pending: 'pending', delivered: 'delivered', failed: 'failed',
};
const incidentTime = (time: number) => new Date(time).toLocaleString('en-IN', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Kolkata',
});

function IncidentPanel({ token }: { token: string }) {
  const [report, setReport] = useState<IncidentReport>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let loading = false;
    async function reload() {
      if (loading) return;
      loading = true;
      try {
        const report = await api<IncidentReport>('/admin/incidents', { token });
        if (active) { setReport(report); setError(''); }
      } catch (failure) { if (active) setError(errorText(failure)); }
      finally { loading = false; }
    }
    void reload();
    const timer = setInterval(() => void reload(), 5000);
    return () => { active = false; clearInterval(timer); };
  }, [token]);

  return <Card>
    <View style={ui.between}><Title small>Service incidents</Title>
      {report && <Pill neutral>{report.webhook === 'slack' ? 'Slack alerts' : report.webhook === 'discord' ? 'Discord alerts' :
        report.webhook === 'invalid' ? 'Webhook configuration invalid' : 'Webhook off'}</Pill>}
    </View>
    {!!error && <Notice error>{error}</Notice>}
    {report?.incidents.map((incident) => <View key={incident.id} style={ui.stack}>
      <View style={ui.between}><Text style={ui.label}>
        {(incident.component === 'redis' ? 'Redis' : 'MongoDB') + ' · Incident #' + incident.id}
      </Text><Pill neutral={!!incident.resolvedAt}>{incident.resolvedAt ? 'Recovered' : 'Open'}</Pill></View>
      <Copy>{'Failure detected ' + incidentTime(incident.openedAt) + ' · Alert ' + deliveryLabels[incident.failureDelivery]}</Copy>
      {!!incident.resolvedAt && <Copy>{'Recovered ' + incidentTime(incident.resolvedAt) + ' · Alert ' + deliveryLabels[incident.recoveryDelivery]}</Copy>}
    </View>)}
    {!error && !report && <Copy>Loading incidents…</Copy>}
    {report?.incidents.length === 0 && <Copy>No service incidents recorded.</Copy>}
  </Card>;
}
