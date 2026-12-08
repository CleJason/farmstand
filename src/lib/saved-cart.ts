/**
 * The customer's cart (and their unpaid card checkout, if any) kept on their
 * own device, so a refresh, the back button or coming back later doesn't
 * empty it, and checking out again reuses the same payment instead of
 * starting a new one. Browser only; failures (private mode, full storage) are ignored.
 */
export type OpenCheckout = { orderId: string; clientSecret: string };

const DAY = 24 * 60 * 60 * 1000;

export function loadSaved<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { at, value } = JSON.parse(raw);
    if (typeof at !== "number" || Date.now() - at > 3 * DAY) {
      localStorage.removeItem(key);
      return null;
    }
    return value as T;
  } catch {
    return null;
  }
}

export function save(key: string, value: unknown) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify({ at: Date.now(), value }));
  } catch {
    /* storage unavailable */
  }
}

export function forget(...keys: string[]) {
  for (const k of keys) save(k, null);
}

/** After paying on Stripe's own page (we don't know which shop page they came from). */
export function forgetAllCarts() {
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith("fs-cart:") || k.startsWith("fs-checkout:")) localStorage.removeItem(k);
    }
  } catch {
    /* storage unavailable */
  }
}
