import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { Button, Card, colors, Copy, Field, Icon, Notice, Title, ui } from '@ridemate/ui';
import { cities } from './demo';
import type { City, RidePoint, Search } from './demo';
import { canAdjustMapPin, TripMap, usesGoogleMap } from './trip-map';
import { api } from './api';
import { useIdentity } from './identity';

type LocatedPoint = RidePoint & { lat: number; lng: number };
const landmarks: Record<City, LocatedPoint[]> = {
  Kochi: [{ label: 'Edappally Metro', lat: 10.0253, lng: 76.3080 }, { label: 'LuLu Mall, Edappally', lat: 10.0270, lng: 76.3083 }, { label: 'Vyttila Mobility Hub', lat: 9.9681, lng: 76.3201 }],
  Thrissur: [{ label: 'Sakthan Bus Stand', lat: 10.5164, lng: 76.2151 }],
  Palakkad: [{ label: 'Palakkad Junction', lat: 10.8023, lng: 76.6415 }],
  Kozhikode: [{ label: 'Kozhikode Railway Station', lat: 11.2496, lng: 75.7799 }],
  Kottayam: [{ label: 'Kottayam Railway Station', lat: 9.5952, lng: 76.5342 }],
  Alappuzha: [{ label: 'Alappuzha Railway Station', lat: 9.4910, lng: 76.3193 }],
  Kollam: [{ label: 'Kollam Junction', lat: 8.8866, lng: 76.5953 }],
  Thiruvananthapuram: [{ label: 'Thiruvananthapuram Central', lat: 8.4887, lng: 76.9527 }],
};

type Stop = 'pickup' | 'dropoff';
type Selection = { kind: Stop; city: City; point?: RidePoint };

function localMatches({ lat, lng }: LocatedPoint) {
  return cities.flatMap((city) => landmarks[city].map((point) => ({
    point, city,
    distance: 111 * Math.hypot(point.lat - lat, (point.lng - lng) * Math.cos(lat * Math.PI / 180)),
  }))).sort((a, b) => a.distance - b.distance);
}

export function RoutePicker({ query, onChange }: { query: Search; onChange: (query: Search) => void }) {
  const token = useIdentity().session?.token;
  const [draft, setDraft] = useState<Selection>();
  const [filter, setFilter] = useState('');
  const [custom, setCustom] = useState('');
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const [placeSession, setPlaceSession] = useState('');
  const [suggestions, setSuggestions] = useState<{ id: string; label: string }[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [nearby, setNearby] = useState<{ gps: LocatedPoint; city?: City; places: LocatedPoint[]; google: boolean }>();
  const point = draft?.point;
  const coordinate = !custom.trim() && point?.lat !== undefined && point.lng !== undefined && (!point.placeId || usesGoogleMap) ?
    { lat: point.lat, lng: point.lng } : undefined;
  const city = draft?.city;
  const mapCenter = coordinate ?? (city && !point?.placeId ? landmarks[city][0] : undefined);

  useEffect(() => {
    setSuggestions([]);
    if (!city || !token || filter.trim().length < 3) return;
    let active = true;
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ query: filter.trim() + ', ' + city + ', Kerala', session: placeSession });
      void api<typeof suggestions>('/market/places?' + params, { token }).then((items) => {
        if (active) setSuggestions(items);
      }).catch(() => undefined);
    }, 400);
    return () => { active = false; clearTimeout(timer); };
  }, [city, token, filter, placeSession]);

  function open(kind: Stop) {
    const pickup = kind === 'pickup';
    setDraft({ kind, city: pickup ? query.from : query.to, point: pickup ? query.pickupPoint : query.dropoffPoint });
    setFilter(''); setCustom(''); setError(''); setPreview(false);
    setNearby(undefined);
    setPlaceSession(Math.random().toString(36).slice(2) + Date.now().toString(36));
    void useLocation(false);
  }

  async function selectPlace(id: string) {
    if (!token) return;
    setSelecting(true); setError('');
    try {
      const point = await api<RidePoint>('/market/places/' + encodeURIComponent(id) + '?session=' + placeSession, { token });
      setDraft((current) => current && { ...current, point: { ...point, label: filter.trim().slice(0, 100) } });
      setCustom(''); setFilter(''); setPreview(true);
      setPlaceSession(Math.random().toString(36).slice(2) + Date.now().toString(36));
    } catch { setError('Could not load this place. Try another result or use a map pin.'); }
    finally { setSelecting(false); }
  }

  function save() {
    if (!draft) return;
    const point = custom.trim() ? { label: custom.trim() } : draft.point;
    onChange(draft.kind === 'pickup' ? { ...query, from: draft.city, pickupPoint: point } :
      { ...query, to: draft.city, dropoffPoint: point });
    setDraft(undefined);
  }

  async function useLocation(prompt: boolean) {
    setLocating(true); setError('');
    try {
      const result = prompt ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
      if (!result.granted) {
        if (prompt) setError('Allow location access or choose a landmark manually.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const { latitude, longitude } = position.coords;
      const gps = { label: 'My current location', lat: latitude, lng: longitude };
      const matches = localMatches(gps);
      const city = matches[0].distance <= 20 ? matches[0].city : undefined;
      const local = matches.filter(({ distance }) => distance <= 1.5).map(({ point }) => point);
      setNearby({ gps, city, places: local, google: false });
      if (token && city) {
        const places = await api<LocatedPoint[]>('/market/places/nearby', {
          token, method: 'POST', body: { lat: latitude, lng: longitude },
        }).catch(() => []);
        if (places.length) setNearby({ gps, city, places, google: true });
      }
    } catch {
      if (prompt) setError('Location unavailable. Check GPS or choose a landmark manually.');
    } finally { setLocating(false); }
  }

  return <>
    <View style={styles.route}>
      {(['pickup', 'dropoff'] as const).map((kind) => {
        const pickup = kind === 'pickup';
        const city = pickup ? query.from : query.to;
        const point = pickup ? query.pickupPoint : query.dropoffPoint;
        const label = pickup ? 'Pickup' : 'Drop-off';
        return <Pressable key={kind} accessibilityRole="button" accessibilityLabel={'Choose ' + label.toLowerCase()}
          onPress={() => open(kind)} style={[styles.stop, !pickup && styles.divider]}>
          <View style={[styles.marker, !pickup && styles.destination]}>
            <Icon name={pickup ? 'locate-outline' : 'flag-outline'} size={19} color={pickup ? colors.blue : '#14695F'} />
          </View>
          <View style={ui.grow}>
            <Text style={styles.eyebrow}>{label}</Text>
            <Text style={styles.city} numberOfLines={1}>{point?.label ?? city}</Text>
            {point && <Copy>{city}</Copy>}
          </View>
          <Icon name="chevron-forward" color={colors.quiet} size={18} />
        </Pressable>;
      })}
    </View>
    <Modal visible={!!draft} transparent animationType="slide" onRequestClose={() => { if (!locating && !selecting) setDraft(undefined); }}>
      <View style={styles.backdrop}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetWrap}>
        {draft && <View accessibilityViewIsModal style={styles.sheet}><Card>
          <View style={ui.between}><Title small>{draft.kind === 'pickup' ? 'Choose pickup' : 'Choose drop-off'}</Title>
            <Button tone="secondary" disabled={locating || selecting} onPress={() => setDraft(undefined)}>Close</Button></View>
          <Field label="Find a city or landmark" value={filter} onChangeText={setFilter}
            placeholder="Search Kerala" autoCapitalize="none" />
          {!filter.trim() && <View style={ui.stack}>
            <Title small>Near my current location</Title>
            {nearby && <Copy>{nearby.city ? 'Near ' + nearby.city : 'Choose the correct trip city before confirming your GPS point.'}</Copy>}
            {nearby && !nearby.places.length && !locating && <Copy>No nearby landmarks found. Use your GPS point or search for a landmark.</Copy>}
            {nearby?.places.map((point) => <Button key={point.placeId ?? point.label} icon="location-outline"
              tone={draft.point?.label === point.label ? 'primary' : 'secondary'}
              onPress={() => {
                setDraft({ ...draft, city: nearby.city ?? draft.city, point });
                setCustom('');
              }}>{point.label}</Button>)}
            {nearby?.google && <Copy>Google Maps</Copy>}
            <Button tone="secondary" icon="locate-outline" busy={locating} disabled={selecting}
              onPress={() => {
                if (!nearby) { void useLocation(true); return; }
                setDraft({ ...draft, city: nearby.city ?? draft.city, point: nearby.gps });
                setCustom('');
              }}>{nearby ? 'Use my GPS point' : 'Use my current location'}</Button>
          </View>}
          {!!suggestions.length && <View style={ui.stack}><Copy>Google Maps suggestions</Copy>
            {suggestions.map((place) => <Button key={place.id} tone="secondary" disabled={selecting || locating}
              onPress={() => void selectPlace(place.id)}>{place.label}</Button>)}
          </View>}
          <View style={ui.row}>
            {cities.filter((city) => (city + ' ' + landmarks[city].map((point) => point.label).join(' ')).toLowerCase().includes(filter.trim().toLowerCase()))
              .map((city) => <Button key={city} disabled={locating} tone={city === draft.city ? 'primary' : 'secondary'}
                onPress={() => { setDraft({ kind: draft.kind, city }); setCustom(''); }}>{city}</Button>)}
          </View>
          <Title small>{'Landmarks in ' + draft.city}</Title>
          {landmarks[draft.city].map((point) => <Button key={point.label} icon="location-outline"
            tone={draft.point?.label === point.label && !custom ? 'primary' : 'secondary'} disabled={locating}
            onPress={() => { setDraft({ ...draft, point }); setCustom(''); }}>{point.label}</Button>)}
          {draft.point?.label === 'My current location' && !custom && <Notice>{'GPS point selected. Confirm that ' + draft.city + ' is the right city.'}</Notice>}
          <Field label="Other landmark (optional)" value={custom} onChangeText={setCustom}
            placeholder="e.g. Exit B, next to the bus stop" maxLength={100} editable={!locating} />
          {mapCenter?.lat !== undefined && mapCenter.lng !== undefined && (coordinate || canAdjustMapPin) && <>
            <Button tone="secondary" icon="map-outline" onPress={() => setPreview(!preview)}>
              {preview ? 'Hide map' : canAdjustMapPin ? 'Set pin on map' : 'Preview selected pin'}
            </Button>
            {preview && <>
              {canAdjustMapPin && <Copy>Tap the map to adjust your meeting point.</Copy>}
              <TripMap position={{ lat: mapCenter.lat, lng: mapCenter.lng }} title={point?.label ?? 'Trip point'}
                onPick={canAdjustMapPin && !locating && !selecting ? ({ lat, lng }) => {
                  setDraft({ ...draft, point: { label: custom.trim() || point?.label || ('Pinned location in ' + draft.city), lat, lng } });
                  setCustom('');
                } : undefined} />
            </>}
          </>}
          {!!error && <Notice error>{error}</Notice>}
          <Button disabled={locating} busy={selecting} onPress={save}>{draft.kind === 'pickup' ? 'Confirm pickup' : 'Confirm drop-off'}</Button>
        </Card></View>}
      </ScrollView></View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  route: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, borderRadius: 18, overflow: 'hidden' },
  stop: { flexDirection: 'row', minHeight: 68, alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  divider: { borderTopWidth: 1, borderColor: colors.border },
  marker: { borderRadius: 12, width: 36, height: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.pale },
  destination: { backgroundColor: '#E2F5F0' },
  eyebrow: { color: colors.muted, fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  city: { color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: 2 },
  backdrop: { flex: 1, backgroundColor: '#0F172AB0' },
  sheetWrap: { flexGrow: 1, padding: 14, justifyContent: 'flex-end' },
  sheet: { width: '100%', maxWidth: 580, alignSelf: 'center' },
});
