import { useState } from 'react';
import { Text, View } from 'react-native';
import { LiveTracker } from '@ridemate/live-tracker';
import { DriverWallet } from '@ridemate/wallet';
import { formatRideTime } from '@ridemate/ride-search';
import { Button, Card, Copy, Empty, Field, money, Notice, Pill, Title, ui } from '@ridemate/ui';
import { dateLabel, demoDate } from './demo';
import type { City } from './demo';
import { CitySelect, Counter, DateSelect, TimeSelect } from './forms';
import { useGo } from './navigation';
import { useDemo } from './session';

export function Driver() {
  const go = useGo();
  const { user, rides, published } = useDemo();
  const own = rides.filter((ride) => published.includes(ride.id));
  return <>
    <Title>Driver dashboard</Title>
    <Card>
      <View style={ui.between}><Title small>{'Ready to drive, ' + user.name.split(' ')[0] + '?'}</Title><Pill>Verified demo</Pill></View>
      <Copy>Offer your empty seats and share the cost of your intercity trip.</Copy>
      <View style={ui.row}>
        <Button onPress={() => go('publish')} icon="add-circle-outline">Publish a ride</Button>
        <Button tone="secondary" onPress={() => go('wallet')} icon="wallet-outline">Driver wallet</Button>
      </View>
    </Card>
    <Title small>Published rides</Title>
    {own.length ? own.map((ride) => <Card key={ride.id}>
      <View style={ui.between}><Title small>{ride.from + ' → ' + ride.to}</Title><Pill>{ride.seats + ' seats remaining'}</Pill></View>
      <Copy>{dateLabel(ride.date) + ' · ' + formatRideTime(ride.departure) + ' · ' + money(ride.fare) + ' per seat'}</Copy>
    </Card>) : <Empty title="No published rides" text="Your offers will appear here as soon as you publish them." icon="car-outline" />}
  </>;
}

export function Publish() {
  const go = useGo();
  const { publish } = useDemo();
  const [from, setFrom] = useState<City>('Kochi');
  const [to, setTo] = useState<City>('Thrissur');
  const [stop, setStop] = useState<City | null>(null);
  const [date, setDate] = useState(demoDate);
  const [seats, setSeats] = useState(2);
  const [departure, setDeparture] = useState('08:00');
  const [arrival, setArrival] = useState('10:00');
  const [pickup, setPickup] = useState('');
  const [car, setCar] = useState('');
  const [fare, setFare] = useState('');
  const [error, setError] = useState('');

  function submit() {
    const amount = Number(fare);
    if (from === to || stop === from || stop === to) return setError('Choose different starting, pickup, and destination cities.');
    if (arrival <= departure) return setError('Choose an arrival time after departure on the same day.');
    if (!pickup.trim() || !car.trim() || !/^\d+$/.test(fare.trim()) || !Number.isSafeInteger(amount) || amount <= 0) {
      return setError('Add a pickup landmark, a car model and a positive whole-rupee fare.');
    }
    publish({ from, to, stops: stop ? [stop] : [], date, seats, departure, arrival,
      pickup: pickup.trim(), car: car.trim(), fare: amount, luggage: '1 bag per rider' });
    go('driver');
  }

  return <>
    <Title>Publish a ride</Title>
    <Card>
      <Title small>Route and schedule</Title>
      <CitySelect label="Starting city" value={from} onChange={setFrom} />
      <CitySelect label="Destination" destination value={to} onChange={setTo} />
      <Field label="Starting pickup landmark" placeholder="e.g. Edappally Metro" value={pickup} onChangeText={setPickup} maxLength={80} />
      {stop ? <>
        <CitySelect label="Intermediate pickup city" value={stop} onChange={setStop} />
        <Button tone="secondary" onPress={() => setStop(null)}>Remove intermediate pickup</Button>
      </> : <Button tone="secondary" icon="add-outline" onPress={() => setStop('Alappuzha')}>Add intermediate pickup</Button>}
      <DateSelect value={date} onChange={setDate} />
      <TimeSelect label="Departure time" value={departure} onChange={setDeparture} />
      <TimeSelect label="Expected arrival time" value={arrival} onChange={setArrival} />
    </Card>
    <Card>
      <Title small>Vehicle and seats</Title>
      <Field label="Car model" placeholder="e.g. Tata Nexon" value={car} onChangeText={setCar} maxLength={60} />
      <Counter value={seats} max={4} label="Open seats" onChange={setSeats} />
      <Field label="Contribution per seat in ₹" value={fare} onChangeText={setFare} keyboardType="number-pad" placeholder="e.g. 250" maxLength={6} />
      <Notice>The listing uses demo verification and simulated payments.</Notice>
      {!!error && <Notice error>{error}</Notice>}
      <Button icon="car-outline" onPress={submit}>Publish demo ride</Button>
    </Card>
  </>;
}

export function Tracking({ id }: { id?: string }) {
  const go = useGo();
  const { bookings, arrive, log } = useDemo();
  const booking = id ? bookings.find((item) => item.id === id) : bookings.find((item) => !item.arrived) ?? bookings[0];
  if (!booking) return <>
    <Title>Live trip tracking</Title>
    <Empty title="No trip to track" text="Reserve seats and open the tracker from your booking." icon="navigate-outline" />
    <Button onPress={() => go('home')}>Explore rides</Button>
  </>;
  const fullRoute = [booking.ride.from, ...booking.ride.stops, booking.ride.to];
  const route = fullRoute.slice(fullRoute.indexOf(booking.from), fullRoute.indexOf(booking.to) + 1);
  return <>
    <Title>Live trip tracking</Title>
    <Copy>{booking.id + ' · ' + booking.ride.driver}</Copy>
    <LiveTracker key={booking.id} route={route} arrived={booking.arrived}
      onAlert={() => log('Demo SOS · ' + booking.id)} onArrival={() => arrive(booking.id)} />
  </>;
}

export function Wallet() {
  const { wallet, payout } = useDemo();
  return <><Title>Driver wallet</Title><DriverWallet entries={wallet} onPayout={payout} /></>;
}

export function Admin() {
  const { activity, bookings, published } = useDemo();
  const stats = [
    ['Bookings', bookings.length],
    ['Published rides', published.length],
    ['Demo SOS alerts', activity.filter((event) => event.label.startsWith('Demo SOS')).length],
  ] as const;
  return <>
    <Title>Admin monitoring</Title>
    <Copy>Activity recorded during this local demo session.</Copy>
    <Card><View style={ui.between}>{stats.map(([label, value]) =>
      <View key={label} style={ui.stack}><Text style={ui.h1}>{value}</Text><Copy>{label}</Copy></View>)}</View></Card>
    <Title small>Recent activity</Title>
    {activity.length ? <Card>{activity.slice(0, 20).map((event, index) => <View key={event.time + '-' + index} style={ui.between}>
      <Text style={ui.label}>{event.label}</Text>
      <Copy>{new Date(event.time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</Copy>
    </View>)}</Card> : <Empty title="No session activity" text="Bookings, ride publishing and simulated safety alerts will show up here." icon="pulse-outline" />}
  </>;
}

