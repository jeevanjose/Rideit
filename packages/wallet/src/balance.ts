export type WalletEntry = { id: string; label: string; amount: number };

export function walletBalance(entries: readonly WalletEntry[]) {
  return entries.reduce((total, entry) => total + entry.amount, 0);
}

