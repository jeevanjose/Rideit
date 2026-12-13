import { Text, View } from 'react-native';
import { Button, Card, colors, Copy, Empty, Icon, money, Notice, Pill, Title, ui } from '@ridemate/ui';

import { walletBalance } from './balance';
import type { WalletEntry } from './balance';
export { walletBalance } from './balance';
export type { WalletEntry } from './balance';

export function DriverWallet({ entries, onPayout, description = 'Wallet entries apply to bookings on rides you publish in this session.' }: {
  entries: readonly WalletEntry[]; onPayout?: (amount: number) => void; description?: string;
}) {
  const balance = walletBalance(entries);
  return <>
    <Card>
      <View style={ui.between}><Icon name="wallet-outline" size={27} /><Pill>Simulated payments</Pill></View>
      <Copy>Available demo balance</Copy>
      <Text style={[ui.h1, { color: colors.blue }]}>{money(balance)}</Text>
      {onPayout && <Button disabled={balance <= 0} onPress={() => onPayout(balance)} icon="cash-outline">Simulate payout</Button>}
      <Notice>{description}</Notice>
    </Card>
    <Title small>Wallet activity</Title>
    {entries.length === 0 ? <Empty title="No transactions yet" text="A booking on your published ride will appear here." icon="receipt-outline" /> :
      <Card>{[...entries].reverse().map((entry) => <View key={entry.id} style={ui.between}>
        <Copy>{entry.label}</Copy><Text style={[ui.label, { color: entry.amount < 0 ? colors.red : colors.blue }]}>
          {(entry.amount < 0 ? '−' : '+') + money(Math.abs(entry.amount))}
        </Text>
      </View>)}</Card>}
  </>;
}

