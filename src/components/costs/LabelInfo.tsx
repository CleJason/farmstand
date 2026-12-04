"use client";

import { useState } from "react";
import { ALLERGENS } from "@/lib/label-info";
import { buttonClass, fieldClass, type IngredientRow, type TabProps } from "@/components/costs/shared";

/**
 * What a label needs to know about an ingredient, from its package: brand,
 * what's in it, allergens. Kept on the ingredient, so it's filled in once and
 * every recipe using it has it.
 */
export default function LabelInfo({ ing, save }: { ing: IngredientRow; save: TabProps["save"] }) {
  const [open, setOpen] = useState(false);
  const done = ing.isPackaging || ing.labelChecked;
  return (
    <div className="text-left">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={`text-[11px] hover:underline ${done ? "text-stone-500" : "text-amber-700"}`}
      >
        {ing.isPackaging ? "Packaging" : ing.labelChecked ? `Label info ✓${ing.brand ? ` ${ing.brand}` : ""}` : "Add label info"} {open ? "▴" : "▾"}
      </button>
      {open && <Form key={ing.id} ing={ing} save={save} onDone={() => setOpen(false)} />}
    </div>
  );
}

function Form({ ing, save, onDone }: { ing: IngredientRow; save: TabProps["save"]; onDone: () => void }) {
  const [packaging, setPackaging] = useState(ing.isPackaging);
  const [brand, setBrand] = useState(ing.brand ?? "");
  const [contents, setContents] = useState(ing.labelContents ?? "");
  const [allergens, setAllergens] = useState<string[]>(ing.allergens);
  const [other, setOther] = useState(ing.allergenNote ?? "");
  const [piece, setPiece] = useState(ing.gramsPerPiece ? String(ing.gramsPerPiece) : "");
  const [checked, setChecked] = useState(ing.labelChecked);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setBusy(true);
    setError("");
    const { error: err } = await save("/api/costs/ingredients", "PUT", {
      id: ing.id,
      label: {
        isPackaging: packaging,
        brand,
        labelContents: contents,
        allergens,
        allergenNote: other,
        gramsPerPiece: piece,
        labelChecked: checked,
      },
    });
    setBusy(false);
    if (err) return setError(err);
    onDone();
  };

  return (
    <div className="mt-1 w-72 max-w-full whitespace-normal rounded-lg border border-stone-200 bg-stone-50 p-3 space-y-2 text-xs text-stone-700">
      <p className="text-[11px] text-stone-500">For {ing.name} in every recipe. Copy it from the package.</p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={packaging} onChange={(e) => setPackaging(e.target.checked)} className="accent-amber-600" />
        This is packaging, not food (left off labels)
      </label>
      {!packaging && (
        <>
          <label className="block">
            <span className="block font-medium mb-1">Brand</span>
            <input value={brand} maxLength={120} onChange={(e) => setBrand(e.target.value)} className={fieldClass} />
          </label>
          <label className="block">
            <span className="block font-medium mb-1">Its ingredients, as printed on the package</span>
            <textarea
              rows={4}
              maxLength={3000}
              value={contents}
              onChange={(e) => setContents(e.target.value)}
              placeholder="e.g. pasteurized cream, salt"
              className={fieldClass}
            />
            <span className="block text-[11px] text-stone-500">Leave empty for single foods like sugar.</span>
          </label>
          {ing.baseUnit === "pc" && (
            <label className="block">
              <span className="block font-medium mb-1">Grams in one piece (without shell or wrapper)</span>
              <input type="number" min={0} step="any" value={piece} onChange={(e) => setPiece(e.target.value)} className={fieldClass} />
            </label>
          )}
          <fieldset>
            <legend className="font-medium mb-1">Contains</legend>
            <div className="grid grid-cols-2 gap-1">
              {ALLERGENS.map((a) => (
                <label key={a} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={allergens.includes(a)}
                    onChange={(e) => setAllergens(e.target.checked ? [...allergens, a] : allergens.filter((x) => x !== a))}
                    className="accent-amber-600"
                  />
                  {a}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className="block font-medium mb-1">Which nut or fish, and any &quot;may contain&quot;</span>
            <input
              value={other}
              maxLength={300}
              onChange={(e) => setOther(e.target.value)}
              placeholder="e.g. pecans; may contain peanuts"
              className={fieldClass}
            />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="accent-amber-600" />
            I checked this against the package
          </label>
        </>
      )}
      {error && <p className="text-red-600">{error}</p>}
      <button type="button" onClick={submit} disabled={busy} className={buttonClass}>
        {busy ? "Saving…" : "Save label info"}
      </button>
    </div>
  );
}
