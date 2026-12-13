import { InputError } from './accounts.ts';

export type Coordinate = { lat: number; lng: number };
type GoogleLocation = { latitude: number; longitude: number };
const key = process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim();

export const googleMapsEnabled = Boolean(key);

async function requestGoogle<T>(url: string, mask: string, body?: unknown): Promise<T> {
  try {
    const result = await fetch(url, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'X-Goog-Api-Key': key ?? '', 'X-Goog-FieldMask': mask, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(6500),
    });
    if (!result.ok) throw new Error('Google Maps request failed');
    return await result.json() as T;
  } catch { throw new InputError('Google Maps is unavailable. You can still choose a landmark or open directions.', 502); }
}

export async function suggestPlaces(input: string, sessionToken: string) {
  if (!key) return [];
  const result = await requestGoogle<{ suggestions?: { placePrediction?: { placeId: string; text: { text: string } } }[] }>(
    'https://places.googleapis.com/v1/places:autocomplete', 'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text',
    { input, sessionToken, includedRegionCodes: ['IN'] },
  );
  return (result.suggestions ?? []).flatMap(({ placePrediction }) => placePrediction ?
    [{ id: placePrediction.placeId, label: placePrediction.text.text }] : []);
}

export async function placePoint(id: string, sessionToken: string) {
  if (!key) throw new InputError('Google Places is not configured.', 503);
  const params = new URLSearchParams({ sessionToken });
  const result = await requestGoogle<{ formattedAddress?: string; location?: GoogleLocation }>(
    'https://places.googleapis.com/v1/places/' + encodeURIComponent(id) + '?' + params,
    'formattedAddress,location',
  );
  if (!result.location || !result.formattedAddress) throw new InputError('This place has no usable address or location.');
  return { label: result.formattedAddress.slice(0, 100), placeId: id, lat: result.location.latitude, lng: result.location.longitude };
}

export async function nearbyPlaces({ lat, lng }: Coordinate) {
  if (!key) return [];
  const result = await requestGoogle<{ places?: {
    id: string; displayName?: { text: string }; location?: GoogleLocation;
  }[] }>('https://places.googleapis.com/v1/places:searchNearby',
    'places.id,places.displayName,places.location', {
      includedTypes: ['shopping_mall', 'bus_station', 'train_station', 'subway_station', 'transit_station'],
      rankPreference: 'DISTANCE', maxResultCount: 6,
      locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: 1500 } },
    });
  return (result.places ?? []).flatMap(({ id, displayName, location }) => displayName?.text && location ?
    [{ label: displayName.text.slice(0, 100), placeId: id, lat: location.latitude, lng: location.longitude }] : []);
}

const waypoint = (point: Coordinate) => ({ location: { latLng: { latitude: point.lat, longitude: point.lng } } });

export async function roadRoute(origin: Coordinate, destination: Coordinate | string | { placeId: string }) {
  if (!key) return null;
  const result = await requestGoogle<{ routes?: { distanceMeters: number; duration: string; polyline?: { encodedPolyline: string } }[] }>(
    'https://routes.googleapis.com/directions/v2:computeRoutes', 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
    { origin: waypoint(origin), destination: typeof destination === 'string' ? { address: destination } :
        'placeId' in destination ? destination : waypoint(destination),
      travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE' },
  );
  const route = result.routes?.[0];
  if (!route) return null;
  const seconds = Number(route.duration.replace(/s$/, ''));
  return Number.isFinite(seconds) && Number.isFinite(route.distanceMeters) ?
    { seconds, meters: route.distanceMeters, polyline: route.polyline?.encodedPolyline ?? '' } : null;
}

export async function roadLegDistances(points: Coordinate[]) {
  if (!key) return undefined;
  const result = await requestGoogle<{ routes?: { legs?: { distanceMeters?: number }[] }[] }>(
    'https://routes.googleapis.com/directions/v2:computeRoutes', 'routes.legs.distanceMeters',
    { origin: waypoint(points[0]), destination: waypoint(points[points.length - 1]),
      intermediates: points.slice(1, -1).map(waypoint), travelMode: 'DRIVE' },
  );
  const legs = result.routes?.[0]?.legs?.map((leg) => leg.distanceMeters);
  if (legs?.length === points.length - 1 &&
      legs.every((meters): meters is number => typeof meters === 'number' && Number.isFinite(meters) && meters > 0)) return legs;
}
