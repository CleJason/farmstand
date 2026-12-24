"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { formatPrice } from "@/lib/utils";
import { productBoxGroups } from "@/lib/box";
import ImageUpload from "@/components/ImageUpload";
import ImagePositioner from "@/components/ImagePositioner";
import ProductRecipes, { choiceName, choiceTagsFor, saveTags, tagsCost, tagsFor, useCostsData, type RecipeTag } from "@/components/costs/ProductRecipes";

interface Product {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  imagePosition: string | null;
  category: string | null;
  active: boolean;
  boxSize: number | null;
  boxOptions: string[];
  boxGroups?: unknown;
  addOns: { name: string; price: number; max?: number; group?: string }[];
}

// One section of a bundle, as typed
type SectionForm = { label: string; size: string; options: string; allSame: boolean };
const emptySection = (): SectionForm => ({ label: "", size: "", options: "", allSame: false });

export default function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [priceDollars, setPriceDollars] = useState("");
  const [category, setCategory] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imagePosition, setImagePosition] = useState<string | null>(null);
  const [isBox, setIsBox] = useState(false);
  const [boxSize, setBoxSize] = useState("");
  const [boxOptions, setBoxOptions] = useState("");
  // A box in sections (a bundle), as typed
  const [useSections, setUseSections] = useState(false);
  const [sections, setSections] = useState<SectionForm[]>([]);
  // Add-ons as typed: name + dollars
  const [addOns, setAddOns] = useState<{ name: string; price: string; max: string; group: string }[]>([]);
  // Costs: the recipes one of this product uses (saved with the product)
  const costs = useCostsData(showModal);
  const [tags, setTags] = useState<RecipeTag[] | null>(null);
  // A box's choices: the recipes each one uses, by choice name (only the ones changed)
  const [choiceTags, setChoiceTags] = useState<Record<string, RecipeTag[]>>({});
  const [openChoice, setOpenChoice] = useState<string | null>(null);
  // Add-ons' cost tags (Extra Icing → the icing recipe), by add-on name; shared by every product offering it
  const [addOnTags, setAddOnTags] = useState<Record<string, RecipeTag[]>>({});
  const [openAddOn, setOpenAddOn] = useState<number | null>(null);
  const [editingName, setEditingName] = useState<string | null>(null);

  const loadProducts = async () => {
    try {
      const res = await fetch("/api/products");
      if (!res.ok) { setProducts([]); return; }
      const data = await res.json();
      if (Array.isArray(data)) setProducts(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  const openNew = () => {
    setEditingId(null);
    setName("");
    setDescription("");
    setPriceDollars("");
    setCategory("");
    setImageUrl("");
    setImagePosition(null);
    setIsBox(false);
    setBoxSize("");
    setBoxOptions("");
    setUseSections(false);
    setSections([]);
    setAddOns([]);
    setTags(null);
    setChoiceTags({});
    setOpenChoice(null);
    setAddOnTags({});
    setOpenAddOn(null);
    setEditingName(null);
    setShowModal(true);
  };

  const openEdit = (product: Product) => {
    setEditingId(product.id);
    setName(product.name);
    setDescription(product.description ?? "");
    setPriceDollars((product.price / 100).toFixed(2));
    setCategory(product.category ?? "");
    setImageUrl(product.imageUrl ?? "");
    setImagePosition(product.imagePosition);
    setIsBox(!!product.boxSize);
    setBoxSize(product.boxSize ? String(product.boxSize) : "");
    setBoxOptions((product.boxOptions ?? []).join("\n"));
    const groups = productBoxGroups(product.boxGroups);
    setUseSections(groups.length > 0);
    setSections(groups.map((g) => ({ label: g.label, size: String(g.size), options: g.options.join("\n"), allSame: g.allSame })));
    setAddOns((product.addOns ?? []).map((a) => ({ name: a.name, price: (a.price / 100).toFixed(2), max: String(a.max ?? 1), group: a.group ?? "" })));
    setTags(null);
    setChoiceTags({});
    setOpenChoice(null);
    setAddOnTags({});
    setOpenAddOn(null);
    setEditingName(product.name);
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const options = boxOptions.split("\n").map((o) => o.trim()).filter(Boolean);
    const inSections = isBox && useSections;
    if (inSections) {
      if (sections.length === 0) return alert("Add at least one section");
      const seen = new Set<string>();
      for (const s of sections) {
        const size = Number(s.size);
        if (!Number.isInteger(size) || size < 1) return alert(`${s.label || "Each section"}: how many must be a whole number`);
        const list = s.options.split("\n").map((o) => o.trim().toLowerCase()).filter(Boolean);
        if (list.length === 0) return alert(`${s.label || "Each section"}: add at least one choice`);
        for (const o of list) {
          if (seen.has(o)) return alert(`"${o}" is in two sections. Give each choice its own name.`);
          seen.add(o);
        }
      }
      if (sections.reduce((sum, s) => sum + Number(s.size), 0) > 100) return alert("A box can hold up to 100 items");
    } else if (isBox) {
      const size = Number(boxSize);
      if (!Number.isInteger(size) || size < 1 || size > 100) {
        alert("Box size must be a whole number from 1 to 100");
        return;
      }
      if (options.length === 0) {
        alert("Add at least one option customers can choose for the box");
        return;
      }
    }
    const body = {
      name,
      description: description || null,
      price: Math.round(Number(priceDollars) * 100),
      category: category || null,
      imageUrl: imageUrl || null,
      imagePosition: imageUrl ? imagePosition : null,
      boxSize: isBox ? Number(boxSize) : null,
      boxOptions: isBox ? options : [],
      boxGroups: inSections ? sections : [],
      addOns: addOns
        .filter((a) => a.name.trim())
        .map((a) => ({ name: a.name.trim(), price: Math.round((Number(a.price) || 0) * 100), max: Math.min(10, Math.max(1, Math.round(Number(a.max) || 1))), group: a.group.trim() })),
    };
    try {
      const res = editingId
        ? await fetch(`/api/products/${editingId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        : await fetch("/api/products", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...body, active: true }),
          });
      if (!res.ok) throw new Error();
      // Recipe tags only when they were loaded and touched (or the name changed)
      if (tags !== null || (editingName && editingName !== name)) await saveTags(name, tags ?? tagsFor(costs, editingName ?? name), editingName);
      for (const [addOn, t] of Object.entries(addOnTags)) if (addOn.trim()) await saveTags(`+ ${addOn.trim()}`, t);
      // Box choices' own tags, under this box's name (moved along when it was renamed)
      const renamed = editingName && editingName !== name ? editingName : null;
      if (isBox) {
        for (const c of currentChoices()) {
          const t = choiceTags[c] ?? (renamed ? tagsFor(costs, choiceName(renamed, c)) : null);
          if (t) await saveTags(choiceName(name, c), t, renamed ? choiceName(renamed, c) : null);
        }
      }
      setShowModal(false);
      loadProducts();
    } catch {
      alert(editingId ? "Failed to save changes" : "Failed to create product");
    }
  };

  /** The box's choices as typed in the form. */
  const currentChoices = () => [
    ...new Set(
      (useSections ? sections.flatMap((s) => s.options.split("\n")) : boxOptions.split("\n")).map((o) => o.trim()).filter(Boolean)
    ),
  ];

  // Grouped by category (no category last), with a filter when there are several
  const [catFilter, setCatFilter] = useState("All");
  const [merging, setMerging] = useState<string | null>(null);
  const categories = [...new Set(products.map((p) => p.category?.trim() || "No category"))].sort((a, b) =>
    a === "No category" ? 1 : b === "No category" ? -1 : a.localeCompare(b)
  );
  const grouped = categories
    .filter((c) => catFilter === "All" || c === catFilter)
    .map((c) => [c, products.filter((p) => (p.category?.trim() || "No category") === c)] as const);

  /** A duplicate product: its drops and orders move to the kept one, then it's deleted. */
  const mergeInto = async (product: Product, intoId: string) => {
    setMerging(null);
    const into = products.find((x) => x.id === intoId);
    if (!into) return;
    if (!confirm(`Merge "${product.name}" into "${into.name}"?\n\nIts drops and orders move to "${into.name}" (order history and sales stay complete), then "${product.name}" is deleted. This can't be undone.`)) return;
    // Merging into a mix & match box: the moved orders had no choice; say which one they were
    let label = "";
    if (into.boxSize && into.boxOptions?.length) {
      const answer = prompt(
        `"${product.name}" orders had no choice picked. Which of ${into.name}'s choices were they?\n\n${into.boxOptions.join(", ")}\n\nType one, or leave blank to leave them without a choice.`,
        ""
      );
      if (answer === null) return;
      label = answer.trim();
    }
    const res = await fetch("/api/products/merge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: product.id, into: into.id, label }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) alert(d.error || "Couldn't merge them");
    else if (d.labeled) alert(`Merged. ${d.labeled} order line${d.labeled === 1 ? "" : "s"} marked "${label}".`);
    loadProducts();
  };

  const toggleActive = async (product: Product) => {
    try {
      await fetch(`/api/products/${product.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !product.active }),
      });
      loadProducts();
    } catch {
      alert("Failed to update product");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-stone-900">Products</h1>
          <p className="text-sm text-stone-500 mt-0.5">
            Your master catalog of products.
          </p>
        </div>
        <button
          onClick={openNew}
          className="bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5"
        >
          <span className="text-base leading-none">+</span>
          Add Product
        </button>
      </div>

      {loading ? (
        <div className="text-center py-16">
          <div className="inline-block w-5 h-5 border-2 border-stone-300 border-t-amber-600 rounded-full animate-spin" />
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white rounded-xl p-10 border border-stone-200 text-center">
          <p className="text-stone-500 font-medium">No products yet</p>
          <p className="text-xs text-stone-400 mt-1">
            Add your first product to get started.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {categories.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {["All", ...categories].map((c) => (
                <button
                  key={c}
                  onClick={() => setCatFilter(c)}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-full border ${
                    catFilter === c ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-600 border-stone-200 hover:border-stone-300"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
          {grouped.map(([cat, list]) => (
          <section key={cat} className="space-y-3">
          {categories.length > 1 && (
            <h2 className="text-sm font-semibold text-stone-700">
              {cat} <span className="text-stone-400 font-normal">· {list.length}</span>
            </h2>
          )}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {list.map((product) => (
            <div
              key={product.id}
              className={`bg-white rounded-xl border border-stone-200 overflow-hidden hover:shadow-sm transition-shadow ${
                !product.active ? "opacity-60" : ""
              }`}
            >
              {product.imageUrl ? (
                <div className="relative w-full aspect-square bg-stone-100">
                  <Image
                    src={product.imageUrl}
                    alt={product.name}
                    fill
                    className="object-cover"
                    style={{ objectPosition: product.imagePosition || undefined }}
                  />
                </div>
              ) : (
                <div className="w-full aspect-square bg-stone-50 flex items-center justify-center">
                  <span className="text-3xl">🛍️</span>
                </div>
              )}
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-stone-900 text-sm">
                      {product.name}
                    </h3>
                    {product.category && (
                      <span className="text-[11px] text-stone-400 font-medium">
                        {product.category}
                      </span>
                    )}
                  </div>
                  <span className="font-bold text-amber-600 text-sm whitespace-nowrap">
                    {formatPrice(product.price)}
                  </span>
                </div>
                {product.description && (
                  <p className="text-xs text-stone-500 mt-1.5 line-clamp-2">
                    {product.description}
                  </p>
                )}
                {product.boxSize && product.boxOptions?.length > 0 && (
                  <p className="text-[11px] text-amber-700 mt-1.5">
                    Box of {product.boxSize} · {product.boxOptions.length} choices
                  </p>
                )}
                {product.addOns?.length > 0 && (
                  <p className="text-[11px] text-amber-700 mt-0.5">
                    Add-ons: {product.addOns.map((a) => `${a.name} +${formatPrice(a.price)}${(a.max ?? 1) > 1 ? ` (up to ${a.max})` : ""}`).join(", ")}
                  </p>
                )}
                <div className="mt-3 pt-3 border-t border-stone-100 flex items-center justify-between">
                  <button
                    onClick={() => openEdit(product)}
                    className="text-xs font-medium px-2.5 py-1 rounded-md bg-stone-100 text-stone-700 hover:bg-stone-200 transition-colors"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => toggleActive(product)}
                    className={`text-xs font-medium px-2.5 py-1 rounded-md transition-colors ${
                      product.active
                        ? "bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
                        : "bg-stone-100 text-stone-500 hover:bg-stone-200"
                    }`}
                  >
                    {product.active ? "Active" : "Archived"}
                  </button>
                </div>
                {merging === product.id ? (
                  <select
                    autoFocus
                    defaultValue=""
                    onChange={(e) => mergeInto(product, e.target.value)}
                    onBlur={() => setMerging(null)}
                    className="mt-2 w-full text-xs px-2 py-1.5 border border-stone-200 rounded-lg bg-white"
                  >
                    <option value="">Merge into… (keeps that one)</option>
                    {products
                      .filter((x) => x.id !== product.id)
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name} · {formatPrice(x.price)}
                          {x.active ? "" : " (archived)"}
                        </option>
                      ))}
                  </select>
                ) : (
                  <button onClick={() => setMerging(product.id)} className="mt-2 text-[11px] text-stone-400 hover:text-stone-700">
                    Duplicate? Merge into another product
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
          </section>
          ))}
        </div>
      )}

      {/* Create Product Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            {/* Always-visible close button, so long forms don't need scrolling to Cancel */}
            <button
              type="button"
              onClick={() => setShowModal(false)}
              aria-label="Close"
              className="sticky top-0 float-right -mt-2 -mr-2 z-10 w-9 h-9 rounded-full bg-white shadow border border-stone-200 text-stone-500 hover:text-stone-900 text-lg leading-none"
            >
              ✕
            </button>
            <h2 className="text-lg font-bold text-stone-900 mb-4">
              {editingId ? "Edit Product" : "New Product"}
            </h2>
            {editingId && (
              <p className="text-xs text-stone-500 -mt-2 mb-4">
                A new price applies to future orders. Drops with their own price for this product keep it.
              </p>
            )}
            <form onSubmit={handleSave} className="space-y-4">
              <ImageUpload
                key={editingId ?? "new"}
                currentUrl={imageUrl || null}
                onUpload={(url) => {
                  setImageUrl(url);
                  setImagePosition(null);
                }}
              />
              {imageUrl && (
                <ImagePositioner url={imageUrl} position={imagePosition} onChange={setImagePosition} />
              )}

              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Jar of Honey"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full text-sm px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Description
                </label>
                <textarea
                  rows={8}
                  placeholder="What makes it special, ingredients, size..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full text-sm leading-relaxed px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 resize-y min-h-[160px]"
                />
                <span className="block text-[11px] text-stone-400 mt-1">
                  Line breaks show on the item&apos;s details. Drag the corner to make this box bigger.
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Price ($) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="12.00"
                    value={priceDollars}
                    onChange={(e) => setPriceDollars(e.target.value)}
                    className="w-full text-sm px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Produce, Baked Goods, Crafts"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full text-sm px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                  />
                </div>
              </div>

              {(
                <div className="rounded-lg border border-stone-200 p-3 space-y-2">
                  <div>
                    <span className="block text-sm font-medium text-stone-800">{isBox ? "Recipes used by the box itself" : "Recipes used"}</span>
                    <span className="block text-xs text-stone-500">
                      {isBox ? (
                        <>For costs: anything every box has no matter what&apos;s picked, like the box, packaging or a set extra. What&apos;s picked is costed from each choice below.</>
                      ) : (
                        <>
                          For costs: what goes into one, in each recipe&apos;s own units. E.g. a 4-pack uses 4 rolls from Cinnamon Rolls
                          plus 4 rolls&apos; worth of Frosting.
                        </>
                      )}
                    </span>
                  </div>
                  <ProductRecipes
                    data={costs}
                    tags={tags ?? tagsFor(costs, editingName ?? "")}
                    onChange={setTags}
                    priceDollars={isBox ? "" : priceDollars}
                  />
                </div>
              )}

              {isBox && (
                <div className="rounded-lg border border-stone-200 p-3 space-y-2">
                  <div>
                    <span className="block text-sm font-medium text-stone-800">Recipes for each choice</span>
                    <span className="block text-xs text-stone-500">
                      Tag each choice with what ONE of it uses in this box (e.g. 1 cookie from its recipe). Only what customers actually
                      pick is counted; the drop forecast averages the choices. These belong to this box, separate from a product with
                      the same name.
                    </span>
                  </div>
                  {(() => {
                    const choices = currentChoices();
                    if (!choices.length) return <p className="text-xs text-stone-400">Add the box&apos;s choices below first.</p>;
                    return (
                      <ul className="divide-y divide-stone-100">
                        {choices.map((c) => {
                          const t = choiceTags[c] ?? choiceTagsFor(costs, editingName ?? name, c);
                          const each = tagsCost(costs, t);
                          const open = openChoice === c;
                          return (
                            <li key={c} className="py-2">
                              <button type="button" onClick={() => setOpenChoice(open ? null : c)} className="w-full flex justify-between gap-3 text-sm text-left">
                                <span className="text-stone-800">{c}</span>
                                <span className={t.length ? "text-stone-600" : "text-amber-700"}>
                                  {t.length ? `$${each.toFixed(2)} each` : "tag recipes"} {open ? "▴" : "▾"}
                                </span>
                              </button>
                              {open && (
                                <div className="mt-2">
                                  <ProductRecipes
                                    data={costs}
                                    tags={t}
                                    onChange={(next) => setChoiceTags({ ...choiceTags, [c]: next })}
                                    priceDollars=""
                                  />
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    );
                  })()}
                </div>
              )}

              <div className="rounded-lg border border-stone-200 p-3 space-y-2">
                <div>
                  <span className="block text-sm font-medium text-stone-800">Add-ons</span>
                  <span className="block text-xs text-stone-500">
                    Extras like &quot;Extra icing&quot; or a free &quot;Light icing&quot;. The price is added per item. &quot;Up to&quot; is how many
                    of it a customer can add to each item (1 = a checkbox). Give add-ons the same &quot;Pick one&quot; name (e.g. Icing)
                    and customers choose one of them or the regular, e.g. Regular icing, Light icing or Extra icing.
                  </span>
                </div>
                {addOns.map((a, i) => (
                  <div key={i} className="space-y-1">
                  <div className="flex gap-2">
                    <input
                      value={a.name}
                      onChange={(e) => setAddOns(addOns.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                      placeholder="e.g. Extra icing"
                      className="flex-1 min-w-0 text-sm px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={a.price}
                      onChange={(e) => setAddOns(addOns.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))}
                      placeholder="$ 1.00"
                      className="w-24 text-sm px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                    <input
                      value={a.group}
                      maxLength={30}
                      onChange={(e) => setAddOns(addOns.map((x, j) => (j === i ? { ...x, group: e.target.value } : x)))}
                      placeholder="Pick one"
                      aria-label="Pick-one group, e.g. Icing"
                      title="Add-ons with the same name here are a pick-one, e.g. Icing"
                      className="w-24 text-sm px-2 py-2 border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                    <label className="flex items-center gap-1 text-xs text-stone-500 whitespace-nowrap">
                      up to
                      <input
                        type="number"
                        min="1"
                        max="10"
                        step="1"
                        value={a.max}
                        onChange={(e) => setAddOns(addOns.map((x, j) => (j === i ? { ...x, max: e.target.value } : x)))}
                        aria-label="How many per item"
                        className="w-14 text-sm px-2 py-2 border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                      />
                    </label>
                    <button
                      type="button"
                      aria-label="Remove add-on"
                      onClick={() => setAddOns(addOns.filter((_, j) => j !== i))}
                      className="px-2 text-stone-400 hover:text-red-600"
                    >
                      ×
                    </button>
                  </div>
                  {a.name.trim() && (() => {
                    const t = addOnTags[a.name.trim()] ?? tagsFor(costs, `+ ${a.name.trim()}`);
                    const open = openAddOn === i;
                    return (
                      <div className="pl-1">
                        <button type="button" onClick={() => setOpenAddOn(open ? null : i)} className="text-[11px] text-stone-500 hover:text-stone-800">
                          {t.length ? `Costs ${tagsCost(costs, t).toFixed(2)} to make` : "Cost to make: tag a recipe (e.g. Icing)"} {open ? "▴" : "▾"}
                        </button>
                        {open && (
                          <div className="mt-1">
                            <ProductRecipes
                              data={costs}
                              tags={t}
                              onChange={(next) => setAddOnTags({ ...addOnTags, [a.name.trim()]: next })}
                              priceDollars={a.price}
                            />
                            <p className="text-[11px] text-stone-500 mt-1">Shared by every product with a &quot;{a.name.trim()}&quot; add-on, and counts on past orders that had it too.</p>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setAddOns([...addOns, { name: "", price: "", max: "1", group: "" }])}
                  className="text-xs font-semibold text-amber-700 hover:underline"
                >
                  + Add an add-on
                </button>
              </div>

              <div className="rounded-lg border border-stone-200 p-3 space-y-3">
                <label className="flex items-start gap-2 text-sm text-stone-800">
                  <input
                    type="checkbox"
                    checked={isBox}
                    onChange={(e) => setIsBox(e.target.checked)}
                    className="mt-0.5 accent-amber-600"
                  />
                  <span>
                    <span className="font-medium">Mix &amp; match box</span>
                    <span className="block text-xs text-stone-500">
                      Customers choose what goes in it, e.g. a 6-cookie box or a bread flight.
                    </span>
                  </span>
                </label>
                {isBox && (
                  <label className="flex items-start gap-2 text-sm text-stone-800">
                    <input
                      type="checkbox"
                      checked={useSections}
                      onChange={(e) => {
                        setUseSections(e.target.checked);
                        if (e.target.checked && sections.length === 0) setSections([emptySection(), emptySection()]);
                      }}
                      className="mt-0.5 accent-amber-600"
                    />
                    <span>
                      <span className="font-medium">Bundle or this-or-that (sections)</span>
                      <span className="block text-xs text-stone-500">
                        e.g. 4 cinnamon rolls, all one flavor, plus 4 banana breads, any mix. For a simple this-or-that,
                        use one section with All one flavor checked. For a set box with no choosing, give each section one
                        choice.
                      </span>
                    </span>
                  </label>
                )}
                {isBox && useSections && (
                  <div className="space-y-3">
                    {sections.map((s, i) => {
                      const set = (patch: Partial<SectionForm>) =>
                        setSections((all) => all.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                      return (
                        <div key={i} className="rounded-lg bg-stone-50 p-3 space-y-2">
                          <div className="flex gap-2">
                            <input
                              placeholder="Section name, e.g. Cinnamon Rolls"
                              aria-label="Section name"
                              value={s.label}
                              onChange={(e) => set({ label: e.target.value })}
                              className="flex-1 min-w-0 text-sm px-3 py-2 border border-stone-200 rounded-lg bg-white"
                            />
                            <input
                              type="number"
                              min="1"
                              step="1"
                              placeholder="How many"
                              aria-label="How many in this section"
                              value={s.size}
                              onChange={(e) => set({ size: e.target.value })}
                              className="w-24 text-sm px-3 py-2 border border-stone-200 rounded-lg bg-white"
                            />
                          </div>
                          <textarea
                            rows={2}
                            placeholder={"Choices, one per line\nClassic\nPecan"}
                            aria-label="Choices, one per line"
                            value={s.options}
                            onChange={(e) => set({ options: e.target.value })}
                            className="w-full text-sm px-3 py-2 border border-stone-200 rounded-lg bg-white resize-y"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-2 text-xs text-stone-700">
                              <input
                                type="checkbox"
                                checked={s.allSame}
                                onChange={(e) => set({ allSame: e.target.checked })}
                                className="accent-amber-600"
                              />
                              All one flavor (otherwise any mix)
                            </label>
                            <button
                              type="button"
                              onClick={() => setSections((all) => all.filter((_, j) => j !== i))}
                              className="text-xs text-stone-400 hover:text-red-600"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setSections((all) => [...all, emptySection()])}
                      className="text-xs font-semibold text-amber-700 hover:underline"
                    >
                      + Add a section
                    </button>
                    <p className="text-[11px] text-stone-400">
                      The price above is for the whole bundle. Each choice needs its own name across sections.
                    </p>
                  </div>
                )}
                {isBox && !useSections && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-stone-600 mb-1">Items per box *</label>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        step="1"
                        placeholder="6"
                        value={boxSize}
                        onChange={(e) => setBoxSize(e.target.value)}
                        className="w-28 text-sm px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-stone-600 mb-1">
                        Choices (one per line) *
                      </label>
                      <textarea
                        rows={4}
                        placeholder={"Chocolate Chip\nSnickerdoodle\nOatmeal Raisin"}
                        value={boxOptions}
                        onChange={(e) => setBoxOptions(e.target.value)}
                        className="w-full text-sm px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 resize-y"
                      />
                      <p className="text-[11px] text-stone-400 mt-1">
                        Change these any week. The price above is for the whole box.
                      </p>
                    </div>
                  </>
                )}
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 border border-stone-200 py-2 rounded-lg font-medium text-sm text-stone-600 hover:bg-stone-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-amber-600 hover:bg-amber-700 text-white font-semibold py-2 rounded-lg text-sm transition-colors"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
