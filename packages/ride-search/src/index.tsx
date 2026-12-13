import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, colors, Copy, Empty, Icon, money, Pill, ui } from '@ridemate/ui';
import { matchRides } from './match';
import type { Criteria, Ride } from './match';
import { formatRideTime } from './time';

export type { Criteria, Ride } from './match';
export { matchRides } from './match';
export { formatRideTime, rideTimeParts, toRideTime } from './time';

export function RideTimeline({ from, to, departure, arrival }: Pick<Ride, 'from' | 'to' | 'departure' | 'arrival'>) {
  return <View style={styles.timeline}>
    <View style={ui.grow}><Text style={styles.time}>{formatRideTime(departure)}</Text><Copy>{from}</Copy></View>
    <View style={styles.connector}><View style={styles.line} /><Icon name="car-sport-outline" size={16} /><View style={styles.line} /></View>
    <View style={[ui.grow, { alignItems: 'flex-end' }]}><Text style={styles.time}>{formatRideTime(arrival)}</Text><Copy>{to}</Copy></View>
  </View>;
}

export function MarketplaceRideCard({ driver, vehicle, from, to, stops = [], departure, arrival, pickup, availability, contribution, rating, onSelect, onDriver, full }: {
  driver: string; vehicle: string; from: string; to: string; stops?: string[]; departure: string; arrival: string;
  pickup: string; availability: string; contribution: number; rating?: number; onSelect: () => void; onDriver?: () => void; full?: boolean;
}) {
  return <Card>
    <View style={ui.between}>
      <View style={ui.row}><View style={styles.avatar}><Icon name="person-outline" /></View>
        <View>{onDriver ? <Pressable accessibilityRole="button" accessibilityLabel={'View driver profile for ' + driver}
          style={{ minHeight: 44, justifyContent: 'center' }} onPress={onDriver}>
          <Text style={[styles.name, { color: colors.blue, textDecorationLine: 'underline' }]}>{driver}</Text>
        </Pressable> : <Text style={styles.name}>{driver}</Text>}<Copy>{vehicle}</Copy></View>
      </View>
      {rating ? <Pill>{'★ ' + rating.toFixed(1)}</Pill> : <Pill neutral>Verification pending</Pill>}
    </View>
    <RideTimeline from={from} to={to} departure={departure} arrival={arrival} />
    {!!stops.length && <Copy>{'Via ' + stops.join(' → ')}</Copy>}
    <Copy><Icon name="location-outline" size={15} /> {pickup}</Copy>
    <Pill neutral>{availability}</Pill>
    <View style={ui.between}>
      <View><Text style={styles.price}>{money(contribution)}</Text><Copy>Total contribution</Copy></View>
      <Button tone={full ? 'secondary' : 'primary'} onPress={onSelect}>{full ? 'View full ride' : 'View driver and car'}</Button>
    </View>
  </Card>;
}

export function RideCard({ result, onSelect }: {
  result: ReturnType<typeof matchRides>[number]; onSelect: () => void;
}) {
  const { ride, score, pickup } = result;
  return <Card>
    <View style={ui.between}>
      <View style={ui.row}>
        <View style={styles.avatar}><Icon name="person-outline" /></View>
        <View><Text style={styles.name}>{ride.driver}</Text><Copy>{ride.car}</Copy></View>
      </View>
      <View style={ui.row}>
        {ride.verified && <Pill>Verified demo</Pill>}
        <Pill neutral>{ride.rating ? '★ ' + ride.rating.toFixed(1) : 'New driver'}</Pill>
      </View>
    </View>
    <RideTimeline from={ride.from} to={ride.to} departure={ride.departure} arrival={ride.arrival} />
    <Copy><Icon name="location-outline" size={15} /> {pickup}</Copy>
    <View style={ui.row}>
      <Pill neutral>{ride.seats + ' seats left'}</Pill>
      <Pill neutral>{ride.luggage}</Pill>
      <Pill>{score + '% match'}</Pill>
    </View>
    <View style={ui.between}>
      <View style={ui.row}><Text style={styles.price}>{money(ride.fare)}</Text><Copy>per seat</Copy></View>
      <Button icon="arrow-forward-outline" onPress={onSelect}>View ride</Button>
    </View>
  </Card>;
}

export function RideSearch({ rides, query, onSelect }: {
  rides: readonly Ride[]; query: Criteria; onSelect: (ride: Ride) => void;
}) {
  const results = matchRides(rides, query);
  if (!results.length) return <Empty title="No matching rides" text="Try another date, route, or number of seats." />;
  return <View style={styles.results}>
    <Copy>{results.length + (results.length === 1 ? ' ride available' : ' rides available')}</Copy>
    {results.map((result) => <RideCard key={result.ride.id} result={result} onSelect={() => onSelect(result.ride)} />)}
  </View>;
}

const styles = StyleSheet.create({
  results: { gap: 13 },
  avatar: { width: 43, height: 43, borderRadius: 14, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 16, fontWeight: '800', color: colors.ink },
  timeline: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13,
    backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1, borderRadius: 16 },
  connector: { width: 48, flexDirection: 'row', alignItems: 'center', gap: 3 },
  line: { height: 1, flex: 1, backgroundColor: colors.border },
  time: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  price: { color: colors.blue, fontSize: 22, fontWeight: '800' },
});

