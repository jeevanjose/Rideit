import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import type { Ride } from '@ridemate/ride-search';
import { matchRides } from '@ridemate/ride-search';
import type { WalletEntry } from '@ridemate/wallet';
import { walletBalance } from '@ridemate/wallet';
import { demoDate, seedRides } from './demo';
import type { Activity, Booking, Search } from './demo';
import { useIdentity } from './identity';

const demoUser = { name: 'Ananya Nair', email: '' };

function useDemoSession() {
  const identity = useIdentity();
  const [user, setUser] = useState(demoUser);
  const [rides, setRides] = useState(seedRides);
  const [query, setQuery] = useState<Search>({ from: 'Kochi', to: 'Kozhikode', date: demoDate(), count: 1 });
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [published, setPublished] = useState<string[]>([]);
  const [wallet, setWallet] = useState<WalletEntry[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [searches, setSearches] = useState<Record<string, Search[]>>({});
  const owner = identity.session?.id ?? 'sample';
  const history = searches[owner] ?? [];

  function rememberRoute(route: Search) {
    setSearches((items) => ({
      ...items,
      [owner]: [route, ...(items[owner] ?? []).filter((item) => item.from !== route.from || item.to !== route.to)].slice(0, 8),
    }));
  }

  function log(label: string) {
    setActivity((items) => [{ label, time: Date.now() }, ...items]);
  }

  function reserve(ride: Ride, seats: number) {
    if (!matchRides(rides, { ...query, count: seats }).some((result) => result.ride.id === ride.id)) return;
    const booking = { id: 'RM-' + (1001 + bookings.length), ride,
      from: query.from, to: query.to, seats, total: seats * ride.fare, arrived: false };
    setBookings((current) => [booking, ...current]);
    setRides((current) => current.map((item) => item.id === ride.id ? { ...item, seats: item.seats - seats } : item));
    if (published.includes(ride.id)) {
      setWallet((items) => [...items, { id: booking.id, label: 'Booking ' + booking.id, amount: booking.total }]);
    }
    log('Booking confirmed · ' + booking.id);
    return booking;
  }

  function publish(draft: Omit<Ride, 'id' | 'driver' | 'rating' | 'verified'>) {
    const id = 'published-' + (published.length + 1);
    setRides((items) => [{ ...draft, id, driver: user.name, rating: 0, verified: true }, ...items]);
    setPublished((ids) => [...ids, id]);
    log('Ride published · ' + draft.from + ' to ' + draft.to);
  }

  function arrive(id: string) {
    setBookings((items) => items.map((item) => item.id === id ? { ...item, arrived: true } : item));
    log('Safe arrival confirmed · ' + id);
  }

  function payout(amount: number) {
    if (amount <= 0 || amount !== walletBalance(wallet)) return;
    setWallet((items) => [...items, { id: 'payout-' + items.length, label: 'Simulated payout', amount: -amount }]);
    log('Simulated driver payout');
  }

  return { user, setUser, rides, query, setQuery, bookings, published, wallet, activity, history, rememberRoute, log, reserve, publish, arrive, payout };
}

const Session = createContext<ReturnType<typeof useDemoSession> | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  return <Session.Provider value={useDemoSession()}>{children}</Session.Provider>;
}

export function useDemo() {
  const session = useContext(Session);
  if (!session) throw new Error('DemoProvider is required');
  return session;
}

