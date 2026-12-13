import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Image, Linking, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import { Button, Card, colors, Copy, Empty, Field, Icon, money, Notice, Pill, Title, ui } from '@ridemate/ui';
import { formatRideTime, MarketplaceRideCard, RideTimeline } from '@ridemate/ride-search';
import { api, errorText } from './api';
import { cities, demoDate, dateLabel } from './demo';
import type { City } from './demo';
import { CitySelect, Counter, DateSelect, RideDates, TimeSelect } from './forms';
import { useIdentity } from './identity';
import { useRequests } from './market-api';
import type { Offer } from './market-api';
import { useGo } from './navigation';
import { RoutePicker } from './route-picker';
import { useDemo } from './session';
import { DriverProfile, FullPhoto } from './profile-photos';

function pickupLabel(offer: Offer, city: string) {
  return city === offer.from ? offer.pickup : offer.stopPickups?.[city] ||
    (city === offer.stops[0] ? offer.stopPickup : undefined) || (city + ' highway pickup · confirm the exit in chat');
}

function openRoute(from: string, to: string, stops: string[]) {
  const params = new URLSearchParams({
    api: '1', origin: from + ', Kerala', destination: to + ', Kerala', travelmode: 'driving',
  });
  if (stops.length) params.set('waypoints', stops.map((city) => city + ', Kerala').join('|'));
  return Linking.openURL('https://www.google.com/maps/dir/?' + params.toString());
}

export function MarketHome() {
  const wide = useWindowDimensions().width >= 1050;
  const { session } = useIdentity();
  const { query, setQuery, rememberRoute, history } = useDemo();
  const { trips, error } = useRequests();
  const go = useGo();
  const [validation, setValidation] = useState('');
  const [campaign, setCampaign] = useState<{ title: string; detail: string } | null>(null);
  const suggested = history[0];
  const cards = trips.filter((trip) => trip.passenger === session?.id && trip.status !== 'arrived' && trip.status !== 'cancelled').slice(0, 3);
  const token = session?.token;
  useEffect(() => {
    let alive = true;
    if (token) void api<typeof campaign>('/market/campaign', { token })
      .then((item) => { if (alive) setCampaign(item); }).catch(() => undefined);
    return () => { alive = false; };
  }, [token]);
  function search() {
    if (query.from === query.to) { setValidation('Choose a different destination.'); return; }
    rememberRoute(query);
    go('rides');
  }
  return <>
    <View style={[styles.planning, wide && { flexDirection: 'row' }]}>
      <View style={[styles.welcome, wide && styles.welcomeWide]}>
        <Image source={require('../assets/kerala-road.jpg')} resizeMode="cover"
          style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} accessibilityIgnoresInvertColors />
        <View style={styles.overlay} />
        <Icon name="car-sport-outline" size={28} color={colors.accent} />
        <Text style={styles.hello}>{'Hi, ' + session?.profile.name.split(' ')[0]}</Text>
        <Text style={styles.heroTitle} accessibilityRole="header">Where to next?</Text>
        <Text style={styles.heroCopy}>Find a shared ride across Kerala.</Text>
      </View>
      <View style={[styles.form, wide && { flex: 1.6 }]}>
        <Card>
          <RoutePicker query={query} onChange={setQuery} />
          <View style={[styles.schedule, wide && { flexDirection: 'row' }]}>
            <View style={wide ? ui.grow : undefined}><DateSelect value={query.date} onChange={(date) => setQuery({ ...query, date })} /></View>
            <View style={wide ? ui.grow : undefined}><Counter label="Passengers" value={query.count} max={8} onChange={(count) => setQuery({ ...query, count })} /></View>
          </View>
          {!!validation && <Notice error>{validation}</Notice>}
          <Button icon="arrow-forward-outline" onPress={search}>Search highway rides</Button>
        </Card>
      </View>
    </View>
    <View style={ui.row}>
      <Button tone="secondary" icon="car-outline" onPress={() => go('driver')}>Offer a ride</Button>
      {suggested && <Button tone="secondary" icon="time-outline" onPress={() => {
        setQuery({ ...suggested, date: demoDate() }); go('rides');
      }}>{suggested.from + ' → ' + suggested.to}</Button>}
    </View>
    <Title small>Trip updates</Title>
    {!!error && <Notice error>{error}</Notice>}
    {cards.length ? cards.map((trip) => <Card key={trip.id}>
      <View style={ui.between}><Title small>{trip.from + ' → ' + trip.to}</Title><Pill>{trip.status}</Pill></View>
      <Copy>{trip.ride.car + ' · ' + trip.ride.plate + ' · ' + formatRideTime(trip.ride.departure) + '–' + formatRideTime(trip.ride.arrival)}</Copy>
      <Button onPress={() => go('trips', trip.id)}>{trip.status === 'accepted' ? 'View trip and location' : 'View request'}</Button>
    </Card>) : <Empty title="No trip updates" text="Send a ride request to see the driver’s response here." />}
    {campaign && <Card><View style={ui.between}><Title small>{campaign.title}</Title><Pill neutral>Sponsored</Pill></View>
      <Copy>{campaign.detail}</Copy></Card>}
  </>;
}

export function MarketResults() {
  const { session } = useIdentity();
  const { query, setQuery } = useDemo();
  const go = useGo();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [selected, setSelected] = useState<Offer>();
  const [driverOfferId, setDriverOfferId] = useState<string>();
  const [pickup, setPickup] = useState('');
  const [bid, setBid] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const token = session?.token;

  useEffect(() => {
    let alive = true;
    if (!token) return;
    setLoading(true);
    const params = new URLSearchParams({ from: query.from, to: query.to, date: query.date, count: String(query.count), includeFull: 'true' });
    const refresh = () => void api<Offer[]>('/market/offers?' + params.toString(), { token }).then((results) => {
      if (alive) setOffers(results.filter((offer) => !offer.mine));
    }).catch((failure) => { if (alive) setError(errorText(failure)); })
      .finally(() => { if (alive) setLoading(false); });
    refresh();
    const timer = setInterval(refresh, 4000);
    return () => { alive = false; clearInterval(timer); };
  }, [query, token]);

  async function request() {
    if (!selected || !token) return;
    setBusy(true); setError('');
    try {
      const result = await api<{ id: string }>('/market/requests', { token, method: 'POST', body: {
        offer: selected.id, from: query.from, to: query.to, seats: query.count, pickup,
        pickupPoint: query.pickupPoint?.label === pickup ? query.pickupPoint : undefined,
        dropoffPoint: query.dropoffPoint,
        bid: bid.trim() ? Number(bid) : undefined,
      } });
      go('trips', result.id);
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  const driverProfile = driverOfferId && token ?
    <DriverProfile key={driverOfferId} offerId={driverOfferId} token={token} onClose={() => setDriverOfferId(undefined)} /> : null;
  const available = selected ? offers.find((offer) => offer.id === selected.id)?.available ?? 0 : 0;

  if (selected) return <>
    {driverProfile}
    <View style={ui.between}><Title>Ride details</Title><Button tone="secondary" onPress={() => { setSelected(undefined); setError(''); }}>Back to results</Button></View>
    <Card>
      {selected.exterior ? <FullPhoto uri={selected.exterior} label="Vehicle exterior" /> : null}
      <View style={ui.row}>
        {selected.portrait ? <Image source={{ uri: selected.portrait }} style={styles.avatar} accessibilityLabel="Driver picture" /> : null}
        <View style={ui.stack}><Title small>{selected.driver}</Title><Copy>{selected.organisation + ' · ' + selected.from}</Copy></View>
      </View>
      <Copy>{selected.car + ' · ' + selected.plate}</Copy>
      <Button tone="secondary" icon="person-outline" onPress={() => setDriverOfferId(selected.id)}>View driver profile</Button>
      <Copy>{selected.rating ? selected.rating.toFixed(1) + ' / 5 (' + selected.ratingCount + ' ratings)' : 'New driver · no ratings yet'}</Copy>
      <Pill neutral>Verification pending</Pill>
      {selected.interior ? <FullPhoto uri={selected.interior} label="Vehicle interior" /> : null}
      <RideTimeline from={selected.from} to={selected.to} departure={selected.departure} arrival={selected.arrival} />
      {!!selected.stops.length && <Copy>{'Via ' + selected.stops.join(', ')}</Copy>}
      <Button tone="secondary" icon="map-outline" onPress={() => {
        void openRoute(selected.from, selected.to, selected.stops).catch((failure) => setError(errorText(failure)));
      }}>View route in Google Maps</Button>
      <Copy>{selected.luggage + ' · ' + available + ' seats available for this segment'}</Copy>
      <Copy>{pickupLabel(selected, query.from)}</Copy>
    </Card>
    <Card>
      <Title small>{'Estimated total ' + money(selected.quote?.total ?? 0)}</Title>
      {selected.quote && <>
        <Copy>{query.from + ' → ' + query.to + ' · ' + selected.quote.distance + ' of ' + selected.quote.routeDistance + ' km' +
          (selected.quote.distanceSource === 'estimate' ? ' (estimated)' : ' by road')}</Copy>
        <Copy>{'Your share for ' + query.count + (query.count === 1 ? ' seat' : ' seats') + ' · Fuel ' + money(selected.quote.fuel) + ' · Tolls ' + money(selected.quote.toll)}</Copy>
      </>}
      <Copy>Enter a lower total to make a fare offer. Use the request chat to agree pickup details with the driver.</Copy>
      <Field label="Your pickup landmark or highway exit" value={pickup} onChangeText={setPickup} maxLength={100} />
      <Copy>{'Drop-off · ' + (query.dropoffPoint?.label ?? query.to)}</Copy>
      <Field label="Offer a lower total (₹, optional)" value={bid} onChangeText={setBid} keyboardType="number-pad" maxLength={6} />
      {!!error && <Notice error>{error}</Notice>}
      <Button busy={busy} disabled={available < query.count} onPress={() => void request()}>
        {available === 0 ? 'Requests full' : available < query.count ? 'Not enough seats' : 'Send ride request'}
      </Button>
    </Card>
  </>;
  return <>
    {driverProfile}
    <View style={ui.between}><Title>Highway rides</Title><Button tone="secondary" onPress={() => go('home')}>Edit search</Button></View>
    <Copy>{query.from + ' → ' + query.to + ' · ' + dateLabel(query.date) + ' · ' + query.count + ' passengers'}</Copy>
    <RideDates value={query.date} onChange={(date) => setQuery({ ...query, date })} />
    {!!error && <Notice error>{error}</Notice>}
    {loading ? <Copy>Finding active drivers…</Copy> : offers.length ? offers.map((offer) => <MarketplaceRideCard
      key={offer.id} driver={offer.driver} vehicle={offer.car + ' · ' + offer.plate}
      from={offer.from} to={offer.to} departure={offer.departure} arrival={offer.arrival} rating={offer.rating}
      stops={offer.stops}
      availability={offer.luggage + ' · ' + (offer.available === 0 ? 'Requests full' : offer.available + ' seats left')}
      full={offer.available < query.count}
      pickup={pickupLabel(offer, query.from)} contribution={offer.quote?.total ?? 0}
      onDriver={() => setDriverOfferId(offer.id)}
      onSelect={() => { setPickup(query.pickupPoint?.label || pickupLabel(offer, query.from)); setBid(''); setSelected(offer); }}
    />) : <Empty title="No matching active drivers" text="Try a different date or route. Sample rides are available from the sign-in screen." />}
  </>;
}

export function MarketDriver({ publishing = false }: { publishing?: boolean }) {
  const go = useGo();
  const { session } = useIdentity();
  const token = session?.token;
  const vehicles = session?.profile.vehicles ?? [];
  const [offers, setOffers] = useState<Offer[]>([]);
  const [vehicleId, setVehicle] = useState('');
  const [seats, setSeats] = useState(1);
  const [from, setFrom] = useState<City>('Kochi');
  const [to, setTo] = useState<City>('Kozhikode');
  const [pickups, setPickups] = useState<{ city: City; landmark: string }[]>([]);
  const [findingStops, setFindingStops] = useState(false);
  const [stopStatus, setStopStatus] = useState('');
  const [date, setDate] = useState(demoDate);
  const [boot, setBoot] = useState(true);
  const [draft, setDraft] = useState({ pickup: '', departure: '08:00', arrival: '12:30', fuel: '', toll: '', exterior: '', interior: '', portrait: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const vehicle = vehicles.find((item) => item.id === vehicleId) ?? vehicles[0];
  const hasVehicle = !!vehicle;
  const { trips } = useRequests();
  const pending = trips.filter((trip) => trip.ride.owner === session?.id && trip.status === 'pending').length;
  const change = (key: keyof typeof draft, value: string) => setDraft({ ...draft, [key]: value });

  useEffect(() => {
    if (!publishing || !token || !hasVehicle || from === to) return;
    let active = true;
    setFindingStops(true); setStopStatus('');
    const params = new URLSearchParams({ from, to });
    const timer = setTimeout(() => void api<{ stops: City[]; source: 'road' | 'estimate' }>('/market/route-stops?' + params, { token })
      .then(({ stops, source }) => {
        if (!active) return;
        setPickups(stops.slice(0, 4).map((city) => ({ city, landmark: city + ' highway pickup' })));
        setStopStatus(stops.length ? (source === 'road' ? 'Suggested from Google Maps. Review the pickup points before publishing.' :
          'Suggested from a saved highway corridor. Review the pickup points before publishing.') :
          'No intermediate cities suggested. Add a pickup if your route goes through one.');
      }).catch(() => { if (active) setStopStatus('Could not suggest stops. You can add your pickup points manually.'); })
      .finally(() => { if (active) setFindingStops(false); }), 300);
    return () => { active = false; clearTimeout(timer); };
  }, [publishing, token, from, to, hasVehicle]);

  function changeEndpoint(setCity: (city: City) => void, city: City) {
    setPickups([]); setFindingStops(false); setStopStatus('');
    setCity(city);
  }

  useFocusEffect(useCallback(() => {
    let current = true;
    if (!publishing && token) void api<Offer[]>('/market/offers', { token }).then((items) => {
      if (current) setOffers(items.filter((item) => item.mine));
    }).catch((failure) => { if (current) setError(errorText(failure)); });
    return () => { current = false; };
  }, [token, publishing]));

  async function post() {
    if (!vehicle || !token) return;
    if (draft.arrival <= draft.departure) { setError('Choose an arrival time after departure on the same day.'); return; }
    setBusy(true); setError('');
    try {
      await api('/market/offers', { token, method: 'POST', body: {
        ...draft, vehicle: vehicle.id, seats, from, to, pickups, date, boot, fuel: Number(draft.fuel), toll: Number(draft.toll),
      } });
      go('driver');
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  async function toggle(offer: Offer, active: boolean) {
    setBusy(true); setError('');
    try {
      await api('/market/offers/' + offer.id, { token, method: 'PATCH', body: { active } });
      setOffers((items) => items.map((item) => item.id === offer.id ? { ...item, active } : item));
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  if (!publishing) return <>
    <View style={ui.between}><Title>Rider dashboard</Title><Pill>{pending + ' pending requests'}</Pill></View>
    <Card><Title small>Drive and receive bookings</Title>
      <Copy>Publish with one of your saved vehicles. Use the Active switch to pause or resume new requests.</Copy>
      <View style={ui.row}>
        <Button onPress={() => go('publish')}>Publish a ride</Button>
        <Button tone="secondary" onPress={() => go('trips')}>Requests and trips</Button>
        <Button tone="secondary" onPress={() => go('wallet')}>Driver wallet</Button>
      </View>
    </Card>
    {!!error && <Notice error>{error}</Notice>}
    {offers.length ? offers.map((offer) => {
      const confirmed = trips.filter((trip) => trip.offer === offer.id && (trip.status === 'accepted' || trip.status === 'arrived'));
      const remaining = Math.min(offer.seats, ...confirmed.map((trip) => trip.seatsLeft));
      const route = [offer.from, ...offer.stops, offer.to];
      const upcomingPickups = trips.filter((trip) => trip.offer === offer.id &&
        (trip.status === 'pending' || (trip.status === 'accepted' && trip.stage !== 'in_progress')))
        .sort((first, second) => route.indexOf(first.from) - route.indexOf(second.from));
      return <Card key={offer.id}>
      <Title small>{offer.from + ' → ' + offer.to}</Title>
      <Pill>{remaining ? remaining + ' seats left on the busiest segment' : 'Requests full on part of this route'}</Pill>
      {upcomingPickups.length > 0 && <Title small>Passenger pickups in route order</Title>}
      {upcomingPickups.map((trip) => <View key={trip.id} style={ui.between}>
        <View style={ui.row}>
          <Icon name="person-circle-outline" size={28} />
          <View style={ui.stack}>
            <Text style={ui.label}>{trip.passengerName + ' · ' + trip.from + (offer.stops.includes(trip.from) ? ' · Intermediate pickup' : '')}</Text>
            <Copy>{trip.pickup + ' · ' + trip.seats + (trip.seats === 1 ? ' seat' : ' seats')}</Copy>
          </View>
        </View>
        <Pill neutral>{trip.status === 'accepted' ? 'Accepted' : 'Pending'}</Pill>
        <Button tone="secondary" icon="location-outline" onPress={() => go('trips', trip.id)}>View pickup details</Button>
      </View>)}
      <Copy>{offer.car + ' · ' + offer.plate + ' · ' + dateLabel(offer.date)}</Copy>
      <Copy>{formatRideTime(offer.departure) + '–' + formatRideTime(offer.arrival)}</Copy>
      <Copy>{'Fuel budget ' + money(offer.fuel) + ' · Tolls ' + money(offer.toll)}</Copy>
      <View style={ui.between}><Text style={ui.label}>Accepting new requests</Text>
        <Switch accessibilityLabel={'Active ride ' + offer.from + ' to ' + offer.to} disabled={busy}
          value={offer.active} onValueChange={(active) => void toggle(offer, active)} /></View>
    </Card>; }) : <Empty title="No rides published" text="Publish your highway route to begin receiving requests." />}
  </>;

  if (!vehicle) return <><Title>Publish a ride</Title><Empty title="Add a vehicle first" text="Save a car and its passenger seat capacity in your profile." />
    <Button onPress={() => go('profile')}>Add vehicle in Profile</Button></>;

  return <>
    <Title>Publish a ride</Title>
    <Card><Title small>Vehicle and capacity</Title>
      <View style={ui.row}>{vehicles.map((item) => <Button key={item.id} tone={vehicle.id === item.id ? 'primary' : 'secondary'}
        onPress={() => { setVehicle(item.id); setSeats(Math.min(item.seats, seats)); }}>{item.model + ' · ' + item.plate}</Button>)}</View>
      <Counter label="Available passenger seats" value={seats} max={vehicle.seats} onChange={setSeats} />
      <View style={ui.between}><Text style={ui.label}>Boot space available</Text>
        <Switch accessibilityLabel="Boot space available" value={boot} onValueChange={setBoot} /></View>
    </Card>
    <Card><Title small>Highway route</Title>
      <CitySelect label="Source city" value={from} onChange={(city) => { if (city !== from) changeEndpoint(setFrom, city); }} />
      <CitySelect label="Destination" destination value={to} onChange={(city) => { if (city !== to) changeEndpoint(setTo, city); }} />
      <Copy>{[from, ...pickups.map((stop) => stop.city), to].join(' → ')}</Copy>
      {findingStops ? <Copy>Finding intermediate pickup cities…</Copy> : !!stopStatus && <Copy>{stopStatus}</Copy>}
      <Button tone="secondary" icon="map-outline" disabled={findingStops || from === to} onPress={() => {
        void openRoute(from, to, pickups.map((stop) => stop.city)).catch((failure) => setError(errorText(failure)));
      }}>Preview route in Google Maps</Button>
      {pickups.map((stop, index) => <View key={index} style={ui.stack}>
        <CitySelect label={'Pickup city ' + (index + 1)} value={stop.city}
          onChange={(city) => setPickups((items) => items.map((item, row) => row === index ? { ...item, city } : item))} />
        <Field label={'Highway exit or landmark ' + (index + 1)} value={stop.landmark}
          onChangeText={(landmark) => setPickups((items) => items.map((item, row) => row === index ? { ...item, landmark } : item))} maxLength={100} />
        <Button tone="secondary" onPress={() => setPickups((items) => items.filter((_, row) => row !== index))}>{'Remove pickup ' + (index + 1)}</Button>
      </View>)}
      <Button tone="secondary" disabled={findingStops || pickups.length >= 4} onPress={() => {
        const city = cities.find((item) => item !== from && item !== to && !pickups.some((stop) => stop.city === item));
        if (city) setPickups([...pickups, { city, landmark: '' }]);
      }}>Add intermediate pickup</Button>
      <Field label="Highway exit or starting pickup landmark" value={draft.pickup} onChangeText={(value) => change('pickup', value)} maxLength={100} />
      <DateSelect value={date} onChange={setDate} />
      <TimeSelect label="Departure time" value={draft.departure} onChange={(value) => change('departure', value)} />
      <TimeSelect label="Expected arrival time" value={draft.arrival} onChange={(value) => change('arrival', value)} />
    </Card>
    <Card><Title small>Fuel, tolls and photos</Title>
      <Field label="Total route fuel cost in ₹" value={draft.fuel} onChangeText={(value) => change('fuel', value)} keyboardType="number-pad" />
      <Field label="Total route toll cost in ₹" value={draft.toll} onChangeText={(value) => change('toll', value)} keyboardType="number-pad" />
      <Copy>Passenger shares use the distance between their boarding and drop-off cities and the seats they book.</Copy>
      <Field label="Driver photo HTTPS link (optional)" value={draft.portrait} onChangeText={(value) => change('portrait', value)} autoCapitalize="none" />
      <Field label="Vehicle exterior HTTPS link (optional)" value={draft.exterior} onChangeText={(value) => change('exterior', value)} autoCapitalize="none" />
      <Field label="Vehicle interior HTTPS link (optional)" value={draft.interior} onChangeText={(value) => change('interior', value)} autoCapitalize="none" />
      {!!error && <Notice error>{error}</Notice>}
      <Button busy={busy} disabled={findingStops || from === to} onPress={() => void post()}>Publish and go active</Button>
    </Card>
  </>;
}

const styles = StyleSheet.create({
  planning: { gap: 14 },
  form: { minWidth: 0 },
  welcome: { minHeight: 166, backgroundColor: '#17382B', borderRadius: 24, padding: 20,
    justifyContent: 'center', overflow: 'hidden', gap: 5 },
  welcomeWide: { flex: 1, minWidth: 0 },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(10,22,58,0.69)' },
  hello: { color: colors.accent, fontSize: 14, fontWeight: '800', marginTop: 6 },
  heroTitle: { color: colors.white, fontWeight: '900', fontSize: 33, letterSpacing: -0.7 },
  heroCopy: { color: '#E2F3E7', fontSize: 14 },
  schedule: { gap: 12 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.pale },
});

