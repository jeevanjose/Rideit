import { useLocalSearchParams } from 'expo-router';
import { Button, Empty } from '@ridemate/ui';
import { Auth, Profile, Welcome } from '../src/account';
import { Assistant } from '../src/assistant';
import { AdminConsole } from '../src/admin';
import { SupportTickets } from '../src/support';
import { Admin, Driver, Publish, Tracking, Wallet } from '../src/driver';
import { Shell, useGo } from '../src/navigation';
import { Results, RideDetails, Trips } from '../src/passenger';
import { Credentials, SavedProfile } from '../src/credentials';
import { useIdentity } from '../src/identity';
import { MarketDriver, MarketResults } from '../src/market-home';
import { MarketAdmin, MarketTrips, MarketWallet } from '../src/market-trips';

export default function ScreenRoute() {
  const { screen, id } = useLocalSearchParams<{ screen: string; id?: string }>();
  const go = useGo();
  const { session, demo, loading } = useIdentity();
  if (session?.role === 'admin') return <Shell screen="admin" guest><AdminConsole /></Shell>;
  if (screen === 'admin-login' || (screen === 'admin' && !session && !demo)) return <Shell screen={screen} guest>
    {loading ? <Empty title="Opening rideit" text="Checking your session." /> :
      session ? <Empty title="Administrator access required" text="Sign out of your member account before signing in as an administrator." /> :
        <Credentials admin />}
  </Shell>;
  if (!session && (!demo || screen === 'login' || screen === 'register' || screen === 'recover')) return <Shell screen={screen} guest>
    {loading ? <Empty title="Opening rideit" text="Checking your session." /> :
      <Credentials key={screen} initial={screen === 'register' ? 'register' : screen === 'recover' ? 'recover' : 'login'} />}
  </Shell>;

  if (session) {
    const pages = {
      rides: <MarketResults />, driver: <MarketDriver key="driver" />, publish: <MarketDriver key="publish" publishing />,
      trips: <MarketTrips id={id} />, tracker: <MarketTrips id={id} />, wallet: <MarketWallet />,
      assistant: <Assistant />, profile: <SavedProfile />, activity: <MarketAdmin />,
      support: <SupportTickets token={session.token} />,
      admin: <Empty title="Administrator access required" text="Sign in with the rideit administrator account." />,
    };
    return <Shell screen={screen}>{Object.hasOwn(pages, screen) ? pages[screen as keyof typeof pages] : <>
      <Empty title="Page unavailable" text="Open Explore to find live rides." />
      <Button onPress={() => go('home')}>Back to Explore</Button>
    </>}</Shell>;
  }
  const screens = {
    welcome: <Welcome />,
    login: <Auth key="login" register={false} />,
    register: <Auth key="register" register />,
    rides: <Results />,
    ride: <RideDetails key={'ride-' + id} id={id} selecting={false} />,
    booking: <RideDetails key={'booking-' + id} id={id} selecting />,
    confirmation: <Trips id={id} confirmation />,
    driver: <Driver />,
    publish: <Publish />,
    tracker: <Tracking id={id} />,
    wallet: <Wallet />,
    trips: <Trips />,
    assistant: <Assistant />,
    profile: <Profile />,
    admin: <Admin />,
  };
  const page = Object.hasOwn(screens, screen) ? screens[screen as keyof typeof screens] : undefined;
  return <Shell screen={screen}>{page ?? <>
    <Empty title="Page unavailable" text="Return to Explore to continue using rideit." />
    <Button onPress={() => go('home')}>Back to Explore</Button>
  </>}</Shell>;
}

