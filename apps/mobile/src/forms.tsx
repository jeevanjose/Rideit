import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, colors, Icon, ui } from '@ridemate/ui';
import type { IconName } from '@ridemate/ui';
import { formatRideTime, rideTimeParts, toRideTime } from '@ridemate/ride-search';
import { cities, dateLabel, demoDate } from './demo';
import type { City } from './demo';

function Select<T extends string>({ label, value, options, onChange, format, icon, scrollable = false }: {
  label: string; value: T; options: readonly T[]; onChange: (value: T) => void; format: (option: T) => string; icon?: IconName;
  scrollable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const choices = open ? options.map((option) =>
    <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: option === value }}
      style={[styles.option, option === value && { backgroundColor: colors.pale }]}
      onPress={() => { onChange(option); setOpen(false); }}>
      <Text style={ui.label}>{format(option)}</Text>
    </Pressable>) : null;
  return <View style={ui.field}>
    <Text style={ui.label}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + format(value)}
      accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={styles.select}>
      {icon && <Icon name={icon} size={17} />}
      <Text style={[ui.label, ui.grow]}>{format(value)}</Text>
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={15} color={colors.quiet} />
    </Pressable>
    {open && (scrollable ?
      <ScrollView nestedScrollEnabled style={[styles.options, styles.timeOptions]}>{choices}</ScrollView> :
      <View style={styles.options}>{choices}</View>)}
  </View>;
}

const hours = Array.from({ length: 12 }, (_, index) => String(index + 1));
const minutes = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'));
const display = (option: string) => option;

export function TimeSelect({ label, value, onChange }: { label: string; value: string; onChange: (time: string) => void }) {
  const [open, setOpen] = useState(false);
  const { hour, minute, period } = rideTimeParts(value);
  const formatted = formatRideTime(value);
  return <View style={ui.field}>
    <Text style={ui.label}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + formatted}
      accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={styles.select}>
      <Icon name="time-outline" size={17} />
      <Text style={[ui.label, ui.grow]}>{formatted}</Text>
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={15} color={colors.quiet} />
    </Pressable>
    {open && <View style={styles.timeEditor}>
      <View style={styles.timeFields}>
        <View style={ui.grow}><Select label="Hour" value={hour} options={hours}
          format={display} scrollable onChange={(next) => onChange(toRideTime(next, minute, period))} /></View>
        <View style={ui.grow}><Select label="Minute" value={minute} options={minutes}
          format={display} scrollable onChange={(next) => onChange(toRideTime(hour, next, period))} /></View>
        <View style={ui.grow}><Select label="AM / PM" value={period} options={['AM', 'PM'] as const}
          format={display} onChange={(next) => onChange(toRideTime(hour, minute, next))} /></View>
      </View>
      <Button tone="secondary" onPress={() => setOpen(false)}>{'Done choosing ' + label.toLowerCase()}</Button>
    </View>}
  </View>;
}

export function CitySelect({ label, value, onChange, destination }: {
  label: string; value: City; onChange: (city: City) => void; destination?: boolean;
}) {
  return <Select label={label} value={value} options={cities} format={(city) => city} onChange={onChange}
    icon={destination ? 'flag-outline' : 'location-outline'} />;
}

export function DateSelect({ value, onChange }: { value: string; onChange: (date: string) => void }) {
  const options = Array.from({ length: 7 }, (_, index) => demoDate(index));
  return <Select label="Travel date" value={value} options={options} format={dateLabel} onChange={onChange} icon="calendar-outline" />;
}

export function RideDates({ value, onChange }: { value: string; onChange: (date: string) => void }) {
  const dates = Array.from({ length: 7 }, (_, index) => demoDate(index));
  return <View style={ui.stack}>
    <Text style={ui.label}>Travel dates</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateRow}>
      {dates.map((date) => {
        const day = new Date(date + 'T12:00:00');
        const selected = date === value;
        return <Pressable key={date} accessibilityRole="button" accessibilityState={{ selected }}
          accessibilityLabel={dateLabel(date)} onPress={() => onChange(date)}
          style={[styles.dateTile, selected && styles.dateSelected]}>
          <Text style={[styles.dateLabel, selected && styles.dateSelectedLabel]}>{day.toLocaleDateString('en-IN', { weekday: 'short' })}</Text>
          <Text style={styles.dateDay}>{day.getDate()}</Text>
          <Text style={[styles.dateLabel, selected && styles.dateSelectedLabel]}>{day.toLocaleDateString('en-IN', { month: 'short' })}</Text>
        </Pressable>;
      })}
    </ScrollView>
  </View>;
}

export function Counter({ value, onChange, max, label }: {
  value: number; onChange: (next: number) => void; max: number; label: string;
}) {
  return <View style={ui.field}>
    <Text style={ui.label}>{label}</Text>
    <View style={[ui.between, { flexWrap: 'nowrap' }]}>
      <Button tone="secondary" label={'Decrease ' + label.toLowerCase()} disabled={value <= 1} onPress={() => onChange(value - 1)}>{'−'}</Button>
      <Text accessibilityLiveRegion="polite" accessibilityLabel={label + ': ' + value} style={ui.label}>{value}</Text>
      <Button tone="secondary" label={'Increase ' + label.toLowerCase()} disabled={value >= max} onPress={() => onChange(value + 1)}>{'+'}</Button>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  dateRow: { gap: 8, paddingVertical: 2 },
  dateTile: { minWidth: 64, minHeight: 76, alignItems: 'center', justifyContent: 'center', gap: 3,
    borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  dateSelected: { borderColor: colors.blue, backgroundColor: colors.accent },
  dateLabel: { fontSize: 11, color: colors.muted, fontWeight: '700' },
  dateSelectedLabel: { color: colors.ink },
  dateDay: { fontSize: 21, fontWeight: '800', color: colors.ink },
  select: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 11,
    borderWidth: 1, borderColor: colors.border, borderRadius: 11, backgroundColor: colors.background },
  options: { borderWidth: 1, borderColor: colors.border, borderRadius: 11, overflow: 'hidden' },
  option: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 10 },
  timeEditor: { padding: 10, gap: 10, borderRadius: 12, backgroundColor: colors.background },
  timeFields: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  timeOptions: { maxHeight: 200 },
});

