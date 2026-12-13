import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@ridemate/ui';

const road = require('../assets/kerala-road.jpg');
const workplaces = require('../assets/commute-scenes.png');
const slides = [
  { title: 'Intercity trips', caption: 'Share a ride between Kerala cities.' },
  { title: 'Tech park commutes', caption: 'Meet your carpool before the workday.' },
  { title: 'Office carpools', caption: 'Split the cost of your weekday commute.' },
  { title: 'Campus rides', caption: 'Travel with others headed to campus.' },
  { title: 'Shift commutes', caption: 'Share the ride home after work.' },
];

export function CommuteSlideshow({ children }: { children?: ReactNode }) {
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (mounted) setPlaying(!reduced);
    }).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (reduced) => setPlaying(!reduced));
    return () => { mounted = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setCurrent((index) => (index + 1) % slides.length), 5000);
    return () => clearTimeout(timer);
  }, [current, playing]);

  const slide = slides[current];
  const tile = current - 1;
  const tileWidth = Math.max(size.width, size.height * 4 / 3);
  const tileHeight = tileWidth * 3 / 4;

  return <View style={styles.frame} onLayout={(event) => {
    const { width, height } = event.nativeEvent.layout;
    setSize({ width, height });
  }}>
    {current === 0 ? <Image source={road} resizeMode="cover" accessible={false}
      style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} /> :
      <Image source={workplaces} resizeMode="stretch" accessible={false} style={{
        position: 'absolute', width: tileWidth * 2, height: tileHeight * 2,
        left: (size.width - tileWidth) / 2 - (tile % 2) * tileWidth,
        top: (size.height - tileHeight) / 2 - Math.floor(tile / 2) * tileHeight,
      }} />}
    <View style={[styles.shade, !!children && styles.heroShade]} />
    {children}
    <View style={styles.panel}>
      <View style={styles.caption}>
        <Text style={styles.title}>{slide.title}</Text>
        <Text style={styles.detail}>{slide.caption}</Text>
      </View>
      <View style={styles.controls}>
        {slides.map((item, index) => <Pressable key={item.title} accessibilityRole="button"
          accessibilityLabel={item.title} accessibilityState={{ selected: current === index }}
          onPress={() => setCurrent(index)} style={styles.dotButton}>
          <View style={[styles.dot, current === index && styles.selectedDot]} />
        </Pressable>)}
        <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause slideshow' : 'Play slideshow'}
          onPress={() => setPlaying((enabled) => !enabled)} style={styles.play}>
          <Icon name={playing ? 'pause' : 'play'} size={15} color="#FFFFFF" />
        </Pressable>
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  frame: { flex: 1, minHeight: 225, backgroundColor: '#111C3C', overflow: 'hidden', justifyContent: 'flex-end' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(9,32,23,0.15)' },
  heroShade: { backgroundColor: 'rgba(9,28,21,0.65)' },
  panel: { margin: 12, borderRadius: 16, padding: 12, gap: 4, flexDirection: 'row', flexWrap: 'wrap',
    alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(12,39,28,0.9)' },
  caption: { flexGrow: 1, flexShrink: 1, gap: 3 },
  title: { fontSize: 17, fontWeight: '800', color: '#FFFFFF' },
  detail: { fontSize: 13, color: '#E1F2E6' },
  controls: { flexDirection: 'row', alignItems: 'center' },
  dotButton: { width: 27, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#96A7C9' },
  selectedDot: { width: 15, backgroundColor: '#B7F477' },
  play: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#286045', alignItems: 'center', justifyContent: 'center' },
});
