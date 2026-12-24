"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { formatPrice } from "@/lib/utils";
import { chosenTotal, type AddOn } from "@/lib/addons";
import { useText } from "@/components/SiteProvider";

/**
 * A product's extras (e.g. "Extra icing +$1.00"): a checkbox, or a count when
 * more than one may be added per item. `chosen` lists a name once per one
 * added. Used for products and boxes.
 */
export function AddOnChecklist({
  addOns,
  chosen,
  onChange,
}: {
  addOns: AddOn[];
  chosen: string[];
  onChange: (names: string[]) => void;
}) {
  const text = useText();
  if (addOns.length === 0) return null;
  const groups = [...new Set(addOns.map((a) => a.group).filter(Boolean))] as string[];
  const loose = addOns.filter((a) => !a.group);
  /** Pick one of a group (or none, the regular): its others are dropped. */
  const pick = (group: string, name: string | null) => {
    const others = addOns.filter((a) => a.group === group).map((a) => a.name);
    onChange([...chosen.filter((n) => !others.includes(n)), ...(name ? [name] : [])]);
  };
  return (
    <div className="space-y-1">
      {groups.map((g) => {
        const options = addOns.filter((a) => a.group === g);
        const current = options.find((a) => chosen.includes(a.name));
        return (
          <fieldset key={g} className="pb-1">
            <legend className="text-xs font-bold text-[#2D1E18] mb-0.5">{g}</legend>
            <label className="flex items-center gap-2 py-1.5 text-sm text-[#2D1E18] cursor-pointer">
              <input type="radio" checked={!current} onChange={() => pick(g, null)} className="h-4 w-4 accent-amber-600" />
              {text("addon.regular", { group: g.toLowerCase() })}
            </label>
            {options.map((a) => {
              const max = a.max ?? 1;
              const have = chosen.filter((n) => n === a.name).length;
              return (
                <div key={a.name} className="flex items-center justify-between gap-3 py-1.5 text-sm text-[#2D1E18]">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="radio" checked={have > 0} onChange={() => pick(g, a.name)} className="h-4 w-4 accent-amber-600" />
                    {a.name}
                    <span className="text-[#735D54]">{a.price > 0 ? `+${formatPrice(a.price)}${max > 1 ? " each" : ""}` : text("addon.free")}</span>
                  </label>
                  {have > 0 && max > 1 && (
                    <span className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Fewer ${a.name}`}
                        disabled={have <= 1}
                        onClick={() => onChange([...chosen.filter((n) => n !== a.name), ...Array(have - 1).fill(a.name)])}
                        className="w-7 h-7 rounded-lg border border-stone-200 font-bold disabled:opacity-30"
                      >
                        -
                      </button>
                      <span className="w-5 text-center font-bold">{have}</span>
                      <button
                        type="button"
                        aria-label={`More ${a.name}`}
                        disabled={have >= max}
                        onClick={() => onChange([...chosen, a.name])}
                        className="w-7 h-7 rounded-lg bg-amber-600 text-white font-bold disabled:opacity-30"
                      >
                        +
                      </button>
                    </span>
                  )}
                </div>
              );
            })}
          </fieldset>
        );
      })}
      {loose.length > 0 && <p className="text-xs font-bold text-[#2D1E18]">{text("addon.title")}</p>}
      {loose.map((a) => {
        const max = a.max ?? 1;
        const have = chosen.filter((n) => n === a.name).length;
        const set = (n: number) => onChange([...chosen.filter((x) => x !== a.name), ...Array(n).fill(a.name)]);
        if (max > 1) {
          return (
            <div key={a.name} className="flex items-center justify-between gap-3 py-1.5 text-sm text-[#2D1E18]">
              <span>
                {a.name}{" "}
                <span className="text-[#735D54]">{a.price > 0 ? `+${formatPrice(a.price)} each` : text("addon.free")}</span>
              </span>
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`Fewer ${a.name}`}
                  disabled={have === 0}
                  onClick={() => set(have - 1)}
                  className="w-7 h-7 rounded-lg border border-stone-200 font-bold disabled:opacity-30"
                >
                  -
                </button>
                <span className="w-5 text-center font-bold">{have}</span>
                <button
                  type="button"
                  aria-label={`More ${a.name}`}
                  disabled={have >= max}
                  onClick={() => set(have + 1)}
                  className="w-7 h-7 rounded-lg bg-amber-600 text-white font-bold disabled:opacity-30"
                >
                  +
                </button>
              </span>
            </div>
          );
        }
        return (
        <label key={a.name} className="flex items-center justify-between gap-3 py-1.5 text-sm text-[#2D1E18] cursor-pointer">
          <span className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={chosen.includes(a.name)}
              onChange={(e) => onChange(e.target.checked ? [...chosen.filter((n) => n !== a.name), a.name] : chosen.filter((n) => n !== a.name))}
              className="h-4 w-4 accent-amber-600"
            />
            {a.name}
          </span>
          <span className="text-[#735D54]">{a.price > 0 ? `+${formatPrice(a.price)}` : text("addon.free")}</span>
        </label>
        );
      })}
    </div>
  );
}

/** Bottom sheet to add a product that has extras: pick add-ons and how many. */
export default function AddOnPicker({
  name,
  price,
  addOns,
  maxQty,
  onAdd,
  onClose,
}: {
  name: string;
  price: number;
  addOns: AddOn[];
  maxQty: number | null;
  onAdd: (quantity: number, addOnNames: string[]) => void;
  onClose: () => void;
}) {
  const text = useText();
  const [chosen, setChosen] = useState<string[]>([]);
  const [qty, setQty] = useState(1);
  const each = price + chosenTotal(addOns, chosen);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div role="dialog" aria-label={name} className="relative bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-bold text-lg text-[#2D1E18]">{name}</h2>
            <p className="text-sm text-[#735D54]">{text("addon.each", { price: formatPrice(price) })}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1 text-stone-400 hover:text-stone-800">
            <X size={20} />
          </button>
        </div>
        <AddOnChecklist addOns={addOns} chosen={chosen} onChange={setChosen} />
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-[#2D1E18]">{text("addon.howMany")}</span>
          <div className="flex items-center gap-2">
            <button onClick={() => setQty((q) => Math.max(1, q - 1))} className="w-8 h-8 rounded-lg border border-stone-200 font-bold">
              -
            </button>
            <span className="w-6 text-center font-bold text-sm">{qty}</span>
            <button
              disabled={maxQty !== null && qty >= maxQty}
              onClick={() => setQty((q) => q + 1)}
              className="w-8 h-8 rounded-lg bg-amber-600 text-white font-bold disabled:opacity-30"
            >
              +
            </button>
          </div>
        </div>
        <button
          disabled={maxQty !== null && maxQty < 1}
          onClick={() => onAdd(qty, chosen)}
          className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold py-3 rounded-xl text-sm disabled:opacity-50"
        >
          {text("box.add", { price: formatPrice(each * qty) })}
        </button>
      </div>
    </div>
  );
}
