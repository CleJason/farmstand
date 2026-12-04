/** The major allergens US food labels must declare. */
export const ALLERGENS = ["Milk", "Egg", "Wheat", "Soy", "Peanut", "Tree nuts", "Sesame", "Fish", "Shellfish"] as const;

const clean = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;

/** An ingredient's label fields from the form. Throws nothing; bad values become empty. */
export function cleanLabel(input: unknown) {
  const d = (input ?? {}) as Record<string, unknown>;
  const piece = Number(d.gramsPerPiece);
  const asked = Array.isArray(d.allergens) ? d.allergens.map(String) : [];
  return {
    isPackaging: d.isPackaging === true,
    brand: clean(d.brand, 120),
    labelContents: clean(d.labelContents, 3000),
    allergens: ALLERGENS.filter((a) => asked.includes(a)) as string[],
    allergenNote: clean(d.allergenNote, 300),
    gramsPerPiece: Number.isFinite(piece) && piece > 0 ? piece : null,
    labelChecked: d.labelChecked === true,
  };
}
