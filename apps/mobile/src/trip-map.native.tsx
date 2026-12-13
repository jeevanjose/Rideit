import { useEffect, useRef, useState } from 'react';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { Image, Platform, StyleSheet, View } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { colors } from '@ridemate/ui';

type Position = { lat: number; lng: number };
const useGoogleProvider = Platform.OS === 'android' ||
  (Constants.executionEnvironment !== ExecutionEnvironment.StoreClient && Constants.expoConfig?.extra?.googleMapsOnIos === true);

export const canAdjustMapPin = true;
export const usesGoogleMap = useGoogleProvider;
export function TripMap({ position, stop, route, onPick, title = "Driver's latest position", showVehicle = false }: {
  position: Position; stop?: Position & { title: string }; title?: string; route?: Position[];
  onPick?: (point: Position) => void; showVehicle?: boolean;
}) {
  const view = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const [vehicleLoaded, setVehicleLoaded] = useState(false);
  const { lat, lng } = position;
  const coordinate = { latitude: lat, longitude: lng };

  useEffect(() => {
    if (ready && (!useGoogleProvider || !route?.length)) view.current?.animateCamera({ center: { latitude: lat, longitude: lng } }, { duration: 350 });
  }, [lat, lng, ready, route]);

  useEffect(() => {
    if (ready && useGoogleProvider && route?.length) {
      view.current?.fitToCoordinates(route.map(({ lat, lng }) => ({ latitude: lat, longitude: lng })),
        { edgePadding: { top: 36, right: 36, bottom: 36, left: 36 } });
    }
  }, [ready, route]);

  return <MapView ref={view} style={styles.map} accessibilityLabel="Live trip position"
    provider={useGoogleProvider ? PROVIDER_GOOGLE : undefined}
    onPress={onPick ? (event) => onPick({ lat: event.nativeEvent.coordinate.latitude, lng: event.nativeEvent.coordinate.longitude }) : undefined}
    onMapReady={() => setReady(true)}
    initialRegion={{ ...coordinate, latitudeDelta: 0.016, longitudeDelta: 0.016 }}>
    <Marker coordinate={coordinate} title={title} pinColor={colors.blue}
      anchor={showVehicle ? { x: 0.5, y: 0.5 } : undefined}
      centerOffset={showVehicle ? { x: 0, y: 0 } : undefined}
      zIndex={showVehicle ? 10 : undefined} tracksViewChanges={showVehicle && !vehicleLoaded}>
      {showVehicle && <View style={styles.vehicle} collapsable={false}>
        <Image source={require('../assets/carpool-card-art.png')} accessible={false}
          resizeMode="stretch" onLoadEnd={() => setVehicleLoaded(true)} style={styles.artStrip} />
      </View>}
    </Marker>
    {stop && <Marker coordinate={{ latitude: stop.lat, longitude: stop.lng }} title={stop.title} pinColor="#3154A2" />}
    {useGoogleProvider && !!route?.length && <Polyline
      coordinates={route.map(({ lat, lng }) => ({ latitude: lat, longitude: lng }))} strokeColor="#204AD4" strokeWidth={5} />}
  </MapView>;
}

const styles = StyleSheet.create({
  map: { width: '100%', height: 290, borderRadius: 14, backgroundColor: colors.pale },
  vehicle: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: colors.accent,
    backgroundColor: colors.white, overflow: 'hidden' },
  artStrip: { width: 102, height: 34, position: 'absolute', top: 0, left: 0 },
});
