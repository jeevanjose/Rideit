import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { matchRides, RideSearch, RideTimeline } from '@ridemate/ride-search';
import { Button, Card, colors, Copy, Empty, Icon, money, Notice, Pill, Title, ui } from '@ridemate/ui';
import { dateLabel, demoDate } from './demo';
import type { City } from './demo';
import { Counter, DateSelect, RideDates } from './forms';
import { RoutePicker } from './route-picker';
import { useGo } from './navigation';
import { useDemo } from './session';

const road = require('../assets/kerala-road.jpg');
const popular: { from: City; to: City }[] = [
  { from: 'Kochi', to: 'Kozhikode' }, { from: 'Kochi', to: 'Thrissur' }, { from: 'Kochi', to: 'Alappuzha' },
];

export function Hero() {
  const wide = useWindowDimensions().width >= 640;
  return <View style={[styles.hero, wide && styles.wideHero]}>
    <Image source={road} resizeMode="cover" style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} accessibilityIgnoresInvertColors />
    <View style={styles.scrim} />
    <View style={styles.heroBody}>
      <View style={styles.heroTag}><Icon name="location-outline" size={15} color="#CFDCFF" /><Text style={styles.heroTagText}>INTERCITY CARPOOLING IN KERALA</Text></View>
      <Text style={[styles.heroTitle, wide && { fontSize: 46 }]} accessibilityRole="header">Share the ride.{'\n'}<Text style={styles.heroAccent}>Split the cost.</Text></Text>
      <Text style={styles.heroCopy}>Travel smarter with people headed your way.</Text>
    </View>
  </View>;
}

export function Home() {
  const go = useGo();
  const desktop = useWindowDimensions().width >= 1050;
  const { user, setQuery, query, bookings, rides } = useDemo();
  const [error, setError] = useState('');
  const upcoming = bookings.find((booking) => !booking.arrived);

  function search() {
    if (query.from === query.to) { setError('Choose a destination different from your starting city.'); return; }
    setError('');
    go('rides');
  }

  return <>
    <View style={ui.between}>
      <View style={ui.stack}>
        <Title>{'Hi, ' + user.name.split(/\s/)[0]}</Title>
        <Copy>Where are you headed today?</Copy>
      </View>
      <Button tone="secondary" icon="add-circle-outline" onPress={() => go('publish')}>Offer a ride</Button>
    </View>
    <View style={[styles.columns, desktop && { flexDirection: 'row' }]}>
      <View style={[styles.columns, desktop && { flex: 2, minWidth: 0 }]}>
        <Card>
          <View style={ui.row}><View style={styles.tile}><Icon name="search-outline" /></View><Title small>Find a ride</Title></View>
          <RoutePicker query={query} onChange={setQuery} />
          <View style={[styles.formPair, desktop && { flexDirection: 'row' }]}>
            <View style={desktop ? ui.grow : undefined}><DateSelect value={query.date} onChange={(date) => setQuery({ ...query, date })} /></View>
            <View style={desktop ? ui.grow : undefined}><Counter label="Passengers" value={query.count} max={4} onChange={(count) => setQuery({ ...query, count })} /></View>
          </View>
          {!!error && <Notice error>{error}</Notice>}
          <Button icon="search" onPress={search}>Search rides</Button>
        </Card>
        <Title small>Popular routes</Title>
        <View style={[styles.formPair, desktop && { flexDirection: 'row' }]}>
          {popular.map(({ from, to }) => {
            const prices = rides.filter((ride) => ride.from === from && ride.to === to && ride.seats > 0 && ride.date === demoDate()).map((ride) => ride.fare);
            return <Pressable key={to} accessibilityRole="button" accessibilityLabel={from + ' to ' + to}
              onPress={() => { setQuery({ from, to, count: 1, date: demoDate() }); go('rides'); }}
              style={({ pressed }) => [styles.routeCard, desktop && ui.grow, pressed && { backgroundColor: colors.pale }]}>
              <View style={ui.between}><View style={styles.tile}><Icon name="trail-sign-outline" size={18} /></View><Icon name="arrow-forward-outline" size={17} /></View>
              <Text style={ui.label}>{from + ' → ' + to}</Text>
              <Copy>{prices.length ? 'From ' + money(Math.min(...prices)) : 'Check availability'}</Copy>
            </Pressable>;
          })}
        </View>
      </View>
      <View style={[styles.columns, desktop && { flex: 1, minWidth: 0 }]}>
        <Card>
          <View style={ui.row}><View style={styles.tile}><Icon name="ticket-outline" /></View><Title small>Upcoming trip</Title></View>
          {upcoming ? <>
            <Text style={ui.label}>{upcoming.from + ' → ' + upcoming.to}</Text>
            <Copy>{dateLabel(upcoming.ride.date) + ' · ' + upcoming.seats + (upcoming.seats === 1 ? ' seat' : ' seats')}</Copy>
            <Button tone="secondary" icon="navigate-outline" onPress={() => go('tracker', upcoming.id)}>Open tracker</Button>
          </> : <Copy>Your next booking will appear here.</Copy>}
        </Card>
      </View>
    </View>
  </>;
}

export function Results() {
  const go = useGo();
  const { query, setQuery, rides } = useDemo();
  return <>
    <View style={ui.between}><Title>Available rides</Title><Button tone="secondary" icon="create-outline" onPress={() => go('home')}>Edit search</Button></View>
    <Copy>{query.from + ' → ' + query.to + ' · ' + dateLabel(query.date) + ' · ' + query.count + (query.count === 1 ? ' passenger' : ' passengers')}</Copy>
    <RideDates value={query.date} onChange={(date) => setQuery({ ...query, date })} />
    <RideSearch rides={rides} query={query} onSelect={(ride) => go('ride', ride.id)} />
  </>;
}

export function RideDetails({ id, selecting }: { id?: string; selecting: boolean }) {
  const go = useGo();
  const { rides, query, reserve } = useDemo();
  const ride = rides.find((item) => item.id === id);
  const [count, setCount] = useState(query.count);
  const [error, setError] = useState('');
  if (!ride || !matchRides([ride], { ...query, count: 0 }).length) return <>
    <Empty title="Ride unavailable" text="Run a new search to reopen ride details." />
    <Button onPress={() => go('home')}>Back to Explore</Button>
  </>;
  const route = [ride.from, ...ride.stops, ride.to];
  const pickup = query.from === ride.from ? ride.pickup : 'Meeting point to be agreed in ' + query.from;
  const validCount = count <= ride.seats;

  return <>
    <View style={ui.between}>
      <Title>{selecting ? 'Seat selection' : 'Ride details'}</Title>
      <Button tone="secondary" icon="arrow-back-outline" onPress={() => go(selecting ? 'ride' : 'rides', selecting ? ride.id : undefined)}>Back</Button>
    </View>
    <Card>
      <View style={ui.between}><Title small>{query.from + ' → ' + query.to}</Title><Pill>{dateLabel(ride.date)}</Pill></View>
      <RideTimeline from={ride.from} to={ride.to} departure={ride.departure} arrival={ride.arrival} />
      <Copy>{'Full route: ' + route.join(' → ')}</Copy>
      <Copy>{'Your pickup: ' + pickup}</Copy>
      <View style={ui.row}>
        <Pill neutral>{ride.seats + ' available seats'}</Pill><Pill neutral>{ride.luggage}</Pill>
      </View>
    </Card>
    {!selecting ? <>
      <Card><View style={ui.between}>
        <Title small>{ride.driver}</Title>{ride.verified && <Pill>Verified demo</Pill>}
      </View><Copy>{ride.car + ' · ' + (ride.rating ? '★ ' + ride.rating.toFixed(1) : 'New demo driver')}</Copy></Card>
      <Card><View style={ui.between}><Title small>{money(ride.fare) + ' per seat'}</Title><Button disabled={!ride.seats} onPress={() => go('booking', ride.id)}>Select seats</Button></View></Card>
    </> : <Card>
      <Title small>Reserve your seats</Title>
      {ride.seats > 0 && <Counter label="Seats" value={count} onChange={setCount} max={ride.seats} />}
      <View style={ui.between}><Copy>{count + ' × ' + money(ride.fare)}</Copy><Title small>{money(count * ride.fare)}</Title></View>
      <Notice>Simulated booking and payment. No money will be charged.</Notice>
      {!validCount && <Notice error>Not enough seats remain for this selection.</Notice>}
      {!!error && <Notice error>{error}</Notice>}
      <Button disabled={!validCount} icon="checkmark-circle-outline" onPress={() => {
        const booking = reserve(ride, count);
        if (booking) go('confirmation', booking.id);
        else setError('This ride no longer matches your search. Return to Explore and search again.');
      }}>Confirm demo booking</Button>
    </Card>}
  </>;
}

export function Trips({ id, confirmation = false }: { id?: string; confirmation?: boolean }) {
  const go = useGo();
  const { bookings } = useDemo();
  const items = confirmation ? bookings.filter((booking) => booking.id === id) : bookings;
  return <>
    <Title>{confirmation && items.length ? 'Booking confirmed' : 'My trips'}</Title>
    {confirmation && !!items.length && <Notice>Your demo booking is ready. No payment was collected.</Notice>}
    {items.length ? items.map((booking) => <Card key={booking.id}>
      <View style={ui.between}><Title small>{booking.from + ' → ' + booking.to}</Title><Pill>{booking.arrived ? 'Arrived safely' : 'Confirmed'}</Pill></View>
      <Copy>{booking.id + ' · ' + dateLabel(booking.ride.date) + ' · ' + booking.ride.driver}</Copy>
      <Copy>{booking.seats + (booking.seats === 1 ? ' seat' : ' seats') + ' · ' + money(booking.total) + ' simulated total'}</Copy>
      <Button tone="secondary" icon="navigate-outline" onPress={() => go('tracker', booking.id)}>Live tracker</Button>
    </Card>) : <Empty title="No bookings yet" text="Find a ride and reserve seats to start your first trip." icon="ticket-outline" />}
    <Button tone="secondary" onPress={() => go(confirmation ? 'trips' : 'home')}>{confirmation ? 'View my trips' : 'Explore rides'}</Button>
  </>;
}

const styles = StyleSheet.create({
  hero: { minHeight: 212, backgroundColor: '#142551', borderRadius: 23, overflow: 'hidden', justifyContent: 'center' },
  wideHero: { minHeight: 250 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(10, 22, 58, 0.57)' },
  heroBody: { padding: 25, gap: 10 },
  heroTag: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 15, backgroundColor: '#203A7B', paddingVertical: 6, paddingHorizontal: 9 },
  heroTagText: { color: '#E0E9FF', fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  heroTitle: { color: colors.white, fontSize: 34, fontWeight: '900', letterSpacing: -1.1 },
  heroAccent: { color: '#A6BEFF' },
  heroCopy: { color: '#E0E9FF', fontSize: 14, lineHeight: 21 },
  columns: { gap: 16, alignItems: 'stretch' },
  formPair: { gap: 10 },
  tile: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' },
  routeCard: { backgroundColor: colors.surface, gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 12 },
});

