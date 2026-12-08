"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { formatPrice } from "@/lib/utils";
import CheckoutModal from "@/components/CheckoutModal";
import { forget, loadSaved, type OpenCheckout, save } from "@/lib/saved-cart";
import ContactDetailsModal, { type ContactDetails } from "@/components/ContactDetailsModal";
import { useSite, useText, useViewer } from "@/components/SiteProvider";
import DiscountInput, { type AppliedDiscount } from "@/components/DiscountInput";
import GiftCardInput, { type AppliedGift } from "@/components/GiftCardInput";
import LegalFooter from "@/components/LegalFooter";
import SpamHint from "@/components/SpamHint";
import { StoreHeader } from "@/components/StoreChrome";
import StandHours from "@/components/StandHours";
import StandAlertsSignup from "@/components/StandAlertsSignup";

const CART_KEY = "fs-cart:walkup";
const CHECKOUT_KEY = "fs-checkout:walkup";

interface FarmstandItem {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  imagePosition: string | null;
  available: boolean;
  quantityAvailable: number;
  quantitySold: number;
}

/**
 * The walk-up (honor box) page customers reach from the QR code at the stand.
 * Served at /farmstand and at the owner's chosen address (Admin → Site).
 */
export default function WalkUpShop() {
  const site = useSite();
  const text = useText();
  const viewer = useViewer();
  const [discount, setDiscount] = useState<AppliedDiscount>(null);
  const [gift, setGift] = useState<AppliedGift>(null);
  const [items, setItems] = useState<FarmstandItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cart, setCart] = useState<{ [id: string]: number }>({});
  // Optional receipt details: asked in the first checkout step
  const [details, setDetails] = useState<ContactDetails>({
    name: "",
    email: viewer?.email ?? "",
    phone: "",
    notes: "",
  });
  const [showDetails, setShowDetails] = useState(false);
  const [standOptIn, setStandOptIn] = useState(false); // "text me when it's open" at checkout
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"STRIPE" | "PAYPAL" | "VENMO">("STRIPE");

  const [paymentSettings, setPaymentSettings] = useState<{
    hasStripe: boolean;
    stripePublishableKey: string;
    paypalUsername: string;
    venmoUsername: string;
  }>({
    hasStripe: false,
    stripePublishableKey: "",
    paypalUsername: "",
    venmoUsername: "",
  });

  const [activeOrder, setActiveOrder] = useState<{
    orderId: string;
    clientSecret: string | null;
    total: number;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    if (!restored) return;
    if (completed) forget(CART_KEY, CHECKOUT_KEY);
    else save(CART_KEY, Object.keys(cart).length ? cart : null);
  }, [restored, completed, cart]);

  useEffect(() => {
    async function loadData() {
      try {
        const [itemsRes, settingsRes] = await Promise.all([
          fetch("/api/farmstand"),
          fetch("/api/settings/public"),
        ]);
        const itemsData = await itemsRes.json();
        const settingsData = await settingsRes.json();

        const available: FarmstandItem[] = itemsData.filter((i: FarmstandItem) => i.available);
        setItems(available);
        // Cart kept on this device: refresh or back button doesn't empty it
        const saved = loadSaved<{ [id: string]: number }>(CART_KEY);
        if (saved) {
          const ids = new Set(available.map((i) => i.id));
          setCart(Object.fromEntries(Object.entries(saved).filter(([id, q]) => ids.has(id) && Number(q) > 0)));
        }
        setRestored(true);
        setPaymentSettings(settingsData);
        if (!settingsData.hasStripe) {
          if (settingsData.venmoUsername) setPaymentMethod("VENMO");
          else if (settingsData.paypalUsername) setPaymentMethod("PAYPAL");
        }
      } catch (err) {
        console.error("Failed to load kiosk items", err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const updateQuantity = (id: string, delta: number) => {
    setCart((prev) => {
      const current = prev[id] || 0;
      const next = Math.max(0, current + delta);
      const item = items.find((i) => i.id === id);
      const remaining = (item?.quantityAvailable || 0) - (item?.quantitySold || 0);
      if (next > remaining) return prev;
      if (next === 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  };

  const cartTotal = Object.entries(cart).reduce((sum, [id, qty]) => {
    const item = items.find((i) => i.id === id);
    return sum + (item ? item.price * qty : 0);
  }, 0);

  const totalItemsCount = Object.values(cart).reduce((a, b) => a + b, 0);

  const placeOrder = async () => {
    if (cartTotal === 0) return;
    setDetailsError(null);
    setSubmitting(true);
    try {
      const orderItems = Object.entries(cart).map(([id, quantity]) => {
        const item = items.find((i) => i.id === id)!;
        return {
          farmstandItemId: id,
          quantity,
          price: item.price,
        };
      });

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "FARMSTAND",
          items: orderItems,
          discountCode: discount?.code ?? null,
          giftCode: gift?.code ?? null,
          paymentMethod,
          guestName: details.name.trim() || null,
          guestEmail: details.email.trim() || null,
          guestPhone: details.phone || null,
          // Their unpaid card checkout from before: updated and reused instead of a new one
          resume: loadSaved<OpenCheckout>(CHECKOUT_KEY),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create order");
      setShowDetails(false);
      save(CHECKOUT_KEY, data.clientSecret ? { orderId: data.orderId, clientSecret: data.clientSecret } : null);
      if (standOptIn && (details.phone || details.email)) {
        fetch("/api/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // Text if they gave a phone at checkout, otherwise email
          body: JSON.stringify({
            list: "stand",
            via: details.phone ? "text" : "email",
            phone: details.phone || undefined,
            email: details.email || undefined,
          }),
        }).catch(() => {});
      }

      // Fully paid by gift card: nothing more to pay
      if (data.status === "PAID") {
        setCompleted(true);
        return;
      }

      setActiveOrder({
        orderId: data.orderId,
        clientSecret: data.clientSecret,
        total: data.total,
      });
    } catch (e) {
      setDetailsError((e instanceof Error && e.message) || "Checkout failed");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF6F0]">
        <div className="text-[#8A756C] font-semibold text-sm">{text("stand.loading")}</div>
      </div>
    );
  }

  if (completed) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6 text-center">
        <div className="max-w-md bg-white p-8 rounded-2xl shadow-sm border border-stone-200 space-y-4">
          <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto text-3xl font-bold">
            ✓
          </div>
          <h1 className="text-2xl font-black text-[#2D1E18]">{text("stand.doneTitle", { shop: site.SITE_NAME })}</h1>
          <p className="text-sm text-[#735D54] leading-relaxed">
            {text("stand.doneText")}
            {details.email && ` ${text("stand.receipt")}`}
          </p>
          {details.email && <SpamHint />}
          <button
            onClick={() => {
              setCart({});
              setActiveOrder(null);
              setCompleted(false);
            }}
            className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold py-3 rounded-xl transition duration-150 shadow-sm"
          >
            {text("stand.again")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#2D1E18] pb-40">
      {/* Site menu (logo home, gift card, sign in / admin) so this page isn't a dead end */}
      <StoreHeader />
      {/* Header */}
      <header className="bg-white border-b border-stone-200 px-4 py-4 text-center shadow-xs">
        <div className="max-w-xl mx-auto text-left mb-2">
          <Link href="/" className="text-xs text-[#8A756C] hover:text-amber-600 font-medium">
            {text("stand.back")}
          </Link>
        </div>
        <span className="text-xs font-bold text-amber-600 uppercase tracking-widest">
          {site.SITE_NAME}
        </span>
        <h1 className="text-2xl font-black tracking-tight text-[#2D1E18] mt-0.5">
          {site.SITE_FARMSTAND_HEADING}
        </h1>
        <p className="text-xs text-[#735D54] mt-0.5">
          {site.SITE_FARMSTAND_BLURB}
        </p>
        {/* While loading, or with items out on the porch, no "not open" note */}
        <StandHours hideIfNone={loading || items.length > 0} />
      </header>

      {/* Item List */}
      <main className="max-w-xl mx-auto p-4 space-y-4 pt-6">
        {/* People paying ahead and someone else taking it: nothing is held for anyone */}
        {items.length > 0 && text("stand.payNote") && (
          <p className="text-sm text-[#5C4033] bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 whitespace-pre-line">
            {text("stand.payNote")}
          </p>
        )}
        {items.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 border border-stone-200 text-center space-y-2">
            <div className="text-3xl">🛍️</div>
            <p className="text-stone-600 font-semibold">{text("stand.empty")}</p>
            <p className="text-xs text-stone-400 whitespace-pre-line">{text("stand.emptyHint")}</p>
          </div>
        ) : (
          items.map((item) => {
            const qty = cart[item.id] || 0;
            const remaining = item.quantityAvailable - item.quantitySold;
            const isSoldOut = remaining <= 0;

            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl p-4 shadow-sm border border-stone-200 flex gap-4 items-center hover:border-[#E8DFD5] transition duration-150"
              >
                {item.imageUrl ? (
                  <div className="relative w-20 h-20 rounded-xl overflow-hidden shrink-0 bg-[#FAF6F0]">
                    <Image
                      src={item.imageUrl}
                      alt={item.name}
                      fill
                      className="object-cover"
                      style={{ objectPosition: item.imagePosition || undefined }}
                    />
                  </div>
                ) : (
                  <div className="w-20 h-20 rounded-xl bg-[#FAF6F0] text-amber-600 flex items-center justify-center shrink-0 font-bold text-2xl border border-[#E8DFD5]">
                    🛍️
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <h3 className="font-bold text-[#2D1E18] text-base truncate">
                    {item.name}
                  </h3>
                  {item.description && (
                    <p className="text-xs text-[#735D54] line-clamp-2 mt-0.5 leading-relaxed">
                      {item.description}
                    </p>
                  )}
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="font-extrabold text-amber-600 text-sm">
                      {formatPrice(item.price)}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        isSoldOut
                          ? "bg-red-50 text-red-600 border border-red-100"
                          : "bg-[#FAF6F0] text-[#735D54] border border-[#E8DFD5]"
                      }`}
                    >
                      {isSoldOut ? text("stand.soldOut") : text("stand.available", { count: remaining })}
                    </span>
                  </div>
                </div>

                {/* Stepper */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    disabled={qty === 0 || isSoldOut}
                    onClick={() => updateQuantity(item.id, -1)}
                    className="w-8 h-8 rounded-lg border border-stone-200 font-bold text-[#2D1E18] disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center hover:bg-stone-50 transition"
                  >
                    -
                  </button>
                  <span className="w-6 text-center font-bold text-sm text-[#2D1E18]">
                    {qty}
                  </span>
                  <button
                    disabled={qty >= remaining || isSoldOut}
                    onClick={() => updateQuantity(item.id, 1)}
                    className="w-8 h-8 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition shadow-xs"
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })
        )}
      </main>

      <StandAlertsSignup />
      <LegalFooter />

      {/* Floating Bottom Drawer: payment method, codes, then checkout (details come next) */}
      {totalItemsCount > 0 && (
        <div className="fixed bottom-0 inset-x-0 bg-white border-t border-stone-200 p-4 shadow-xl z-40 max-w-xl mx-auto rounded-t-2xl">
          <div className="space-y-3">
            {/* Payment Method Selector */}
            <div className="flex gap-2">
              {paymentSettings.hasStripe && (
                <button
                  type="button"
                  onClick={() => setPaymentMethod("STRIPE")}
                  className={`flex-1 py-2 text-xs font-bold rounded-xl border transition ${
                    paymentMethod === "STRIPE"
                      ? "bg-amber-600 text-white border-amber-600"
                      : "bg-[#FAF6F0] text-[#735D54] border-[#E8DFD5]"
                  }`}
                >
                  {text("pay.card")}
                </button>
              )}
              {paymentSettings.venmoUsername && (
                <button
                  type="button"
                  onClick={() => setPaymentMethod("VENMO")}
                  className={`flex-1 py-2 text-xs font-bold rounded-xl border transition ${
                    paymentMethod === "VENMO"
                      ? "bg-[#008CFF] text-white border-[#008CFF]"
                      : "bg-[#FAF6F0] text-[#735D54] border-[#E8DFD5]"
                  }`}
                >
                  {text("pay.venmo")}
                </button>
              )}
              {paymentSettings.paypalUsername && (
                <button
                  type="button"
                  onClick={() => setPaymentMethod("PAYPAL")}
                  className={`flex-1 py-2 text-xs font-bold rounded-xl border transition ${
                    paymentMethod === "PAYPAL"
                      ? "bg-[#0070BA] text-white border-[#0070BA]"
                      : "bg-[#FAF6F0] text-[#735D54] border-[#E8DFD5]"
                  }`}
                >
                  {text("pay.paypal")}
                </button>
              )}
            </div>

            <DiscountInput
              type="FARMSTAND"
              subtotal={cartTotal}
              email={details.email}
              onEmail={(email) => setDetails((d) => ({ ...d, email }))}
              onChange={setDiscount}
            />
            <GiftCardInput amountDue={cartTotal - (discount?.discount ?? 0)} onChange={setGift} />

            <p className="text-[10px] text-stone-400 leading-snug">
              {text("stand.agree")}{" "}
              <Link href="/terms" className="underline">{text("footer.terms")}</Link> &amp;{" "}
              <Link href="/privacy" className="underline">{text("footer.privacy")}</Link>.
            </p>

            {/* Action Button */}
            <button
              onClick={() => {
                setDetailsError(null);
                setShowDetails(true);
              }}
              disabled={submitting}
              className="w-full bg-amber-600 hover:bg-amber-700 text-white font-black py-3.5 rounded-xl shadow-sm transition flex items-center justify-between px-6 disabled:opacity-50"
            >
              <span>{text("stand.pay", { count: totalItemsCount })}</span>
              <span>{formatPrice(cartTotal - (discount?.discount ?? 0) - (gift?.amount ?? 0))} →</span>
            </button>
          </div>
        </div>
      )}

      {/* Checkout step 1: optional name / email / phone for the receipt */}
      {showDetails && (
        <ContactDetailsModal
          details={details}
          onChange={setDetails}
          required={false}
          showNotes={false}
          submitting={submitting}
          error={detailsError}
          onSubmit={placeOrder}
          onClose={() => setShowDetails(false)}
          extra={
            <label className="flex items-center gap-2 text-sm text-[#2D1E18]">
              <input
                type="checkbox"
                checked={standOptIn}
                onChange={(e) => setStandOptIn(e.target.checked)}
                className="h-4 w-4 accent-amber-600"
              />
              {text("checkout.standOptIn", { stand: site.SITE_FARMSTAND_HEADING })}
            </label>
          }
        />
      )}

      {/* Checkout step 2: payment */}
      {activeOrder && (
        <CheckoutModal
          orderId={activeOrder.orderId}
          clientSecret={activeOrder.clientSecret}
          stripePublishableKey={paymentSettings.stripePublishableKey}
          paymentMethod={paymentMethod}
          total={activeOrder.total}
          paypalUsername={paymentSettings.paypalUsername}
          venmoUsername={paymentSettings.venmoUsername}
          onSuccess={() => {
            setCompleted(true);
            setActiveOrder(null);
          }}
          onClose={() => setActiveOrder(null)}
        />
      )}
    </div>
  );
}
