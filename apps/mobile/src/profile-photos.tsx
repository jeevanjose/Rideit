import { useEffect, useRef, useState } from 'react';
import { Image, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { ComponentRef } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Button, Card, colors, Copy, Icon, Notice, Pill, Title, ui } from '@ridemate/ui';
import { api, errorText } from './api';

type Photo = { uri: string; width: number; height: number };
type Crop = { originX: number; originY: number; width: number; height: number };
const coverRatio = 3;
const clamp = (value: number, limit: number) => Math.max(0, Math.min(limit, value));

function usePhotoZoom(disabled = false) {
  const [zoom, setZoom] = useState(1);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const changeZoom = (change: number) => setZoom((current) => 1 + clamp(current - 1 + change, 2));

  useEffect(() => {
    if (Platform.OS !== 'web' || disabled) return;
    const element = ref.current as unknown as HTMLElement | null;
    if (!element) return;
    function onWheel(event: WheelEvent) {
      if (!event.deltaY || event.ctrlKey || event.metaKey) return;
      if ((event.deltaY > 0 && zoom <= 1) || (event.deltaY < 0 && zoom >= 3)) return;
      event.preventDefault();
      const change = event.deltaMode === 0 ? clamp(Math.abs(event.deltaY) / 400, 0.25) : 0.15;
      setZoom((current) => 1 + clamp(current - 1 - Math.sign(event.deltaY) * change, 2));
    }
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [disabled, zoom]);

  return { ref, zoom, changeZoom };
}

export function FullPhoto({ uri, label }: { uri: string; label: string }) {
  const [ratio, setRatio] = useState(4 / 3);
  const { ref, zoom } = usePhotoZoom();
  useEffect(() => {
    let active = true;
    Image.getSize(uri, (width, height) => {
      if (active && width > 0 && height > 0) setRatio(width / height);
    }, () => undefined);
    return () => { active = false; };
  }, [uri]);
  return <View ref={ref} style={[styles.fullPhoto, { aspectRatio: ratio }]}>
    <Image source={{ uri }} accessibilityLabel={label} resizeMode="contain"
      style={{ width: '100%', height: '100%', transform: [{ scale: zoom }] }} />
  </View>;
}

async function encodePhoto(photo: Photo, size: number, crop?: Crop) {
  const context = ImageManipulator.manipulate(photo.uri);
  try {
    if (crop) context.crop(crop);
    const { width, height } = crop ?? photo;
    if (Math.max(width, height) > size) context.resize(width >= height ? { width: size } : { height: size });
    const rendered = await context.renderAsync();
    try {
      const options = { format: SaveFormat.JPEG, base64: true };
      for (const compress of [0.7, 0.4, 0.25]) {
        const result = await rendered.saveAsync({ ...options, compress });
        if (Platform.OS === 'web' && result.uri.startsWith('blob:')) URL.revokeObjectURL(result.uri);
        if (result.base64 && result.base64.length <= 89976) return 'data:image/jpeg;base64,' + result.base64;
      }
      throw new Error('Choose a smaller photo and try again.');
    } finally { rendered.release(); }
  } finally { context.release(); }
}

export function PhotoField({ label, value, original, onChange, avatar = false, cover = false }: {
  label: string; value?: string; original?: string; onChange: (photo: string, original?: string) => void; avatar?: boolean; cover?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<Photo>();
  useEffect(() => () => {
    if (Platform.OS === 'web' && draft?.uri.startsWith('blob:')) URL.revokeObjectURL(draft.uri);
  }, [draft]);

  async function prepareCrop(uri: string) {
    const context = ImageManipulator.manipulate(uri);
    const rendered = await context.renderAsync();
    let source = rendered;
    if (Math.max(rendered.width, rendered.height) > 1600) {
      const normalized = ImageManipulator.manipulate(rendered);
      normalized.resize(rendered.width >= rendered.height ? { width: 1600 } : { height: 1600 });
      source = await normalized.renderAsync();
    }
    if (source.width < (cover ? coverRatio * 3 : 3) || source.height < 3) throw new Error('Choose a larger photo to crop.');
    setDraft(await source.saveAsync({ format: SaveFormat.JPEG, compress: 0.95 }));
  }

  async function choose() {
    setBusy(true); setError('');
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], exif: false });
      if (picked.canceled) return;
      const asset = picked.assets[0];
      if (avatar || cover) await prepareCrop(asset.uri);
      else await savePhoto(asset);
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  async function recrop(uri: string) {
    setBusy(true); setError('');
    try { await prepareCrop(uri); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  async function savePhoto(photo: Photo, crop?: Crop) {
    setBusy(true); setError('');
    try {
      const picture = await encodePhoto(photo, avatar ? 320 : 760, crop);
      const fullPicture = cover && crop ? await encodePhoto(photo, 760) : undefined;
      onChange(picture, fullPicture);
      setDraft(undefined);
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  return <View style={ui.stack}>
    {!!value && !draft && (avatar || cover ? <Image source={{ uri: value }} accessibilityLabel={label}
      style={avatar ? styles.previewAvatar : styles.coverPreview} /> : <FullPhoto key={value} uri={value} label={label} />)}
    {draft ? <CropEditor photo={draft} ratio={avatar ? 1 : coverRatio} label={label} busy={busy}
      onCancel={() => { setDraft(undefined); setError(''); }}
      onSave={(crop) => void savePhoto(draft, crop)} /> :
    <View style={ui.row}>
      <Button tone="secondary" icon="image-outline" busy={busy} onPress={() => void choose()}>
        {(value ? 'Change ' : 'Add ') + label.toLowerCase()}
      </Button>
      {!!value && (avatar || cover) && <Button tone="secondary" icon="crop-outline" disabled={busy}
        onPress={() => void recrop(original || value)}>{'Crop current ' + label.toLowerCase()}</Button>}
      {!!value && <Button tone="secondary" disabled={busy} onPress={() => onChange('')}>{'Remove ' + label.toLowerCase()}</Button>}
    </View>}
    {!!error && <Notice error>{error}</Notice>}
  </View>;
}

function CropEditor({ photo, ratio, label, busy, onCancel, onSave }: {
  photo: Photo; ratio: number; label: string; busy: boolean; onCancel: () => void; onSave: (crop: Crop) => void;
}) {
  const [frame, setFrame] = useState(0);
  const { ref: zoomRef, zoom, changeZoom } = usePhotoZoom(busy);
  const [position, setPosition] = useState({ x: 0.5, y: 0.5 });
  const dragStart = useRef(position);
  const height = Math.max(1, Math.floor(Math.min(photo.width / ratio, photo.height) / zoom));
  const width = height * ratio;
  const maxX = photo.width - width;
  const maxY = photo.height - height;
  const scale = frame / width;
  const drag = PanResponder.create({
    onStartShouldSetPanResponder: () => !busy && scale > 0,
    onPanResponderGrant: () => { dragStart.current = position; },
    onPanResponderMove: (_, { dx, dy }) => setPosition({
      x: maxX > 0 ? clamp(dragStart.current.x - dx / (scale * maxX), 1) : 0.5,
      y: maxY > 0 ? clamp(dragStart.current.y - dy / (scale * maxY), 1) : 0.5,
    }),
  });
  const shift = (x: number, y: number) => setPosition((current) => ({
    x: clamp(current.x + x, 1), y: clamp(current.y + y, 1),
  }));

  return <View style={ui.stack}>
    <Title small>{'Crop ' + label.toLowerCase()}</Title>
    <Copy>{ratio === 1 ? 'Square 1:1 crop for the circular profile photo.' : 'Wide 3:1 crop for the cover banner.'}
      {' Drag or use the arrows to align.'}{Platform.OS === 'web' ? ' Scroll over the image to zoom.' : ''}</Copy>
    <View ref={zoomRef} accessibilityRole="image" accessibilityLabel="Photo crop preview"
      style={[styles.cropFrame, { aspectRatio: ratio, maxWidth: ratio === 1 ? 238 : 480 }]}
      onLayout={(event) => setFrame(event.nativeEvent.layout.width)} {...drag.panHandlers}>
      {scale > 0 && <Image source={{ uri: photo.uri }} accessible={false} pointerEvents="none" resizeMode="stretch"
        style={{ position: 'absolute', width: photo.width * scale, height: photo.height * scale,
          left: -position.x * maxX * scale, top: -position.y * maxY * scale }} />}
      {ratio === 1 && <View style={styles.cropCircle} pointerEvents="none" />}
    </View>
    <View style={ui.row}>
      <Button tone="secondary" disabled={busy || maxX < 1 || position.x >= 1} label="Move photo left" onPress={() => shift(0.1, 0)}>←</Button>
      <Button tone="secondary" disabled={busy || maxX < 1 || position.x <= 0} label="Move photo right" onPress={() => shift(-0.1, 0)}>→</Button>
      <Button tone="secondary" disabled={busy || maxY < 1 || position.y >= 1} label="Move photo up" onPress={() => shift(0, 0.1)}>↑</Button>
      <Button tone="secondary" disabled={busy || maxY < 1 || position.y <= 0} label="Move photo down" onPress={() => shift(0, -0.1)}>↓</Button>
      <Button tone="secondary" disabled={busy || zoom <= 1} onPress={() => changeZoom(-0.25)}>Zoom out</Button>
      <Button tone="secondary" disabled={busy || zoom >= 3} onPress={() => changeZoom(0.25)}>Zoom in</Button>
    </View>
    <View style={ui.row}>
      <Button busy={busy} disabled={!frame} onPress={() => onSave({
        originX: Math.round(maxX * position.x), originY: Math.round(maxY * position.y),
        width, height,
      })}>Use cropped photo</Button>
      <Button tone="secondary" disabled={busy} onPress={onCancel}>Cancel crop</Button>
    </View>
  </View>;
}

export function ProfileHeader({ name, city, photo, coverPhoto, coverOriginal }: {
  name: string; city?: string; photo?: string; coverPhoto?: string; coverOriginal?: string;
}) {
  const [expandedPhoto, setExpandedPhoto] = useState<string>();
  const fullPhoto = coverOriginal || coverPhoto;
  const expanded = !!fullPhoto && expandedPhoto === fullPhoto;
  return <View style={styles.header}>
    {expanded ? <View style={styles.fullCover}>
      <Button tone="secondary" icon="close-outline" onPress={() => setExpandedPhoto(undefined)}>Close full photo</Button>
      <FullPhoto key={fullPhoto} uri={fullPhoto} label="Full vehicle cover photo" />
    </View> : coverPhoto ? <Pressable style={styles.cover} accessibilityRole="button" accessibilityLabel="View full vehicle cover photo"
      accessibilityState={{ expanded: false }} onPress={() => setExpandedPhoto(fullPhoto)}>
      <Image source={{ uri: coverPhoto }} style={styles.coverImage} accessible={false} />
      <View style={styles.expandIcon}><Icon name="expand-outline" size={19} color={colors.white} /></View>
    </Pressable> : <View style={styles.cover}>
      <Image source={require('../assets/rideit-wordmark.png')} style={styles.brand} resizeMode="contain" accessible={false} />
    </View>}
    <View style={styles.identity}>
      <View style={styles.avatar}>{photo ?
        <Image source={{ uri: photo }} style={styles.coverImage} accessibilityLabel={name + ' profile photo'} /> :
        <Icon name="person-outline" size={29} />}</View>
      <Title>{name}</Title>
      {!!city && <View style={ui.row}><Icon name="location-outline" size={17} /><Copy>{city}</Copy></View>}
    </View>
  </View>;
}

type Driver = Parameters<typeof ProfileHeader>[0] & {
  organisation: string; car: string; plate: string; photos?: string[]; interiorPhoto?: string;
  completed: number; rating: number | null; ratingCount: number;
};

export function DriverProfile({ offerId, token, onClose }: { offerId: string; token: string; onClose: () => void }) {
  const [driver, setDriver] = useState<Driver>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void api<Driver>('/market/offers/' + encodeURIComponent(offerId) + '/driver', { token })
      .then((result) => { if (active) setDriver(result); })
      .catch((failure) => { if (active) setError(errorText(failure)); });
    return () => { active = false; };
  }, [offerId, token]);

  return <Modal visible transparent animationType="slide" onRequestClose={onClose}>
    <ScrollView style={styles.backdrop} contentContainerStyle={styles.modalScroll}>
      <View style={styles.modal} accessibilityViewIsModal>
        <View style={ui.between}><Title small>Driver profile</Title><Button tone="secondary" onPress={onClose}>Close profile</Button></View>
        {driver ? <>
          <ProfileHeader {...driver} />
          <Card>
            <View style={ui.row}>
              <Pill>{driver.completed + (driver.completed === 1 ? ' completed ride' : ' completed rides')}</Pill>
              <Pill neutral>{driver.rating === null ? 'No ratings yet' : driver.rating.toFixed(1) + ' / 5 · ' + driver.ratingCount + ' ratings'}</Pill>
            </View>
            <Copy>{driver.organisation}</Copy>
            <Title small>{driver.car + ' · ' + driver.plate}</Title>
            {(driver.photos ?? (driver.interiorPhoto ? [driver.interiorPhoto] : [])).map((photo, index) =>
              <FullPhoto key={index} uri={photo} label={'Vehicle photo ' + (index + 1)} />)}
          </Card>
        </> : error ? <Notice error>{error}</Notice> : <Copy>Loading driver profile…</Copy>}
      </View>
    </ScrollView>
  </Modal>;
}

const styles = StyleSheet.create({
  header: { width: '100%', maxWidth: 960, alignSelf: 'center',
    backgroundColor: colors.surface, borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  cover: { width: '100%', aspectRatio: coverRatio, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  coverImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  fullCover: { padding: 12, paddingBottom: 42, gap: 10 },
  expandIcon: { position: 'absolute', bottom: 10, right: 10, padding: 8, borderRadius: 10, backgroundColor: '#10281FCF' },
  brand: { width: 160, height: 62 },
  identity: { paddingHorizontal: 18, paddingBottom: 20, gap: 7 },
  avatar: { marginTop: -35, width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: colors.surface,
    overflow: 'hidden', backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' },
  fullPhoto: { width: '100%', maxHeight: 540, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.background },
  previewAvatar: { width: 70, height: 70, borderRadius: 35, resizeMode: 'cover' },
  coverPreview: { width: '100%', aspectRatio: coverRatio, borderRadius: 12, resizeMode: 'contain', backgroundColor: colors.background },
  cropFrame: { width: '100%', alignSelf: 'center', overflow: 'hidden', borderRadius: 10, backgroundColor: colors.ink },
  cropCircle: { ...StyleSheet.absoluteFill, borderRadius: 999, borderWidth: 2, borderColor: '#FFFFFFD9' },
  backdrop: { flex: 1, backgroundColor: '#0F172AB0' },
  modalScroll: { flexGrow: 1, justifyContent: 'center', padding: 15 },
  modal: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 15,
    backgroundColor: colors.background, borderRadius: 22, gap: 12 },
});
