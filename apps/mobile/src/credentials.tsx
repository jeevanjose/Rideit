import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, colors, Copy, Field, Notice, Pill, Title, ui } from '@ridemate/ui';
import { api, errorText } from './api';
import { Counter } from './forms';
import { useIdentity } from './identity';
import type { Profile, Vehicle } from './identity';
import { Brand, useGo } from './navigation';
import { PhotoField, ProfileHeader } from './profile-photos';

const blank: Profile = { name: '', email: '', phone: '', address: '', organisation: '', referral: '', referralCode: '', vehicles: [] };
const newVehicle = { id: '', plate: '', model: '', seats: 4 };

function ProfileFields({ form, onChange, register }: { form: Profile; onChange: (profile: Profile) => void; register?: boolean }) {
  const [vehicle, setVehicle] = useState<Vehicle>();
  const [index, setIndex] = useState(-1);
  const [error, setError] = useState('');
  const set = (key: keyof Profile, value: string) => onChange({ ...form, [key]: value });

  function edit(item: Vehicle, position: number) {
    setIndex(position); setVehicle(item); setError('');
  }

  function saveVehicle() {
    if (!vehicle) return;
    const plate = vehicle.plate.toUpperCase().replace(/[\s-]/g, '');
    if (!/^[A-Z0-9]{6,12}$/.test(plate) || !vehicle.model.trim() ||
        form.vehicles.some((other, position) => position !== index && other.plate === plate)) {
      setError('Enter a unique registration number and car model.'); return;
    }
    const saved = { ...vehicle, plate, model: vehicle.model.trim() };
    onChange({ ...form, vehicles: index < 0 ? [...form.vehicles, saved] :
      form.vehicles.map((item, position) => position === index ? saved : item) });
    setVehicle(undefined);
  }

  return <>
    <PhotoField label="Profile photo" value={form.photo} avatar onChange={(value) => set('photo', value)} />
    <Field label="Full name" value={form.name} onChangeText={(value) => set('name', value)} maxLength={80} />
    <Field label="Email address" value={form.email} onChangeText={(value) => set('email', value)} autoCapitalize="none" keyboardType="email-address" />
    <Field label="Phone number" value={form.phone} onChangeText={(value) => set('phone', value)} keyboardType="phone-pad" />
    <Field label="Address" value={form.address} onChangeText={(value) => set('address', value)} multiline maxLength={240} />
    <Field label="City shown on your driver profile (optional)" placeholder="e.g. Kochi" value={form.city ?? ''} onChangeText={(value) => set('city', value)} maxLength={70} />
    <Field label="Working organisation" value={form.organisation} onChangeText={(value) => set('organisation', value)} maxLength={100} />
    {register && <Field label="Referral coupon (optional)" value={form.referral} onChangeText={(value) => set('referral', value)} autoCapitalize="characters" />}
    {!!form.referralCode && <Notice>{'Your referral code is ' + form.referralCode}</Notice>}
    <Title small>My vehicles</Title>
    <Copy>Add a vehicle if you sometimes offer rides.</Copy>
    {form.vehicles.map((item, position) => <View style={ui.between} key={item.id || item.plate}>
      <Copy>{item.model + ' · ' + item.plate + ' · ' + item.seats + ' passenger seats'}</Copy>
      <View style={ui.row}>
        <Button tone="secondary" label={'Edit ' + item.plate} onPress={() => edit(item, position)}>Edit</Button>
        <Button tone="secondary" label={'Remove ' + item.plate}
          onPress={() => onChange({ ...form, vehicles: form.vehicles.filter((_, row) => row !== position) })}>Remove</Button>
      </View>
    </View>)}
    <Button tone="secondary" icon="car-outline" disabled={form.vehicles.length >= 8} onPress={() => edit(newVehicle, -1)}>Add vehicle</Button>
    <Modal visible={!!vehicle} transparent animationType="fade" onRequestClose={() => setVehicle(undefined)}>
      <View style={styles.backdrop}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalScroll}>
        {vehicle && <View accessibilityViewIsModal style={styles.modal}><Card>
          <Title small>{index < 0 ? 'Add a vehicle' : 'Edit vehicle'}</Title>
          <Field label="Vehicle number" value={vehicle.plate} placeholder="KL07AB1234" autoCapitalize="characters"
            onChangeText={(plate) => setVehicle({ ...vehicle, plate })} maxLength={16} />
          <Field label="Car model" value={vehicle.model} placeholder="Maruti Suzuki Brezza"
            onChangeText={(model) => setVehicle({ ...vehicle, model })} maxLength={70} />
          <Counter label="Total seats excluding the driver" value={vehicle.seats} max={8} onChange={(seats) => setVehicle({ ...vehicle, seats })} />
          <PhotoField label="Vehicle cover photo" value={vehicle.coverPhoto} original={vehicle.coverOriginal} cover
            onChange={(coverPhoto, coverOriginal) => setVehicle((current) => current && { ...current, coverPhoto, coverOriginal })} />
          <Copy>Add up to three vehicle photos in addition to the cover.</Copy>
          {[0, 1, 2].map((index) => <PhotoField key={index} label={'Vehicle photo ' + (index + 1)}
            value={(vehicle.photos ?? [vehicle.interiorPhoto])[index]}
            onChange={(photo) => setVehicle((current) => current && { ...current,
              photos: [0, 1, 2].map((slot) => slot === index ? photo : (current.photos ?? [current.interiorPhoto])[slot] ?? ''),
            })} />)}
          {!!error && <Notice error>{error}</Notice>}
          <Button onPress={saveVehicle}>Save vehicle</Button>
          <Button tone="secondary" onPress={() => setVehicle(undefined)}>Cancel</Button>
        </Card></View>}
      </ScrollView></View>
    </Modal>
  </>;
}

export function Credentials({ initial = 'login', admin = false }: { initial?: 'login' | 'register' | 'recover'; admin?: boolean }) {
  const go = useGo();
  const { authenticate, completeRegistration, setDemo } = useIdentity();
  const [mode, setMode] = useState(initial);
  const [profile, setProfile] = useState(blank);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true); setError('');
    try {
      if (mode === 'recover') {
        const result = await api<{ recovery: string }>('/account/recover', { method: 'POST', body: { recovery: code, password } });
        setRecovery(result.recovery);
      } else {
        const result = await authenticate(admin ? 'admin-login' : mode, mode === 'register' ? { ...profile, password } : { identifier, password });
        if (result) setRecovery(result);
        else go(admin ? 'admin' : 'home');
      }
      setPassword('');
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  function switchMode(next: typeof mode) { setMode(next); setPassword(''); setError(''); }

  return <View style={styles.account}>
    <View style={ui.between}><Brand />
      <Button tone="secondary" icon="arrow-back-outline" onPress={() => go('home')}>Back to rideit</Button>
    </View>
    {recovery ? <Card>
      <Title small>Save your recovery code</Title>
      <Copy>Copy this code and store it somewhere safe. You can use it once to reset your password.</Copy>
      <Text selectable style={styles.code}>{recovery}</Text>
      <Button onPress={() => void completeRegistration().then(() => { setRecovery(''); switchMode('login'); go('home'); })}>{mode === 'recover' ? 'Back to sign in' : 'Continue to Explore'}</Button>
    </Card> : <Card>
      <Title>{admin ? 'Administrator sign-in' : mode === 'register' ? 'Create an account' : mode === 'recover' ? 'Reset password' : 'Sign in to rideit'}</Title>
      <Copy>{admin ? 'Sign in to manage accounts and respond to support tickets.' :
        mode === 'recover' ? 'Use the recovery code you saved when creating your account.' : 'Share the ride. Split the cost. Travel smarter.'}</Copy>
      {mode === 'register' && <ProfileFields form={profile} onChange={setProfile} register />}
      {mode === 'login' && <Field label={admin ? 'Administrator email' : 'Email or phone number'}
        autoCapitalize="none" value={identifier} onChangeText={setIdentifier} />}
      {mode === 'recover' && <Field label="Recovery code" autoCapitalize="none" value={code} onChangeText={setCode} />}
      <Field label={mode === 'recover' ? 'New password' : 'Password'} value={password} onChangeText={setPassword}
        secureTextEntry autoCapitalize="none" maxLength={128} />
      {!!error && <Notice error>{error}</Notice>}
      <Button busy={busy} onPress={() => void submit()}>{mode === 'register' ? 'Save profile and create account' : mode === 'recover' ? 'Reset password' : 'Sign in'}</Button>
      {!admin && (mode === 'login' ? <View style={ui.row}>
        <Button tone="secondary" onPress={() => switchMode('register')}>Create account</Button>
        <Button tone="secondary" onPress={() => switchMode('recover')}>Forgot password?</Button>
        <Button tone="secondary" onPress={() => go('admin-login')}>Administrator sign-in</Button>
      </View> : <Button tone="secondary" onPress={() => switchMode('login')}>Back to sign in</Button>)}
      {!admin && mode === 'login' && <Button tone="secondary" icon="compass-outline"
        onPress={() => { setDemo(true); go('home'); }}>Explore sample rides</Button>}
    </Card>}
  </View>;
}

export function SavedProfile() {
  const { session, changeProfile, logout } = useIdentity();
  const go = useGo();
  const [form, setForm] = useState(session?.profile ?? blank);
  const [status, setStatus] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true); setStatus('');
    try { setForm(await changeProfile(form)); setError(false); setStatus('Profile saved.'); }
    catch (failure) { setError(true); setStatus(errorText(failure)); }
    finally { setBusy(false); }
  }

  const cover = form.vehicles.find((vehicle) => vehicle.coverPhoto);
  return <><Title>Your profile</Title>
    <ProfileHeader name={form.name || 'Your profile'} city={form.city} photo={form.photo}
      coverPhoto={cover?.coverPhoto} coverOriginal={cover?.coverOriginal} />
    <Card>
      <Title small>Account details</Title>
      {!!session?.publicId && <Pill>{'Rideit ID · ' + session.publicId}</Pill>}
      <Copy>{session?.createdAt ? 'Joined ' + new Date(session.createdAt).toLocaleDateString('en-IN', {
        dateStyle: 'long', timeZone: 'Asia/Kolkata',
      }) : 'Account creation date unavailable'}</Copy>
    </Card>
    <Card>
    <ProfileFields form={form} onChange={setForm} />
    {!!status && <Notice error={error}>{status}</Notice>}
    <Button busy={busy} onPress={() => void save()}>Save profile</Button>
    </Card>
    {session && <PasswordSettings token={session.token} />}
    <Card>
    <Button tone="secondary" icon="pulse-outline" onPress={() => go('activity')}>rideit activity</Button>
    <Button tone="secondary" onPress={() => void logout().then(() => go('home'))}>Sign out</Button>
  </Card></>;
}

export function PasswordSettings({ token, minimum = 8 }: { token: string; minimum?: number }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);

  async function change() {
    setMessage(undefined);
    if (next !== confirmation) { setMessage({ text: 'The new passwords do not match.', error: true }); return; }
    setBusy(true);
    try {
      await api('/account/password', { token, method: 'PATCH', body: { currentPassword: current, newPassword: next } });
      setCurrent(''); setNext(''); setConfirmation('');
      setMessage({ text: 'Password changed. Your other sessions were signed out.' });
    } catch (failure) { setMessage({ text: errorText(failure), error: true }); }
    finally { setBusy(false); }
  }

  return <Card>
    <Title small>Change password</Title>
    <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" maxLength={128} />
    <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoCapitalize="none" maxLength={128} />
    <Field label="Confirm new password" value={confirmation} onChangeText={setConfirmation} secureTextEntry autoCapitalize="none" maxLength={128} />
    {!!message && <Notice error={message.error}>{message.text}</Notice>}
    <Button icon="lock-closed-outline" disabled={!current || next.length < minimum || !confirmation}
      busy={busy} onPress={() => void change()}>Change password</Button>
  </Card>;
}

const styles = StyleSheet.create({
  account: { width: '100%', maxWidth: 580, alignSelf: 'center', gap: 18 },
  backdrop: { flex: 1, backgroundColor: '#0F172AB0' },
  modalScroll: { flexGrow: 1, justifyContent: 'center', padding: 18 },
  modal: { width: '100%', maxWidth: 460, alignSelf: 'center' },
  code: { color: colors.blue, backgroundColor: colors.pale, padding: 12, fontSize: 16 },
});

