export function stopReached(index: number, step: number, arrived: boolean) {
  return arrived || index <= step;
}

export function canConfirmArrival(stopCount: number, step: number, arrived: boolean) {
  return stopCount >= 2 && step >= stopCount - 1 && !arrived;
}

