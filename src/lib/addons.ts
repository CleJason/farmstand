/**
 * Product add-ons: optional extras a customer can add (e.g. "Extra icing",
 * +$1.00 per item). On a product, `max` is how many of one a customer may add
 * to each item (1 = a checkbox, more = a count). On an order line, `qty` is
 * how many of it each item got. Add-ons with the same `group` (e.g. "Icing":
 * Light icing, Extra icing) are a pick-one: the customer keeps the regular
 * one or takes one of them. Each combination is its own cart line.
 */

export type AddOn = { name: string; price: number; max?: number; qty?: number; group?: string }; // price in cents, for one, per item

const MAX_ADD_ONS = 20;
const MAX_EACH = 10;
const count = (v: unknown, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isInteger(n) && n >= 1 ? Math.min(n, MAX_EACH) : fallback;
};

/** Add-ons as stored (on a product, or chosen on an order line), cleaned up. */
export function productAddOns(value: unknown): AddOn[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((a) => ({
      name: String(a?.name ?? "").trim().slice(0, 60),
      price: Math.round(Number(a?.price)),
      ...(a?.max !== undefined ? { max: count(a.max, 1) } : {}),
      ...(a?.qty !== undefined ? { qty: count(a.qty, 1) } : {}),
      ...(String(a?.group ?? "").trim() ? { group: String(a.group).trim().slice(0, 30) } : {}),
    }))
    .filter((a) => a.name && Number.isInteger(a.price) && a.price >= 0)
    .slice(0, MAX_ADD_ONS);
}

/** How many of an add-on each item got (older orders: 1). */
export const addOnQty = (a: { qty?: number }) => a.qty ?? 1;

/** Admin input → add-on list (no duplicate names). */
export function cleanAddOns(input: unknown): AddOn[] {
  const seen = new Set<string>();
  return productAddOns(input)
    .filter((a) => !seen.has(a.name.toLowerCase()) && !!seen.add(a.name.toLowerCase()))
    .map((a) => ({ name: a.name, price: a.price, max: a.max ?? 1, ...(a.group ? { group: a.group } : {}) }));
}

/**
 * The add-ons a customer chose, checked against the product (names only come
 * from the browser, a name listed twice = 2 of it; prices come from the
 * product). Throws with a message.
 */
export function chosenAddOns(productName: string, offered: AddOn[], raw: unknown): AddOn[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new Error("Invalid add-ons");
  const counts = new Map<string, number>();
  for (const n of raw.map(String)) counts.set(n, (counts.get(n) ?? 0) + 1);
  // A pick-one group: only one of its add-ons
  const groups = new Map<string, string>();
  for (const n of counts.keys()) {
    const g = offered.find((o) => o.name === n)?.group?.toLowerCase();
    if (!g) continue;
    if (groups.has(g)) throw new Error(`Pick either ${groups.get(g)} or ${n} for ${productName}, not both`);
    groups.set(g, n);
  }
  return [...counts].map(([n, qty]) => {
    const a = offered.find((o) => o.name === n);
    if (!a) throw new Error(`"${n}" isn't available for ${productName} anymore`);
    const max = a.max ?? 1;
    if (qty > max) throw new Error(`You can add up to ${max} ${a.name} to each ${productName}`);
    return { name: a.name, price: a.price, qty };
  });
}

/** What the add-ons add to one item's price. */
export const addOnsTotal = (list: AddOn[] | null | undefined) => (list ?? []).reduce((s, a) => s + a.price * addOnQty(a), 0);

/** One item's add-on names, each as many times as it was added (for costs). */
export const addOnNames = (value: unknown) => productAddOns(value).flatMap((a) => Array(addOnQty(a)).fill(a.name) as string[]);

/** Same add-ons in any order → same key, so identical choices share a cart line. */
export const addOnsKey = (names: string[] | null | undefined) => [...(names ?? [])].sort().join("|");

const label = (name: string, qty: number) => (qty > 1 ? `${qty} ${name}` : name);

/**
 * "+ Extra icing" on one item; on a line of several, with the total too:
 * "+ 2 Extra icing each (6 in all)". `items` = the line's quantity.
 */
export function describeAddOns(value: unknown, items = 1): string {
  return productAddOns(value)
    .map((a) => {
      const qty = addOnQty(a);
      return items > 1 ? `+ ${label(a.name, qty)} each (${qty * items} in all)` : `+ ${label(a.name, qty)}`;
    })
    .join(", ");
}

/** A cart line's picks, from names listed once per one added: "+ 2 Extra icing, + Pecans". */
export function describeChosen(names: string[] | null | undefined): string {
  const counts = new Map<string, number>();
  for (const n of names ?? []) counts.set(n, (counts.get(n) ?? 0) + 1);
  return [...counts].map(([n, q]) => `+ ${label(n, q)}`).join(", ");
}

/** What a cart line's add-ons add to one item's price. */
export const chosenTotal = (offered: AddOn[], names: string[] | null | undefined) =>
  (names ?? []).reduce((s, n) => s + (offered.find((a) => a.name === n)?.price ?? 0), 0);
