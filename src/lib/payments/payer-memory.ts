/**
 * What this device remembers so the next payment takes fewer taps: the way last
 * used and, without an account, the name given. Kept in the browser and sent
 * nowhere on its own.
 */

const KEYS = { way: 'oc:pay:last-way', name: 'oc:pay:name' } as const;
type Remembered = keyof typeof KEYS;

export function recall(what: Remembered): string | null {
  try {
    return window.localStorage.getItem(KEYS[what]);
  } catch {
    return null;
  }
}

export function remember(what: Remembered, value: string): void {
  try {
    window.localStorage.setItem(KEYS[what], value);
  } catch {
    // A browser that keeps nothing: the next payment asks again.
  }
}

export function deviceZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}
