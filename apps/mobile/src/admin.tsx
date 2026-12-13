import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Copy, Field, Notice, Pill, Title, ui } from '@ridemate/ui';
import { api, errorText } from './api';
import { useIdentity } from './identity';
import { useGo } from './navigation';
import { MarketAdmin } from './market-trips';
import { SupportTickets } from './support';
import { PasswordSettings } from './credentials';

type Status = 'active' | 'restricted' | 'disabled';
type User = {
  id: string; name: string; email: string; phone: string; city?: string; organisation: string; status: Status;
  vehicles: { plate: string; model: string; seats: number }[];
};
type Page = { users: User[]; hasMore: boolean };

export function AdminConsole() {
  const { session, logout } = useIdentity();
  const go = useGo();
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<Page>();
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState<User>();
  const [section, setSection] = useState<'users' | 'support' | 'monitor' | 'security'>('users');
  const token = session?.token;

  useEffect(() => {
    if (section !== 'users') return;
    let alive = true;
    setResult(undefined); setLoadError('');
    const params = new URLSearchParams({ q: query, page: String(page) });
    void api<Page>('/admin/users?' + params, { token }).then((data) => {
      if (alive) setResult(data);
    }).catch((error) => { if (alive) setLoadError(errorText(error)); });
    return () => { alive = false; };
  }, [token, query, page, section]);

  return <>
    <View style={ui.between}><Title>rideit administration</Title>
      <Button tone="secondary" onPress={() => void logout().then(() => go('home'))}>Sign out</Button>
    </View>
    <View style={ui.row}>
      <Button tone={section === 'users' ? 'primary' : 'secondary'} icon="people-outline" onPress={() => setSection('users')}>Manage accounts</Button>
      <Button tone={section === 'support' ? 'primary' : 'secondary'} icon="chatbubbles-outline" onPress={() => setSection('support')}>Support tickets</Button>
      <Button tone={section === 'monitor' ? 'primary' : 'secondary'} icon="pulse-outline" onPress={() => setSection('monitor')}>Service monitoring</Button>
      <Button tone={section === 'security' ? 'primary' : 'secondary'} icon="lock-closed-outline" onPress={() => setSection('security')}>Account security</Button>
    </View>
    {section === 'security' && token ? <PasswordSettings token={token} minimum={16} /> :
      section === 'monitor' ? <MarketAdmin /> : section === 'support' && token ? <SupportTickets token={token} admin /> : selected && token ?
      <MemberEditor key={selected.id} user={selected} token={token} onClose={() => setSelected(undefined)} onSave={(user) => {
        setSelected(user);
        setResult((current) => current && { ...current, users: current.users.map((item) => item.id === user.id ? user : item) });
      }} /> : <>
      <Card>
        <Field label="Find an account" placeholder="Name, email or phone number" value={filter}
          onChangeText={setFilter} onSubmitEditing={() => { setPage(0); setQuery(filter.trim()); }} maxLength={100} />
        <Button icon="search-outline" onPress={() => { setPage(0); setQuery(filter.trim()); }}>Search accounts</Button>
      </Card>
      {loadError ? <Notice error>{loadError}</Notice> : !result ? <Copy>Loading accounts…</Copy> :
        !result.users.length ? <Copy>No matching accounts.</Copy> : result.users.map((user) => <Card key={user.id}>
          <View style={ui.between}><Title small>{user.name}</Title><Pill>{user.status}</Pill></View>
          <Copy>{user.email + (user.city ? ' · ' + user.city : '') + ' · ' + user.vehicles.length + ' vehicles'}</Copy>
          <Button tone="secondary" onPress={() => setSelected(user)}>Manage account</Button>
        </Card>)}
      {(page > 0 || result?.hasMore) && <View style={ui.between}>
        <Button tone="secondary" disabled={page === 0} onPress={() => setPage(page - 1)}>Previous page</Button>
        <Copy>{'Page ' + (page + 1)}</Copy>
        <Button tone="secondary" disabled={!result?.hasMore} onPress={() => setPage(page + 1)}>Next page</Button>
      </View>}
    </>}
  </>;
}

function MemberEditor({ user, token, onClose, onSave }: {
  user: User; token: string; onClose: () => void; onSave: (user: User) => void;
}) {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city ?? '');
  const [organisation, setOrganisation] = useState(user.organisation);
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState(user.status);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);

  async function update(action: 'profile' | 'status' | 'password') {
    setMessage(undefined); setBusy(true);
    const body = action === 'profile' ? { action, name, city, organisation } :
      action === 'status' ? { action, status } : { action, password };
    try {
      const result = await api<User>('/admin/users/' + encodeURIComponent(user.id), { token, method: 'PATCH', body });
      setPassword(''); onSave(result); setMessage({ text: action === 'password' ? 'Password reset. Previous sessions were signed out.' : 'Account updated.' });
    } catch (failure) { setMessage({ text: errorText(failure), error: true }); }
    finally { setBusy(false); }
  }

  return <>
    <View style={ui.between}><Title small>{user.name}</Title><Button tone="secondary" disabled={busy} onPress={onClose}>Back to accounts</Button></View>
    {message && <Notice error={message.error}>{message.text}</Notice>}
    <Card>
      <Title small>Profile and vehicles</Title>
      <Copy>{user.email + ' · ' + user.phone}</Copy>
      <Field label="Full name" value={name} onChangeText={setName} maxLength={80} />
      <Field label="City" value={city} onChangeText={setCity} maxLength={70} />
      <Field label="Organisation" value={organisation} onChangeText={setOrganisation} maxLength={100} />
      {user.vehicles.map((vehicle) => <Copy key={vehicle.plate}>{vehicle.model + ' · ' + vehicle.plate + ' · ' + vehicle.seats + ' passenger seats'}</Copy>)}
      <Button busy={busy} onPress={() => void update('profile')}>Save profile changes</Button>
    </Card>
    <Card>
      <Title small>Account access</Title>
      <Copy>Restricted accounts can finish existing trips. Disabled accounts lose sign-in access and their current sessions.</Copy>
      <View style={ui.row}>{(['active', 'restricted', 'disabled'] as const).map((item) =>
        <Button key={item} tone={status === item ? 'primary' : 'secondary'} disabled={busy} onPress={() => setStatus(item)}>{item}</Button>)}</View>
      <Button busy={busy} disabled={status === user.status} onPress={() => void update('status')}>Apply access change</Button>
    </Card>
    <Card>
      <Title small>Reset password</Title>
      <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" maxLength={128} />
      <Button busy={busy} disabled={password.length < 12} tone="danger" onPress={() => void update('password')}>Reset password and sign out user</Button>
    </Card>
  </>;
}
