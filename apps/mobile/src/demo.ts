import type { Ride } from '@ridemate/ride-search';

export const cities = ['Kochi', 'Thrissur', 'Palakkad', 'Kozhikode', 'Kottayam', 'Alappuzha', 'Kollam', 'Thiruvananthapuram'] as const;
export type City = typeof cities[number];

export function demoDate(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
}

export function dateLabel(date: string) {
  return new Date(date + 'T12:00:00').toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short',
  });
}

const rows = [
  ['Kochi', 'Kozhikode', 'Arjun Menon', 'Maruti Suzuki Brezza', '07:30', '11:45', 'Edappally Metro', 3, 430, 'Thrissur'],
  ['Kochi', 'Kozhikode', 'Neha Nair', 'Hyundai i20', '09:00', '13:20', 'Vyttila Hub', 2, 410, 'Thrissur'],
  ['Kochi', 'Kozhikode', 'Fahad Rahman', 'Toyota Innova Crysta', '15:15', '19:40', 'Aluva Metro', 4, 480, 'Thrissur'],
  ['Kochi', 'Thrissur', 'Devika Pillai', 'Tata Nexon', '08:00', '09:50', 'Kalamassery Metro', 2, 220, ''],
  ['Kochi', 'Alappuzha', 'Nikhil George', 'Honda Amaze', '08:45', '10:30', 'Vyttila Hub', 3, 190, ''],
  ['Kochi', 'Kottayam', 'Maria Joseph', 'Honda City', '11:00', '13:10', 'Kadavanthra Metro', 2, 240, ''],
  ['Kottayam', 'Kollam', 'Anoop Thomas', 'Hyundai Venue', '07:15', '10:15', 'Nagampadam Bus Stand', 3, 330, ''],
  ['Alappuzha', 'Thiruvananthapuram', 'Meera Kumar', 'Maruti Suzuki Baleno', '10:00', '14:00', 'Alappuzha Boat Jetty', 2, 380, 'Kollam'],
  ['Kollam', 'Thiruvananthapuram', 'Athul Raj', 'Tata Punch', '06:30', '08:35', 'Kollam Junction', 2, 215, ''],
  ['Thrissur', 'Kozhikode', 'Lakshmi Das', 'Kia Sonet', '10:45', '13:45', 'Sakthan Bus Stand', 3, 335, ''],
  ['Kozhikode', 'Kochi', 'Riyas Ali', 'Mahindra XUV 3XO', '12:30', '17:00', 'Kozhikode Railway Station', 3, 440, 'Thrissur'],
  ['Thiruvananthapuram', 'Kochi', 'Anjali Suresh', 'Hyundai Creta', '08:30', '14:00', 'Kazhakkoottam Junction', 3, 560, 'Kollam|Alappuzha'],
  ['Alappuzha', 'Kottayam', 'Asha Mathew', 'Renault Triber', '16:30', '18:00', 'Alappuzha Railway Station', 4, 180, ''],
  ['Thrissur', 'Kochi', 'Vishnu Prasad', 'Maruti Suzuki Dzire', '17:00', '19:00', 'Poonkunnam Junction', 3, 205, ''],
  ['Kochi', 'Thiruvananthapuram', 'Sneha Babu', 'Toyota Glanza', '13:30', '19:30', 'Vyttila Hub', 2, 530, 'Alappuzha|Kollam'],
] as const;

export function seedRides(): Ride[] {
  return rows.map(([from, to, driver, car, departure, arrival, pickup, seats, fare, stops], index) => ({
    id: 'ride-' + (index + 1), from, to, driver, car, departure, arrival, pickup, seats, fare,
    stops: stops ? stops.split('|') : [], date: demoDate(index < 12 ? 0 : 1),
    rating: 4.6 + (index % 5) / 10, luggage: car.includes('Innova') ? '2 bags per rider' : '1 bag per rider',
    verified: true,
  }));
}

export function assistantReply(question: string) {
  if (/luggage|bag/i.test(question)) return 'Most demo rides allow one bag per rider. Check the luggage allowance on each ride card before booking.';
  if (/sos|safety|track/i.test(question)) return 'Open Live Tracker from a booking to try trip progress and the simulated SOS. Confirm the pickup point with your driver before leaving.';
  if (/fare|cost|cheap|price/i.test(question)) return 'The amount on each ride card is the contribution per seat. Multiply it by your seat count to see your total before confirming.';
  const mentioned = cities.filter((city) => question.toLowerCase().includes(city.toLowerCase()));
  if (mentioned.length) return 'Try searching from Home for ' + mentioned.join(' and ') + '. You can also match a ride at an intermediate city such as Thrissur or Kollam.';
  return 'I can help with Kerala routes, fares, luggage, and trip safety. Try “How much will two seats cost?” or “Can I board in Thrissur?”';
}

export type RidePoint = { label: string; lat?: number; lng?: number; placeId?: string };
export type Search = { from: City; to: City; date: string; count: number; pickupPoint?: RidePoint; dropoffPoint?: RidePoint };
export type Booking = { id: string; ride: Ride; from: string; to: string; seats: number; total: number; arrived: boolean };
export type Activity = { label: string; time: number };

