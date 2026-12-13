import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { io } from 'socket.io-client';
import { api, apiBase, errorText } from './api';
import { useIdentity } from './identity';
import type { RidePoint } from './demo';

export type Quote = { distance: number; routeDistance: number; distanceSource: 'road' | 'estimate'; fuel: number; toll: number; total: number };
export type Offer = {
  id: string; owner: string; driver: string; organisation: string; plate: string; car: string;
  from: string; to: string; stops: string[]; pickup: string; stopPickup?: string; date: string; departure: string; arrival: string;
  stopPickups?: Record<string, string>;
  seats: number; luggage: string; fuel: number; toll: number; active: boolean;
  exterior: string; interior: string; portrait: string; mine: boolean; available: number; quote: Quote | null;
  rating?: number; ratingCount?: number;
};
export type RequestTrip = {
  id: string; offer: string; passenger: string; passengerName: string; pickup: string;
  from: string; to: string; seats: number; total: number; bid?: number;
  estimate?: Quote;
  status: 'pending' | 'accepted' | 'declined' | 'arrived' | 'cancelled'; ride: Offer;
  boardingCode?: string; boardingRequired?: boolean; seatsLeft: number;
  stage?: 'approaching' | 'at_pickup' | 'in_progress';
  pickupPoint?: RidePoint;
  dropoffPoint?: RidePoint;
  messages: { by: string; text: string; at: number }[];
  location?: { lat: number; lng: number; updated: number }; checkIns: string[]; rating?: number;
  passengerRating?: number; driverReviewComment?: string; passengerReviewComment?: string;
  lastSos?: number; deviation?: boolean;
};

export function useRequests() {
  const { session } = useIdentity();
  const token = session?.token;
  const [trips, setTrips] = useState<RequestTrip[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async (alive: () => boolean = () => true) => {
    if (!token) return;
    try {
      const result = await api<RequestTrip[]>('/market/requests', { token });
      if (alive()) { setTrips(result); setError(''); }
    } catch (failure) {
      if (alive()) setError(errorText(failure));
    } finally { if (alive()) setLoading(false); }
  }, [token]);

  useFocusEffect(useCallback(() => {
    if (!token) return;
    let current = true;
    const refresh = () => void load(() => current);
    refresh();
    const socket = io(apiBase, { auth: { token }, transports: ['websocket'], timeout: 3000 });
    socket.on('trip:updated', refresh);
    socket.on('connect', refresh);
    const timer = setInterval(refresh, 4000);
    return () => { current = false; clearInterval(timer); socket.disconnect(); };
  }, [load, token]));

  return { trips, error, load, loading };
}

