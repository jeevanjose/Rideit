import { Stack } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFonts } from 'expo-font';
import { ActivityIndicator, StatusBar, View } from 'react-native';
import { colors } from '@ridemate/ui';
import { DemoProvider } from '../src/session';
import { IdentityProvider } from '../src/identity';
import { Brand } from '../src/navigation';

export default function RootLayout() {
  const [loaded, fontError] = useFonts(Ionicons.font);
  if (!loaded && !fontError) return <View style={{
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, backgroundColor: colors.surface,
  }}>
    <StatusBar barStyle="dark-content" />
    <Brand />
    <ActivityIndicator accessibilityLabel="Loading rideit" size="large" color={colors.accent} />
  </View>;

  return <IdentityProvider><DemoProvider>
    <StatusBar barStyle="dark-content" />
    <Stack screenOptions={{ headerShown: false }} />
  </DemoProvider></IdentityProvider>;
}
