import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { abandonCardCheckout } from "@/lib/stripe-paid";

/**
 * The customer closed the card payment window without paying (e.g. to change
 * their cart): drop that unpaid checkout so it doesn't linger as a second
 * order. Proven by the checkout's client secret, which only their browser has.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { clientSecret } = await req.json().catch(() => ({}));
  const order = await prisma.order.findUnique({ where: { id }, select: { stripeClientSecret: true } });
  if (!order?.stripeClientSecret || !clientSecret || order.stripeClientSecret !== String(clientSecret)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ removed: await abandonCardCheckout(id) });
}