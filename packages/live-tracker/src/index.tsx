import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Card, colors, Copy, Icon, Notice, Pill, Title, ui } from '@ridemate/ui';
import { canConfirmArrival, stopReached } from './progress';

export function RouteProgress({ route, reached }: { route: readonly string[]; reached: (city: string, index: number) => boolean }) {
  return <View style={styles.map}>{route.map((city, index) => {
    const visited = reached(city, index);
    return <View key={city} style={styles.stop}>
      <View style={[styles.marker, visited && styles.reached]}>
        <Icon name={visited ? 'checkmark' : 'location-outline'} size={18} color={visited ? colors.ink : colors.white} />
      </View>
      <Text style={styles.city}>{city}</Text>
      <Text style={styles.status}>{visited ? 'Reached' : 'Upcoming'}</Text>
    </View>;
  })}</View>;
}

export function LiveTracker({ route, arrived, onAlert, onArrival }: {
  route: readonly string[]; arrived: boolean; onAlert: () => void; onArrival: () => void;
}) {
  const [step, setStep] = useState(0);
  const [alert, setAlert] = useState<'idle' | 'confirm' | 'sent'>('idle');
  const finalStep = route.length - 1;
  return <>
    <Card>
      <View style={ui.between}><Title small>Route progress</Title><Pill>{arrived ? 'Arrived safely' : 'GPS simulation'}</Pill></View>
      <RouteProgress route={route} reached={(_city, index) => stopReached(index, step, arrived)} />
      {arrived ? <Notice>Safe arrival confirmed for this booking.</Notice> :
        !canConfirmArrival(route.length, step, arrived) ?
          <Button disabled={step >= finalStep} onPress={() => setStep(step + 1)} icon="navigate-outline">Advance demo location</Button> :
          <Button icon="checkmark-circle-outline" onPress={onArrival}>Confirm safe arrival</Button>}
    </Card>
    {!arrived && <Card>
      <Title small>Trip safety</Title>
      <Copy>Demo SOS logs an alert in this session. No emergency services are contacted.</Copy>
      {alert === 'sent' ? <Notice>Demo SOS recorded. View it in Admin monitoring.</Notice> : alert === 'confirm' ?
        <View style={ui.row}>
          <Button tone="danger" onPress={() => { onAlert(); setAlert('sent'); }}>Send demo SOS</Button>
          <Button tone="secondary" onPress={() => setAlert('idle')}>Cancel</Button>
        </View> : <Button icon="warning-outline" tone="danger" onPress={() => setAlert('confirm')}>SOS</Button>}
    </Card>}
  </>;
}

const styles = StyleSheet.create({
  map: { gap: 18, borderRadius: 16, backgroundColor: '#17382B', padding: 18 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  marker: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: '#286045' },
  reached: { backgroundColor: colors.accent },
  city: { flex: 1, color: colors.white, fontWeight: '800', fontSize: 15 },
  status: { color: '#E2F3E7', fontSize: 12, fontWeight: '700' },
});

