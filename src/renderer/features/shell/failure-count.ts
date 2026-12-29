export const FAILURE_LIMIT = 100;

export const SEEN_KEY = 'history-seen-at';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function markSeen(store: Store, now: Date): string {
  const seenAt = now.toISOString();

  store.setItem(SEEN_KEY, seenAt);

  return seenAt;
}

export function readSeenAt(store: Store, now: Date): string {
  const time = Date.parse(store.getItem(SEEN_KEY) ?? '');

  if (Number.isNaN(time)) {
    return markSeen(store, now);
  }

  return new Date(time).toISOString();
}

export function failureLabel(count: number): string {
  if (count >= FAILURE_LIMIT) {
    return `${FAILURE_LIMIT - 1}+`;
  }

  return String(count);
}
