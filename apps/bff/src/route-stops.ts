import type { Coordinate } from './maps.ts';

export function suggestedCorridor(from: string, to: string) {
  const corridors = [
    ['Thiruvananthapuram', 'Kollam', 'Alappuzha', 'Kochi', 'Thrissur', 'Kozhikode'],
    ['Thiruvananthapuram', 'Kollam', 'Kottayam', 'Kochi', 'Thrissur', 'Palakkad'],
  ];
  const corridor = corridors.find((cities) => cities.includes(from) && cities.includes(to));
  if (!corridor) return [];
  const start = corridor.indexOf(from);
  const end = corridor.indexOf(to);
  return start < end ? corridor.slice(start + 1, end) : corridor.slice(end + 1, start).reverse();
}

export function stopsAlongRoad(encoded: string, cities: Record<string, [number, number]>, from: string, to: string) {
  let offset = 0;
  let lat = 0;
  let lng = 0;
  const points: Coordinate[] = [];
  const read = () => {
    let value = 0;
    for (let shift = 0; offset < encoded.length && shift <= 30; shift += 5) {
      const chunk = encoded.charCodeAt(offset++) - 63;
      if (chunk < 0 || chunk > 63) break;
      value |= (chunk & 31) << shift;
      if (chunk < 32) return value & 1 ? ~(value >> 1) : value >> 1;
    }
    throw new Error('Invalid route');
  };
  try {
    while (offset < encoded.length) {
      lat += read();
      lng += read();
      if (Math.abs(lat) > 9000000 || Math.abs(lng) > 18000000) return undefined;
      points.push({ lat: lat / 100000, lng: lng / 100000 });
    }
  } catch { return undefined; }
  if (points.length < 2) return undefined;

  return Object.entries(cities).flatMap(([city, [lat, lng]]) => {
    if (city === from || city === to) return [];
    let distance = Infinity;
    let order = 0;
    for (let i = 1; i < points.length; i++) {
      const start = points[i - 1];
      const end = points[i];
      const x = (end.lng - start.lng) * 109;
      const y = (end.lat - start.lat) * 111;
      const px = (lng - start.lng) * 109;
      const py = (lat - start.lat) * 111;
      const fraction = Math.max(0, Math.min(1, (px * x + py * y) / (x * x + y * y || 1)));
      const km = Math.hypot(px - fraction * x, py - fraction * y);
      if (km < distance) { distance = km; order = i - 1 + fraction; }
    }
    return distance <= 8 && order > 0 && order < points.length - 1 ? [{ city, order }] : [];
  }).sort((a, b) => a.order - b.order).map(({ city }) => city);
}
