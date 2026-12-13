export type Ride = {
  id: string; from: string; to: string; stops: string[];
  driver: string; car: string; rating: number; verified: boolean;
  departure: string; arrival: string; date: string; pickup: string;
  seats: number; luggage: string; fare: number;
};

export type Criteria = { from: string; to: string; date: string; count: number };

export function matchRides(rides: readonly Ride[], query: Criteria) {
  return rides.flatMap((ride) => {
    const route = [ride.from, ...ride.stops, ride.to];
    const start = route.indexOf(query.from);
    const end = route.indexOf(query.to);
    if (start < 0 || end <= start || ride.date !== query.date || ride.seats < query.count) return [];
    return [{
      ride, score: start === 0 && end === route.length - 1 ? 100 : 94,
      pickup: start === 0 ? ride.pickup : query.from + ' pickup · meeting point to be agreed',
    }];
  }).sort((a, b) => b.score - a.score || a.ride.departure.localeCompare(b.ride.departure));
}

