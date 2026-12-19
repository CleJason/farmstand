import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { getSetting } from "@/lib/settings";
import { fireNotification } from "@/lib/notifications";
import { phoneKey } from "@/lib/phone";
import { isOptedOut } from "@/lib/sms-opt-out";
import { getSiteSettings, isOn } from "@/lib/site";
import { sendMarketing } from "@/lib/marketing-send";
import { isTextingTime, nextTextingTime } from "@/lib/text-hours";
import { textFor } from "@/lib/copy";

/**
 * Customer reviews: after an order is picked up, the customer may get a
 * "How was it?" email with a private link, and a text if they gave only a
 * phone or chose texts (texts-only people get just the text). Not every order asks: a customer
 * is asked at most once every REVIEW_REQUEST_DAYS days. Their first review
 * earns a single-use REVIEW_REWARD_PERCENT% code (0 turns that off).
 */

export async function reviewSettings() {
  const [days, percent] = await Promise.all([
    getSetting("REVIEW_REQUEST_DAYS", "365"),
    getSetting("REVIEW_REWARD_PERCENT", "10"),
  ]);
  return {
    days: Math.max(0, Math.round(Number(days) || 0)),
    percent: Math.min(100, Math.max(0, Math.round(Number(percent) || 0))),
  };
}

type NamedItems = {
  dropProduct: { product: { name: string } } | null;
  farmstandItem: { name: string } | null;
  name?: string | null;
}[];

/** The product names on an order (boxes by their product name), each once. */
export function orderProductNames(items: NamedItems): string[] {
  const names = items.map((i) => i.dropProduct?.product.name ?? i.farmstandItem?.name ?? i.name).filter(Boolean) as string[];
  return [...new Set(names)];
}

export async function hasReviewed(email: string) {
  return (await prisma.review.count({ where: { email } })) > 0;
}

type Person = { emails: Set<string>; phones: Set<string> };
const lower = (e: string | null | undefined) => (e ?? "").trim().toLowerCase();

/** Every email and number we know for this customer (customer records keep older ones). */
async function whoIs(email: string, phone: string): Promise<Person> {
  const emails = new Set([email].filter(Boolean));
  const phones = new Set([phone].filter(Boolean));
  const contacts = await prisma.contact.findMany({ select: { email: true, phone: true, otherEmails: true, otherPhones: true } });
  for (const c of contacts) {
    const ce = [c.email, ...c.otherEmails].map(lower).filter(Boolean);
    const cp = [c.phone, ...c.otherPhones].map(phoneKey).filter(Boolean);
    if ((email && ce.includes(email)) || (phone && cp.includes(phone))) {
      ce.forEach((e) => emails.add(e));
      cp.forEach((p) => phones.add(p));
    }
  }
  return { emails, phones };
}

/** Whether this customer has ever left a review, by any of their emails or numbers. Then they're never asked again. */
async function alreadyReviewed({ emails, phones }: Person): Promise<boolean> {
  if (emails.size && (await prisma.review.count({ where: { email: { in: [...emails] } } }))) return true;
  if (!phones.size) return false;
  // Left from a link that went to their phone: look at whose order or invitation it was
  const [reviews, invites] = await Promise.all([
    prisma.review.findMany({ where: { orderId: { not: null } }, select: { orderId: true } }),
    prisma.reviewInvite.findMany({ where: { reviewId: { not: null }, phone: { not: null } }, select: { phone: true } }),
  ]);
  if (invites.some((i) => phones.has(phoneKey(i.phone)))) return true;
  const orders = await prisma.order.findMany({
    where: { id: { in: reviews.map((r) => r.orderId!) } },
    select: { guestPhone: true, user: { select: { phone: true } } },
  });
  return orders.some((o) => phones.has(phoneKey(o.guestPhone || o.user?.phone)));
}

// No 0/O/1/I so codes are easy to read and type
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function generateRewardCode() {
  const chars = Array.from(crypto.randomBytes(8), (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `THANKS-${chars.slice(0, 4)}-${chars.slice(4)}`;
}

export type ReviewRequestResult = { sent: boolean; via?: "email" | "text" | "both"; reason?: string };

/**
 * Sends the review link if this customer is due one: called when an order is
 * marked Picked Up. `force` (the owner's "Ask for a review" button) skips the
 * once-every-N-days limit and works on any paid order, and re-sends the same
 * link if this order was asked before; "don't ask me", STOP and having left a
 * review before still count: someone who reviewed is never asked again.
 */
export async function maybeRequestReview(orderId: string, { force = false } = {}): Promise<ReviewRequestResult> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: true,
      items: { include: { dropProduct: { include: { product: true } }, farmstandItem: true } },
    },
  });
  if (!order || order.type === "GIFT") return { sent: false, reason: "Not an order that can be reviewed" };
  if (order.reviewToken && !force) return { sent: false, reason: "Already asked for this order" };
  if (await prisma.review.count({ where: { orderId: order.id } })) return { sent: false, reason: "They already reviewed this order" };
  const email = (order.guestEmail || order.user?.email || "").trim().toLowerCase();
  const phone = phoneKey(order.guestPhone || order.user?.phone);
  if (!email && !phone) return { sent: false, reason: "No email or phone on this order" };

  const person = await whoIs(email, phone);
  if (await alreadyReviewed(person)) return { sent: false, reason: "They've already left a review" };

  const { days, percent } = await reviewSettings();
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  // They asked not to be asked for reviews
  if (email && (await prisma.reviewOptOut.findUnique({ where: { email } }))) {
    return { sent: false, reason: "They asked not to get review requests" };
  }

  if (!force) {
    // Asked (by email or text) recently: not this time
    const asked = await prisma.order.findMany({
      where: { reviewRequestedAt: { gte: since } },
      select: { guestEmail: true, guestPhone: true, user: { select: { email: true, phone: true } } },
    });
    const same = (o: (typeof asked)[number]) =>
      [o.guestEmail, o.user?.email].some((e) => person.emails.has(lower(e))) ||
      [o.guestPhone, o.user?.phone].some((p) => person.phones.has(phoneKey(p)));
    const invited = await prisma.reviewInvite.findMany({ where: { sentAt: { gte: since } }, select: { email: true, phone: true } });
    if (asked.some(same) || invited.some((i) => person.emails.has(lower(i.email)) || person.phones.has(phoneKey(i.phone)))) {
      return { sent: false, reason: `Asked within the last ${days} days` };
    }
  }

  const how = await channels(email, phone);
  if (!how) return { sent: false, reason: "They opted out (STOP, or don't ask for reviews)" };

  const token = order.reviewToken ?? crypto.randomBytes(18).toString("base64url");
  await prisma.order.update({ where: { id: order.id }, data: { reviewToken: token, reviewRequestedAt: new Date(), reviewVia: how.via, reviewDueAt: null } });
  // The thank-you code goes to the order's email, so it's only offered when there is one
  await sendReviewLink({ token, how, name: order.guestName || order.user?.name || null, products: orderProductNames(order.items), percent: email ? percent : 0 });
  return { sent: true, via: how.via };
}

const HOUR = 3_600_000;

/**
 * Marked Picked Up: the review request goes out about a day later (they've
 * eaten it by then), at a random time inside texting hours, so a busy pickup
 * day's requests don't all go at once.
 */
export async function scheduleReviewRequest(orderId: string) {
  const now = Date.now();
  let due = new Date(now + 20 * HOUR + Math.random() * 8 * HOUR); // 20–28 hours later
  for (let i = 0; i < 20 && !(await isTextingTime(due)); i++) due = new Date(now + 20 * HOUR + Math.random() * 8 * HOUR);
  // Still outside texting hours (a short window): somewhere in the first 3 hours after it opens
  if (!(await isTextingTime(due))) due = new Date((await nextTextingTime(due)).getTime() + Math.random() * 3 * HOUR);
  await prisma.order.update({ where: { id: orderId }, data: { reviewDueAt: due } });
}

/** Background job: send review requests that are due, a couple a minute. */
export async function sendDueReviewRequests() {
  const due = await prisma.order.findMany({
    where: { reviewDueAt: { lte: new Date() } },
    select: { id: true, status: true },
    orderBy: { reviewDueAt: "asc" },
    take: 2,
  });
  for (const o of due) {
    await prisma.order.update({ where: { id: o.id }, data: { reviewDueAt: null } });
    // Changed after being marked picked up (e.g. refunded): no request
    if (o.status === "PICKED_UP") await maybeRequestReview(o.id).catch((e) => console.error("Review request failed", e));
  }
}

type Channels = { email: string | null; text: string | null; via: "email" | "text" | "both" };

/**
 * How to reach them: the way they chose for alerts (text, email or both),
 * using the email or number they signed up with when the order has none. No
 * choice made: email, or a text if a phone is all we have. Never a text after
 * STOP (email instead). null = no way.
 */
async function channels(email: string, phone: string): Promise<Channels | null> {
  const subs = (await prisma.subscriber.findMany({ where: { OR: [...(email ? [{ email }] : []), { phone: { not: null } }] } })).filter(
    (s) => (!!email && s.email === email) || (!!phone && phoneKey(s.phone) === phone)
  );
  const chose = subs.map((s) => s.dropVia || (s.standAlerts ? s.standVia : null)).filter(Boolean);
  const toEmail = email || subs.find((s) => s.email)?.email || "";
  const number = phone || subs.map((s) => phoneKey(s.phone)).find(Boolean) || "";
  const toPhone = number && !(await isOptedOut(number)) ? number : "";
  const wantsText = chose.some((v) => v === "text" || v === "both");
  const wantsEmail = chose.some((v) => v === "email" || v === "both");

  let text = wantsText && !!toPhone;
  let mail = wantsEmail && !!toEmail;
  // No choice, or the way they chose can't be used
  if (!text && !mail) {
    mail = !!toEmail;
    text = !mail && !!toPhone;
  }
  if (mail && (await prisma.reviewOptOut.findUnique({ where: { email: toEmail } }))) return null;
  if (!mail && !text) return null;
  return { email: mail ? toEmail : null, text: text ? toPhone : null, via: mail && text ? "both" : mail ? "email" : "text" };
}

/** The review link by email (n8n) and/or text (waits for texting hours). */
async function sendReviewLink({
  token,
  how,
  name,
  products,
  percent,
}: {
  token: string;
  how: Channels;
  name: string | null;
  products: string[];
  percent: number; // thank-you discount to offer (0 = none)
}) {
  const appUrl = await getSetting("APP_URL", process.env.NEXT_PUBLIC_APP_URL || "");
  const reviewUrl = `${appUrl}/review?token=${token}`;
  if (how.email) {
    await fireNotification("review.requested", {
      customerEmail: how.email,
      customerName: name,
      products,
      reviewUrl,
      // "Don't ask me for reviews" link at the bottom of the email
      optOutUrl: `${appUrl}/review/stop?token=${token}`,
      // Offered only on their first review
      rewardPercent: percent,
    });
  }
  if (how.text) {
    const site = await getSiteSettings();
    const shop = isOn(site.SITE_NAME_IN_NOTIFICATIONS) ? site.SITE_NAME : "";
    // "your Biscoff Cookie", but "The Sunday Roll" as is
    const what = products.length !== 1 ? "your order" : /^the\s/i.test(products[0]) ? products[0] : `your ${products[0]}`;
    // In the owner's wording (Admin → Site → Text & buttons → Texts to customers)
    const body = textFor(site)("sms.reviewRequest", {
      name: name?.trim().split(/\s+/)[0] || "there",
      item: what,
      link: reviewUrl,
      reward: percent ? `Your first review gets ${percent}% off your next order.` : "",
    });
    const smsMessage = `${shop ? `${shop}: ` : ""}${body.replace(/\s+/g, " ").trim()} Reply STOP to opt out.`;
    // Waits for texting hours, like other texts that aren't about an order
    await sendMarketing("broadcast", { smsMessage, texts: [{ phone: how.text }], emails: [] }, { body: smsMessage, phones: [how.text] });
  }
}

/**
 * Admin → Customers → "Ask for a review": for someone with no order here (e.g.
 * a Hotplate customer). Their link isn't tied to an order. "Don't ask me" and
 * STOP still count, and someone who already left a review isn't asked again.
 */
export async function requestReviewFromCustomer(input: { name?: string | null; email?: string | null; phone?: string | null }): Promise<ReviewRequestResult> {
  const email = (input.email ?? "").trim().toLowerCase();
  const phone = phoneKey(input.phone);
  if (!email && !phone) return { sent: false, reason: "No email or phone for this customer" };
  if (email && (await prisma.reviewOptOut.findUnique({ where: { email } }))) {
    return { sent: false, reason: "They asked not to get review requests" };
  }
  if (await alreadyReviewed(await whoIs(email, phone))) return { sent: false, reason: "They've already left a review" };
  const how = await channels(email, phone);
  if (!how) return { sent: false, reason: "They opted out (STOP, or don't ask for reviews)" };
  const { percent } = await reviewSettings();
  const token = crypto.randomBytes(18).toString("base64url");
  await prisma.reviewInvite.create({
    data: { token, name: input.name?.trim() || null, email: email || null, phone: phone || null, via: how.via },
  });
  await sendReviewLink({ token, how, name: input.name?.trim() || null, products: [], percent: email ? percent : 0 });
  return { sent: true, via: how.via };
}
