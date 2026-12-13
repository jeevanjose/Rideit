export function rideTimeParts(time: string) {
  const [hour, minute] = time.split(':');
  const hours = Number(hour);
  return { hour: String(hours % 12 || 12), minute, period: (hours < 12 ? 'AM' : 'PM') as 'AM' | 'PM' };
}

export function toRideTime(hour: string, minute: string, period: 'AM' | 'PM') {
  return String(Number(hour) % 12 + (period === 'PM' ? 12 : 0)).padStart(2, '0') + ':' + minute;
}

export function formatRideTime(time: string) {
  const { hour, minute, period } = rideTimeParts(time);
  return hour + ':' + minute + ' ' + period;
}
