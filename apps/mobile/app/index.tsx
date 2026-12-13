import { Shell } from '../src/navigation';
import { Home } from '../src/passenger';
import { Landing } from '../src/landing';
import { MarketHome } from '../src/market-home';
import { useIdentity } from '../src/identity';
import { Copy } from '@ridemate/ui';
import { AdminConsole } from '../src/admin';

export default function HomeRoute() {
  const { session, demo, loading } = useIdentity();
  if (!loading && !session && !demo) return <Landing />;
  if (session?.role === 'admin') return <Shell screen="admin" guest><AdminConsole /></Shell>;
  return <Shell screen="home" guest={!session && !demo}>
    {loading ? <Copy>Opening rideit…</Copy> : session ? <MarketHome /> : <Home />}
  </Shell>;
}
