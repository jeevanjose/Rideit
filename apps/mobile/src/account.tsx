import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Copy, Field, Notice, Pill, Title, ui } from '@ridemate/ui';
import { Brand, useGo } from './navigation';
import { Hero } from './passenger';
import { useDemo } from './session';

export function Welcome() {
  const go = useGo();
  return <>
    <Brand />
    <Hero />
    <Card>
      <Title>Welcome to rideit</Title>
      <Copy>Share the Ride. Split the Cost. Travel Smarter.</Copy>
      <View style={ui.row}>
        <Button onPress={() => go('login')}>Sign in</Button>
        <Button tone="secondary" onPress={() => go('register')}>Create account</Button>
        <Button tone="secondary" onPress={() => go('home')}>Explore demo</Button>
      </View>
    </Card>
  </>;
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function Auth({ register }: { register: boolean }) {
  const go = useGo();
  const { setUser, user, log } = useDemo();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  function submit() {
    if (!emailPattern.test(email.trim()) || password.length < 6 || (register && !name.trim())) {
      setError('Enter a valid email and a demo password of at least 6 characters' + (register ? ', plus your name.' : '.'));
      return;
    }
    const display = register ? name.trim() :
      user.email === email.trim() ? user.name : email.trim().split('@')[0].replace(/[._-]+/g, ' ').trim();
    setUser({ name: display || 'Demo rider', email: email.trim() });
    setPassword('');
    log(register ? 'Demo profile created' : 'Demo sign-in');
    go('home');
  }

  return <>
    <Title>{register ? 'Create your account' : 'Sign in'}</Title>
    <Card>
      <Notice>Demo sign-in. Use a sample email and password. The password stays in this form.</Notice>
      {register && <Field label="Full name" value={name} onChangeText={setName} maxLength={60} />}
      <Field label="Email address" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Field label="Demo password" secureTextEntry value={password} onChangeText={setPassword} />
      {!!error && <Notice error>{error}</Notice>}
      <Button onPress={submit}>{register ? 'Create demo account' : 'Sign in to demo'}</Button>
      <Button tone="secondary" onPress={() => go(register ? 'login' : 'register')}>{register ? 'Back to sign in' : 'Create account'}</Button>
    </Card>
  </>;
}

export function Profile() {
  const go = useGo();
  const { user, setUser } = useDemo();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState(false);
  return <>
    <Title>Your profile</Title>
    <Card>
      <View style={ui.between}><Title small>Personal details</Title><Pill>Demo profile</Pill></View>
      <Field label="Full name" value={name} onChangeText={setName} maxLength={60} />
      <Field label="Email address" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      {!!saved && <Notice error={error}>{saved}</Notice>}
      <Button onPress={() => {
        if (!name.trim() || (email.trim() && !emailPattern.test(email.trim()))) {
          setError(true); setSaved('Enter a name and a valid email address if provided.'); return;
        }
        setUser({ name: name.trim(), email: email.trim() }); setError(false); setSaved('Demo profile updated.');
      }}>Save profile</Button>
    </Card>
    <Card>
      <Title small>Demo access</Title>
      <View style={ui.row}>
        <Button tone="secondary" onPress={() => go('welcome')} icon="home-outline">Welcome screen</Button>
        <Button tone="secondary" onPress={() => go('login')} icon="log-in-outline">Demo sign in</Button>
        <Button tone="secondary" onPress={() => go('admin')} icon="pulse-outline">Admin monitoring</Button>
      </View>
    </Card>
  </>;
}
