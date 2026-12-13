/// <reference types="google.maps" />

import { importLibrary, setOptions } from '@googlemaps/js-api-loader';
import { Asset } from 'expo-asset';
import { useEffect, useRef, useState } from 'react';

type Position = { lat: number; lng: number };
type Stop = Position & { title: string };
const googleKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY;
const mapId = process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_MAP_ID || 'DEMO_MAP_ID';
let configured = false;

function OpenStreetMap({ position }: { position: Position }) {
  const lat = Number(position.lat.toFixed(5));
  const lng = Number(position.lng.toFixed(5));
  const delta = 0.008;
  const bounds = [lng - delta, lat - delta, lng + delta, lat + delta]
    .map((value) => value.toFixed(5)).join(',');
  const params = new URLSearchParams({ bbox: bounds, layer: 'mapnik', marker: lat + ',' + lng });
  return <iframe
    title="Live trip position on OpenStreetMap"
    src={'https://www.openstreetmap.org/export/embed.html?' + params.toString()}
    style={{ width: '100%', height: 290, border: 0, borderRadius: 14 }}
    referrerPolicy="strict-origin"
  />;
}

type MapOptions = { position: Position; stop?: Stop; title?: string; route?: Position[];
  onPick?: (point: Position) => void; showVehicle?: boolean };

function vehicleMarker() {
  const marker = document.createElement('div');
  marker.className = 'rideit-vehicle-marker';
  marker.setAttribute('aria-hidden', 'true');
  const art = Asset.fromModule(require('../assets/carpool-card-art.png'));
  Object.assign(marker.style, {
    width: '38px', height: '38px', borderRadius: '50%', border: '2px solid #204AD4',
    backgroundColor: '#FFFFFF', backgroundImage: 'url("' + art.uri + '")', backgroundSize: '300% 100%',
    backgroundPosition: 'left center', backgroundRepeat: 'no-repeat', boxShadow: '0 2px 6px #13192240',
  });
  return marker;
}

function GoogleTripMap({ position, apiKey, stop, title, route, onPick, showVehicle }: MapOptions & { apiKey: string }) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef<{
    map: google.maps.Map; marker: google.maps.marker.AdvancedMarkerElement; stopMarker: google.maps.marker.AdvancedMarkerElement;
    line: google.maps.Polyline; click: google.maps.MapsEventListener;
  } | null>(null);
  const latest = useRef(position);
  const displayed = useRef(position);
  const latestStop = useRef(stop);
  const pick = useRef(onPick);
  pick.current = onPick;
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  const { lat, lng } = position;
  useEffect(() => {
    const next = { lat, lng };
    latest.current = next;
    const current = live.current;
    if (!current) { displayed.current = next; return; }
    if (!current.line.getPath().getLength()) current.map.panTo(next);
    const from = displayed.current;
    if (!showVehicle || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      current.marker.position = next;
      displayed.current = next;
      return;
    }
    if (from.lat === lat && from.lng === lng) return;
    let frame = 0;
    const start = performance.now();
    const move = (now: number) => {
      const fraction = Math.min(1, (now - start) / 500);
      displayed.current = { lat: from.lat + (lat - from.lat) * fraction, lng: from.lng + (lng - from.lng) * fraction };
      current.marker.position = displayed.current;
      if (fraction < 1) frame = requestAnimationFrame(move);
    };
    frame = requestAnimationFrame(move);
    return () => cancelAnimationFrame(frame);
  }, [lat, lng, showVehicle]);

  useEffect(() => {
    latestStop.current = stop;
    if (live.current) {
      live.current.stopMarker.position = stop ?? null;
      live.current.stopMarker.title = stop?.title ?? '';
    }
  }, [stop]);

  useEffect(() => {
    if (!ready || !live.current) return;
    live.current.line.setPath(route ?? []);
    if (route?.length) {
      const bounds = new google.maps.LatLngBounds();
      route.forEach((point) => bounds.extend(point));
      live.current.map.fitBounds(bounds, 36);
    }
  }, [ready, route]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let active = true;

    async function openMap(container: HTMLDivElement) {
      try {
        if (!configured) {
          setOptions({ key: apiKey, v: 'weekly' });
          configured = true;
        }
        const [{ Map, Polyline }, { AdvancedMarkerElement }] = await Promise.all([
          importLibrary('maps'),
          importLibrary('marker'),
        ]);
        if (!active) return;
        const map = new Map(container, { center: latest.current, zoom: 15, mapId });
        const marker = new AdvancedMarkerElement({ map, position: latest.current, title, zIndex: showVehicle ? 10 : undefined,
          anchorTop: showVehicle ? '-50%' : undefined });
        if (showVehicle) marker.append(vehicleMarker());
        const stopMarker = new AdvancedMarkerElement({ map, position: latestStop.current, title: latestStop.current?.title });
        const line = new Polyline({ map, strokeColor: '#204AD4', strokeOpacity: 0.9, strokeWeight: 5 });
        const click = map.addListener('click', (event: google.maps.MapMouseEvent) => {
          if (event.latLng) pick.current?.(event.latLng.toJSON());
        });
        live.current = { map, marker, stopMarker, line, click };
        setReady(true);
      } catch {
        if (active) setFailed(true);
      }
    }

    void openMap(element);
    return () => {
      active = false;
      if (live.current) {
        live.current.marker.map = null;
        live.current.stopMarker.map = null;
        live.current.line.setMap(null);
        live.current.click.remove();
        live.current = null;
      }
      element.replaceChildren();
    };
  }, [apiKey, title, showVehicle]);

  if (failed) return <OpenStreetMap position={position} />;
  return <div ref={host} aria-label="Live trip position on Google Maps" aria-busy={!ready}
    style={{ width: '100%', height: 290, borderRadius: 14, overflow: 'hidden', backgroundColor: '#EAF0FF' }} />;
}

export const usesGoogleMap = Boolean(googleKey);
export const canAdjustMapPin = usesGoogleMap;
export function TripMap({ title = "Driver's latest position", ...options }: MapOptions) {
  return googleKey ? <GoogleTripMap {...options} title={title} apiKey={googleKey} /> :
    <OpenStreetMap position={options.position} />;
}
