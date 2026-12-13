import { useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { brandFont, Button, colors, Icon, Notice, ui } from '@ridemate/ui';
import { CommuteSlideshow } from './commute-slideshow';
import { Counter, DateSelect } from './forms';
import { useIdentity } from './identity';
import { Brand, useGo } from './navigation';
import { RoutePicker } from './route-picker';
import { useDemo } from './session';

const { ink, muted, background, border } = colors;
const cardArt = require('../assets/carpool-card-art.png');
const artSize = 100;

const questions = [
  { question: 'How are trip costs shared?', answer: 'rideit estimates a contribution from the fuel and toll costs for your segment and the number of seats you request. You see the estimate before submitting a request. Payments are simulated in this preview.' },
  { question: 'Can I join a ride along the way?', answer: 'Yes, if your pickup and drop-off are on the driver’s published route. Choose a landmark or highway exit where you can meet safely.' },
  { question: 'When is my seat confirmed?', answer: 'Your seat is confirmed once the driver accepts your request. Open My trips to check its status.' },
  { question: 'How can I follow an accepted trip?', answer: 'Open the trip to see the latest position while the driver is sharing GPS. You can also share an expiring trip link with family.' },
];

export function Landing() {
  const wide = useWindowDimensions().width >= 900;
  const go = useGo();
  const { setDemo } = useIdentity();
  const { query, setQuery } = useDemo();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const faqY = useRef(0);
  const [expanded, setExpanded] = useState<number>();
  const [error, setError] = useState('');

  function search() {
    if (query.from === query.to) { setError('Choose a different drop-off city.'); return; }
    setError('');
    setDemo(true);
    go('rides');
  }

  const toSearch = () => scroll.current?.scrollTo({ y: 0, animated: true });
  const toHelp = () => scroll.current?.scrollTo({ y: faqY.current, animated: true });

  function link(label: string, action: () => void, light = false) {
    return <Pressable accessibilityRole="button" onPress={action}
      style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}>
      <Text style={[styles.linkText, light && { color: '#E4F4E6' }]}>{label}</Text>
    </Pressable>;
  }

  const features = [
    { title: 'Find a seat', detail: 'Match with drivers headed to your destination, including pickup points along the way.', tint: '#E7F5E4' },
    { title: 'Offer a seat', detail: 'Publish a route, list your available seats, and share your fuel and toll costs.', tint: '#F0F4DC' },
    { title: 'Follow your trip', detail: 'See the latest shared location after acceptance, and check in at drop-off.', tint: '#E4F3ED' },
  ];

  return <SafeAreaView style={styles.screen}>
    <View style={styles.top}><View style={[styles.frame, styles.nav]}>
      <Pressable accessibilityRole="button" accessibilityLabel="rideit home" onPress={toSearch}><Brand /></Pressable>
      <View style={styles.navActions}>
        {wide && link('Find a ride', toSearch)}
        {wide && link('How it works', toHelp)}
        {link('Sign in', () => go('login'))}
        <Pressable accessibilityRole="button" onPress={() => go('register')}
          style={({ pressed }) => [styles.join, pressed && { opacity: 0.8 }]}>
          <Text style={styles.joinText}>{wide ? 'Create account' : 'Sign up'}</Text>
        </Pressable>
      </View>
    </View></View>

    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled">
      <View style={[styles.frame, styles.content]}>
        <View style={[styles.hero, wide && styles.heroWide]}>
          <View style={[styles.photo, wide && styles.photoWide]}>
            <CommuteSlideshow>
              <View style={[styles.heroCopy, wide && styles.heroCopyWide]}>
                <View style={styles.location}><Icon name="location-outline" color={colors.accent} size={17} /><Text style={styles.kicker}>Intercity carpooling in Kerala</Text></View>
                <Text accessibilityRole="header" style={[styles.headline, wide && { fontSize: 64, lineHeight: 66 }]}>Share the ride.{'\n'}<Text style={styles.accent}>Split the cost.</Text></Text>
                <Text style={styles.subhead}>Find a seat with someone going your way.</Text>
              </View>
            </CommuteSlideshow>
          </View>
          <View style={[styles.booking, wide && styles.bookingWide]}>
              <Text accessibilityRole="header" style={styles.plannerTitle}>Find your carpool</Text>
              <RoutePicker query={query} onChange={setQuery} />
              <View style={[styles.schedule, wide && { flexDirection: 'row' }]}>
                <View style={wide ? ui.grow : undefined}><DateSelect value={query.date} onChange={(date) => setQuery({ ...query, date })} /></View>
                <View style={wide ? ui.grow : undefined}><Counter label="Passengers" value={query.count} max={4} onChange={(count) => setQuery({ ...query, count })} /></View>
              </View>
              {!!error && <Notice error>{error}</Notice>}
              <Button icon="search-outline" onPress={search}>Browse sample rides</Button>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">Carpool your way</Text>
          <View style={wide ? styles.featureRow : styles.section}>
            {features.map(({ title, detail, tint }, index) => <View key={title} style={[styles.feature, wide && ui.grow, { backgroundColor: tint }]}>
              <View style={[ui.grow, styles.featureCopy]}>
                <Text style={styles.featureTitle}>{title}</Text>
                <Text style={styles.copy}>{detail}</Text>
              </View>
              <View style={styles.artFrame} pointerEvents="none">
                <Image source={cardArt} accessibilityIgnoresInvertColors accessible={false} resizeMode="stretch"
                  style={[styles.artStrip, { left: -index * artSize }]} />
              </View>
            </View>)}
          </View>
        </View>

        <View style={styles.offer}>
          <View style={styles.offerCopy}>
            <Text style={styles.offerTitle} accessibilityRole="header">Have an empty seat?</Text>
            <Text style={styles.offerDetail}>Post your next drive and split the trip costs with passengers headed your way.</Text>
          </View>
          <Button icon="car-outline" onPress={() => go('login')}>Sign in to offer a ride</Button>
        </View>

        <View onLayout={(event) => { faqY.current = event.nativeEvent.layout.y; }} style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Carpool questions</Text>
          {questions.map(({ question, answer }, index) => <View key={question} style={styles.faq}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === index }}
              onPress={() => setExpanded(expanded === index ? undefined : index)} style={styles.question}>
              <Text style={styles.questionText}>{question}</Text>
              <Icon name={expanded === index ? 'remove-outline' : 'add-outline'} color={ink} />
            </Pressable>
            {expanded === index && <Text style={[styles.copy, styles.answer]}>{answer}</Text>}
          </View>)}
        </View>
      </View>
      <View style={styles.footer}><View style={[styles.frame, styles.footerContent]}>
        <Text style={styles.footerBrand}>rideit</Text>
        <View style={styles.navActions}>
          {link('Find a ride', toSearch, true)}
          {link('Carpool questions', toHelp, true)}
          {link('Sign in', () => go('login'), true)}
          {link('Administrator sign-in', () => go('admin-login'), true)}
        </View>
      </View></View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: background },
  top: { backgroundColor: colors.surface, borderBottomWidth: 1, borderColor: border },
  frame: { alignSelf: 'center', width: '100%', maxWidth: 1240, paddingHorizontal: 20 },
  nav: { minHeight: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  navActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  linkText: { fontSize: 13, color: ink, fontWeight: '700' },
  join: { backgroundColor: colors.accent, minHeight: 42, borderRadius: 12, paddingHorizontal: 12, justifyContent: 'center' },
  joinText: { color: ink, fontWeight: '700', fontSize: 13 },
  content: { gap: 44, paddingTop: 24, paddingBottom: 52 },
  hero: { gap: 16 },
  heroWide: { flexDirection: 'row', alignItems: 'stretch', gap: 20 },
  heroCopy: { flex: 1, justifyContent: 'center', alignItems: 'flex-start', padding: 22, gap: 12 },
  heroCopyWide: { padding: 42 },
  location: { ...ui.row, gap: 6, backgroundColor: '#17382B', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6 },
  kicker: { fontSize: 12, fontWeight: '800', color: colors.white },
  headline: { fontFamily: brandFont, color: colors.white, fontSize: 42, lineHeight: 45, letterSpacing: -1.8, fontWeight: '900' },
  accent: { color: colors.accent },
  subhead: { color: '#F0FAF0', fontSize: 16, lineHeight: 23 },
  booking: { backgroundColor: colors.surface, borderWidth: 1, borderColor: border, borderRadius: 24, padding: 20, gap: 14 },
  bookingWide: { width: 360, justifyContent: 'center', padding: 22 },
  plannerTitle: { ...ui.h2, fontSize: 25 },
  schedule: { gap: 12 },
  photo: { minHeight: 333, backgroundColor: '#17382B', borderRadius: 24, overflow: 'hidden' },
  photoWide: { flex: 1, minHeight: 420 },
  section: { gap: 14 },
  sectionTitle: { fontFamily: brandFont, color: ink, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  featureRow: { flexDirection: 'row', gap: 14 },
  feature: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, padding: 17, gap: 8 },
  featureCopy: { gap: 6 },
  artFrame: { width: artSize, height: artSize, overflow: 'hidden', borderRadius: 15, backgroundColor: '#F6F9F3' },
  artStrip: { width: artSize * 3, height: artSize, position: 'absolute', top: 0 },
  featureTitle: { color: ink, fontSize: 18, fontWeight: '800' },
  copy: { color: muted, fontSize: 14, lineHeight: 21 },
  offer: { backgroundColor: '#17382B', borderRadius: 26, padding: 26, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  offerCopy: { gap: 6, flexGrow: 1, flexBasis: 250 },
  offerTitle: { color: '#FFFFFF', fontSize: 25, fontWeight: '800' },
  offerDetail: { color: '#E2F3E7', fontSize: 14, lineHeight: 21 },
  faq: { borderBottomWidth: 1, borderColor: border },
  question: { paddingVertical: 13, minHeight: 51, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  questionText: { color: ink, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  answer: { paddingBottom: 14, maxWidth: 720 },
  footer: { backgroundColor: '#10281F' },
  footerContent: { paddingVertical: 22, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  footerBrand: { fontFamily: brandFont, color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
});
