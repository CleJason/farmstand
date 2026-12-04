import { prisma } from "@/lib/prisma";
import { toBase } from "@/lib/costs";
import { choiceKey, linkKey } from "@/lib/costs-plan";

/**
 * What the recipe connection (MCP) can look up, for making labels. Read only:
 * recipes, ingredients and products. No costs, customers or orders.
 */
const ML_PER_CUP = 236.59;

export const LABEL_WARNING =
  "Not enough for a finished label on its own: the shop stores ingredient names only. Sub-ingredients (e.g. what is in the butter or chocolate chips), allergens and net weight must come from the packages and a person. Counted items can be food (eggs) or packaging (boxes).";

const LINES = { lines: { orderBy: { position: "asc" as const }, include: { ingredient: true } } };
type RecipeWithLines = NonNullable<Awaited<ReturnType<typeof findRecipe>>>;

const findRecipe = (id: string) => prisma.recipe.findUnique({ where: { id }, include: LINES });

type Ing = { name: string; baseUnit: string; gramsPerCup: number | null };
const round = (n: number) => Math.round(n * 100) / 100;

/** How much an amount weighs; null = unknown (counted, or units that don't fit). */
function gramsOf(ing: Ing, amount: number, unit: string): { grams: number | null; estimated: boolean } {
  const b = toBase(amount, unit, ing);
  if (b.error || ing.baseUnit === "pc") return { grams: null, estimated: false };
  if (ing.baseUnit === "ml") {
    const gpc = ing.gramsPerCup && ing.gramsPerCup > 0 ? ing.gramsPerCup : null;
    return { grams: b.amount * (gpc ? gpc / ML_PER_CUP : 1), estimated: !gpc };
  }
  return { grams: b.amount, estimated: !!b.estimated };
}

/** Adds up ingredients used in several places, then lists them heaviest first (the order labels use). */
class Tally {
  private weighed = new Map<string, { grams: number; estimated: boolean }>();
  private other = new Map<string, { name: string; amount: number; unit: string }>();

  add(ing: Ing, amount: number, unit: string) {
    const g = gramsOf(ing, amount, unit);
    if (g.grams === null) {
      const k = `${ing.name}|${unit}`;
      const prev = this.other.get(k);
      this.other.set(k, { name: ing.name, amount: (prev?.amount ?? 0) + amount, unit });
    } else {
      const prev = this.weighed.get(ing.name);
      this.weighed.set(ing.name, { grams: (prev?.grams ?? 0) + g.grams, estimated: g.estimated || !!prev?.estimated });
    }
  }

  result() {
    return {
      ingredientsHeaviestFirst: [...this.weighed]
        .sort((a, b) => b[1].grams - a[1].grams)
        .map(([name, v]) => ({ name, grams: round(v.grams), ...(v.estimated ? { weightIsEstimated: true } : {}) })),
      // Weight unknown, so these can't be put in order automatically
      countedOrUnweighed: [...this.other.values()].map((o) => ({ ...o, amount: round(o.amount) })),
    };
  }
}

function describeRecipe(r: RecipeWithLines) {
  const tally = new Tally();
  for (const l of r.lines) tally.add(l.ingredient, l.quantity, l.unit);
  return {
    id: r.id,
    name: r.name,
    makes: r.yieldCount,
    of: r.yieldLabel,
    notes: r.notes,
    recipeLines: r.lines.map((l) => ({ ingredient: l.ingredient.name, amount: l.quantity, unit: l.unit, note: l.note })),
    wholeBatch: tally.result(),
  };
}

type Tag = { recipeId: string | null; ingredientId: string | null; itemsPerUnit: number };

/** What one product (or box choice) is made from, from its "Recipes used" tags. */
async function describeTags(tags: Tag[]) {
  const tally = new Tally();
  const recipes: { name: string; uses: number; of: string }[] = [];
  for (const t of tags) {
    if (t.recipeId) {
      const r = await findRecipe(t.recipeId);
      if (!r) continue;
      recipes.push({ name: r.name, uses: t.itemsPerUnit, of: r.yieldLabel });
      const share = t.itemsPerUnit / (r.yieldCount > 0 ? r.yieldCount : 1);
      for (const l of r.lines) tally.add(l.ingredient, l.quantity * share, l.unit);
    } else if (t.ingredientId) {
      const ing = await prisma.ingredient.findUnique({ where: { id: t.ingredientId } });
      if (ing) tally.add(ing, t.itemsPerUnit, ing.baseUnit);
    }
  }
  return { tagged: tags.length > 0, recipes, inOne: tally.result() };
}

const tagsOf = (key: string) => prisma.recipeLink.findMany({ where: { name: key } });

class NotFound extends Error {}

/** By id, else by name in any case, else the only name containing it. */
function pick<T extends { id: string; name: string }>(list: T[], asked: unknown, what: string): T {
  const q = String(asked ?? "").trim();
  if (!q) throw new NotFound(`Say which ${what}: give its name or id`);
  const exact = list.filter((x) => x.id === q || linkKey(x.name) === linkKey(q));
  if (exact.length === 1) return exact[0];
  const some = exact.length ? exact : list.filter((x) => linkKey(x.name).includes(linkKey(q)));
  if (some.length === 1) return some[0];
  throw new NotFound(
    some.length
      ? `Several ${what}s match "${q}": ${some.slice(0, 10).map((x) => `${x.name} (id ${x.id})`).join(", ")}. Use the id.`
      : `No ${what} called "${q}"`
  );
}

const named = (what: string) => ({
  type: "object",
  properties: { name: { type: "string", description: `The ${what}'s name or id` } },
  required: ["name"],
  additionalProperties: false,
});
const none = { type: "object", properties: {}, additionalProperties: false };
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

type Tool = {
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (args: Record<string, unknown>) => Promise<unknown>;
};

const TOOLS: Record<string, Tool> = {
  list_recipes: {
    title: "List recipes",
    description: "Every recipe's id, name and how many it makes.",
    inputSchema: none,
    run: async () => ({
      recipes: (await prisma.recipe.findMany({ orderBy: { name: "asc" } })).map((r) => ({
        id: r.id,
        name: r.name,
        makes: r.yieldCount,
        of: r.yieldLabel,
      })),
    }),
  },
  get_recipe: {
    title: "Get a recipe",
    description: `One recipe: its lines as written, and the whole batch's ingredients by weight, heaviest first. ${LABEL_WARNING}`,
    inputSchema: named("recipe"),
    run: async (a) => {
      const found = pick(await prisma.recipe.findMany({ select: { id: true, name: true } }), a.name, "recipe");
      return { ...describeRecipe((await findRecipe(found.id))!), warning: LABEL_WARNING };
    },
  },
  list_products: {
    title: "List products",
    description: "Every product sold in the shop, whether it's active, and whether its recipes are tagged.",
    inputSchema: none,
    run: async () => {
      const [products, links] = await Promise.all([
        prisma.product.findMany({ orderBy: { name: "asc" } }),
        prisma.recipeLink.findMany({ select: { name: true }, distinct: ["name"] }),
      ]);
      const tagged = new Set(links.map((l) => l.name));
      return {
        products: products.map((p) => ({
          id: p.id,
          name: p.name,
          category: p.category,
          active: p.active,
          isBox: !!p.boxSize,
          recipesTagged: tagged.has(linkKey(p.name)),
        })),
      };
    },
  },
  get_product: {
    title: "Get a product's ingredients",
    description: `One product: its description and the combined ingredients of ONE of it, by weight, heaviest first (from the recipes tagged on it). Boxes list each choice separately. ${LABEL_WARNING}`,
    inputSchema: named("product"),
    run: async (a) => {
      const all = await prisma.product.findMany();
      const p = pick(all, a.name, "product");
      const productKeys = new Set(all.map((x) => linkKey(x.name)));
      const choices = [];
      if (p.boxSize) {
        for (const option of p.boxOptions) {
          let tags = await tagsOf(choiceKey(p.name, option));
          // Older tags saved under the choice's own name, unless that's a product of its own
          if (!tags.length && !productKeys.has(linkKey(option))) tags = await tagsOf(linkKey(option));
          choices.push({ choice: option, ...(await describeTags(tags)) });
        }
      }
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        category: p.category,
        active: p.active,
        ...(p.boxSize ? { boxSize: p.boxSize, choices } : {}),
        ...(await describeTags(await tagsOf(linkKey(p.name)))),
        addOns: Array.isArray(p.addOns) ? (p.addOns as { name?: string }[]).map((x) => x.name).filter(Boolean) : [],
        warning: LABEL_WARNING,
      };
    },
  },
};

export const toolList = () =>
  Object.entries(TOOLS).map(([name, t]) => ({
    name,
    title: t.title,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: readOnly,
  }));

/** Runs a tool; null = there's no such tool. */
export async function callTool(name: string, args: unknown) {
  if (!Object.hasOwn(TOOLS, name)) return null;
  const input = args && typeof args === "object" && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
  try {
    const out = await TOOLS[name].run(input);
    return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
  } catch (e) {
    if (!(e instanceof NotFound)) console.error("[mcp] Tool failed", name, e);
    return { content: [{ type: "text", text: e instanceof NotFound ? e.message : "Couldn't look that up" }], isError: true };
  }
}
