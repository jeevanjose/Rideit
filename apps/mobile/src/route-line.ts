export type MapPoint = { lat: number; lng: number };

export function decodeRoute(line: string): MapPoint[] {
  let offset = 0;
  let lat = 0;
  let lng = 0;
  const points: MapPoint[] = [];
  function read() {
    let value = 0;
    for (let shift = 0; shift <= 30 && offset < line.length; shift += 5) {
      const chunk = line.charCodeAt(offset++) - 63;
      if (chunk < 0 || chunk > 63) break;
      value |= (chunk & 31) << shift;
      if (chunk < 32) return value & 1 ? ~(value >> 1) : value >> 1;
    }
    throw new Error('Invalid route line.');
  }
  try {
    while (offset < line.length) {
      lat += read();
      lng += read();
      if (Math.abs(lat) > 9000000 || Math.abs(lng) > 18000000) return [];
      points.push({ lat: lat / 100000, lng: lng / 100000 });
    }
    return points;
  } catch { return []; }
}
