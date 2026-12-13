import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ReactNode } from 'react';
import { brandFont, colors, Icon, ui } from '@ridemate/ui';
import type { IconName } from '@ridemate/ui';
import { useDemo } from './session';
import { useIdentity } from './identity';
import { Assistant, assistantIcon } from './assistant';

export function useGo() {
  const router = useRouter();
  return (screen: string, id?: string) => {
    if (screen === 'home') router.navigate('/');
    else router.navigate({ pathname: '/[screen]', params: id ? { screen, id } : { screen } });
  };
}

const primary: { key: string; label: string; icon: IconName }[] = [
  { key: 'home', label: 'Explore', icon: 'compass-outline' },
  { key: 'trips', label: 'My trips', icon: 'ticket-outline' },
  { key: 'driver', label: 'Drive', icon: 'car-outline' },
  { key: 'profile', label: 'Profile', icon: 'person-circle-outline' },
];
const extra: typeof primary = [
  { key: 'wallet', label: 'Driver wallet', icon: 'wallet-outline' },
  { key: 'tracker', label: 'Live tracker', icon: 'navigate-outline' },
  { key: 'admin', label: 'Admin monitoring', icon: 'pulse-outline' },
];

export function Brand() {
  return <Image source={require('../assets/rideit-wordmark.png')} style={styles.brandImage}
    resizeMode="contain" accessible accessibilityLabel="rideit" />;
}

export function Shell({ screen, children, guest = false }: { screen: string; children: ReactNode; guest?: boolean }) {
  const desktop = useWindowDimensions().width >= 900;
  const go = useGo();
  const { user: sample } = useDemo();
  const { session } = useIdentity();
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const user = session?.profile ?? sample;
  const avatar = session?.profile.photo;
  const items = session ? [...primary, { key: 'support', label: 'Support', icon: 'help-circle-outline' as const }] : primary;
  const selected = ['rides', 'ride', 'booking', 'confirmation'].includes(screen) ? 'home' :
    screen === 'publish' ? 'driver' : screen;
  function navItem(item: typeof primary[number]) {
    const active = selected === item.key;
    const label = item.key === 'driver' && session ? 'Rider' : item.label;
    return <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }}
      onPress={() => go(item.key)} style={({ pressed }) =>
        [desktop ? styles.item : styles.tab, active && styles.active, pressed && styles.hover]}>
      <Icon name={item.icon} size={desktop ? 20 : 22} color={active ? colors.blue : colors.quiet} />
      <Text style={[desktop ? styles.navText : styles.tabText, active && styles.activeText]}>{label}</Text>
    </Pressable>;
  }

  return <SafeAreaView style={styles.root}>
    <View style={[styles.frame, desktop && { flexDirection: 'row' }]}>
      {desktop && !guest && <ScrollView style={styles.sidebar} contentContainerStyle={styles.sidebarContent}>
        <Brand />
        <View style={styles.navGroup}>{items.map(navItem)}</View>
        <View style={[styles.navGroup, styles.extra]}>{extra.map((item) => navItem(
          session && item.key === 'admin' ? { ...item, key: 'activity', label: 'rideit activity' } : item))}</View>
      </ScrollView>}
      <View style={ui.grow}>
        {!guest && <View style={[styles.top, { paddingHorizontal: desktop ? 34 : 18 }]}>
          {desktop ? <View style={ui.row}><Icon name="location-outline" size={17} /><Text style={styles.region}>Kerala, India</Text></View> : <Brand />}
          <Pressable accessibilityRole="button" accessibilityLabel="Open profile" style={styles.account} onPress={() => go('profile')}>
            {avatar && avatar !== failedPhoto ?
              <Image source={{ uri: avatar }} style={styles.initials} onError={() => setFailedPhoto(avatar)} accessible={false} /> :
              <View style={styles.initials}><Text style={styles.activeText}>{user.name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase()).join('')}</Text></View>}
            {desktop && <Text style={ui.label}>{user.name}</Text>}
          </Pressable>
        </View>}
        <ScrollView key={screen} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.page, !guest && styles.roomForAssistant, { paddingHorizontal: desktop ? 34 : 18 }]}>{children}</View>
        </ScrollView>
        {!guest && screen !== 'assistant' && <Pressable accessibilityRole="button" accessibilityLabel="Open rideit assistant"
          style={({ pressed }) => [styles.assistantButton, !desktop && styles.assistantMobile, pressed && styles.hover]}
          onPress={() => setAssistantOpen(true)}>
          <Icon name={assistantIcon} size={25} />
        </Pressable>}
        {!desktop && !guest && <View style={styles.tabs}>{items.map(navItem)}</View>}
      </View>
    </View>
    {!guest && screen !== 'assistant' && <Modal visible={assistantOpen} transparent animationType="fade" onRequestClose={() => setAssistantOpen(false)}>
      <SafeAreaView style={styles.assistantBackdrop}>
        <Assistant key={session?.id ?? 'demo'} onClose={() => setAssistantOpen(false)} />
      </SafeAreaView>
    </Modal>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  frame: { flex: 1 },
  sidebar: { flexGrow: 0, width: 222, backgroundColor: colors.surface, borderRightWidth: 1, borderColor: colors.border },
  sidebarContent: { padding: 19, gap: 24 },
  brandImage: { width: 116, height: 45 },
  navGroup: { gap: 4 },
  extra: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 16 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 45, paddingHorizontal: 12, borderRadius: 10 },
  active: { backgroundColor: colors.pale },
  hover: { opacity: 0.72 },
  navText: { fontFamily: brandFont, color: colors.muted, fontSize: 13, fontWeight: '700' },
  activeText: { color: colors.blue, fontWeight: '800' },
  tabs: { flexDirection: 'row', padding: 5, gap: 3, margin: 8, borderRadius: 22,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  tab: { flex: 1, minHeight: 50, paddingVertical: 5, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 16 },
  tabText: { fontFamily: brandFont, color: colors.muted, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  top: { minHeight: 66, borderBottomWidth: 1, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  region: { fontSize: 13, fontWeight: '700', color: colors.muted },
  account: { flexDirection: 'row', minHeight: 44, gap: 8, alignItems: 'center', justifyContent: 'center', paddingLeft: 8 },
  initials: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.pale },
  scroll: { flexGrow: 1, backgroundColor: colors.background },
  page: { width: '100%', maxWidth: 1250, alignSelf: 'center', paddingTop: 24, paddingBottom: 28, gap: 20 },
  roomForAssistant: { paddingBottom: 88 },
  assistantButton: { position: 'absolute', alignItems: 'center', justifyContent: 'center', right: 20, bottom: 20,
    width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, borderWidth: 1, borderColor: colors.border,
    boxShadow: '0px 5px 20px rgba(16,40,31,0.19)' },
  assistantMobile: { bottom: 80, right: 15 },
  assistantBackdrop: { flex: 1, alignItems: 'flex-end', justifyContent: 'flex-end', padding: 12, backgroundColor: '#0F172A66' },
});

