/**
 * Turns a product's raw Shopify fields into clean attributes the
 * recommendation engine can compare: category, type, material, stone, style.
 *
 * Why this exists: the catalogue's own fields are thin and inconsistent.
 * Most products have no tags, the 98 product types include duplicates
 * ("Earring", "Earrings", "Stud/Post Earrings") and some are simply wrong
 * (a necklace filed under "Rings"). The title is the most reliable field, so
 * it is read first; product type, tags and collections fill the gaps.
 *
 * Pure functions, no database and no Shopify calls. The rules were written
 * against real titles from every seller; tests/normalise.test.ts holds them.
 */

export type Dimension = "category" | "type" | "material" | "stone" | "style";
export type AttributeSource = "title" | "type" | "tags" | "collection" | "metafield" | "description" | "default";
export type Attribute = { dimension: Dimension; value: string; source: AttributeSource };

export type RawProduct = {
  title: string;
  productType?: string | null;
  tags?: string[] | null;
  collections?: string[] | null; // collection titles
  description?: string | null;
  /** Labels of Shopify taxonomy metafields, e.g. { "jewelry-material": ["Sterling silver"] }. */
  metafields?: Record<string, string[]> | null;
};

export const OTHER = "Other";

/** Normalised type → category. Every type the rules can produce is listed here. */
export const CATEGORY_OF: Record<string, string> = {
  "Jewellery Sets": "Jewellery",
  Earrings: "Jewellery",
  "Nose Rings": "Jewellery",
  Rings: "Jewellery",
  Anklets: "Jewellery",
  Bracelets: "Jewellery",
  Brooches: "Jewellery",
  "Necklaces & Pendants": "Jewellery",
  "Charms & Beads": "Jewellery",
  "Gift Sets": "Gifts",
  Candles: "Home & Living",
  "Home Decor": "Home & Living",
  "Kitchen & Dining": "Home & Living",
  "Tote Bags": "Bags",
  Bags: "Bags",
  "Journals & Notebooks": "Stationery",
  "Desk Accessories": "Stationery",
  "Toys & Games": "Toys & Games",
  "Personal Care": "Personal Care",
  Accessories: "Accessories",
  [OTHER]: OTHER,
};

type Rule = { value: string; pattern: RegExp };

/**
 * Type rules, most specific first: the first match wins. Order matters:
 * "earrings" before "rings", "nose ring" before "rings", "hamper" before
 * "candle", "tote" before "bag", "charm bracelet" is a bracelet.
 */
const TYPE_RULES: Rule[] = [
  { value: "Jewellery Sets", pattern: /\bjewel(?:le)?ry sets?\b|\bnecklace (?:and|&|with) earrings?\b|\bnecklace sets?\b|\bbridal sets?\b/ },
  { value: "Accessories", pattern: /\bkey ?(?:chains?|rings?)\b|\bsunglass(?:es)?\b/ },
  { value: "Earrings", pattern: /\bear ?rings?\b|\bearings\b|\bstuds?\b|\bhuggies?\b|\bhoops?\b|\bjhumk[ai]s?\b|\bear ?cuffs?\b|\bear (?:jackets?|climbers?)\b|\bdanglers?\b/ },
  { value: "Nose Rings", pattern: /\bnose (?:rings?|pins?|studs?)\b/ },
  { value: "Anklets", pattern: /\banklets?\b|\bpayal\b/ },
  { value: "Bracelets", pattern: /\bbracelets?\b|\bbangles?\b|\bcuffs?\b|\barmlets?\b|\bkada\b/ },
  { value: "Brooches", pattern: /\bbrooch(?:es)?\b|\blapel pins?\b/ },
  { value: "Rings", pattern: /\brings?\b/ },
  { value: "Necklaces & Pendants", pattern: /\bnecklaces?\b|\bpendants?\b|\bchokers?\b|\blockets?\b|\bmangalsutra\b/ },
  // Sellers add "| Gifting" to jewellery titles, so gift sets are judged only after jewellery.
  { value: "Gift Sets", pattern: /\bhampers?\b|\bgifting\b|\bgift (?:sets?|box(?:es)?|combo)\b|\bcorporate set\b|\bcombo\b|\bessentials set\b/ },
  { value: "Candles", pattern: /\bcandles?\b|\bdiyas?\b|\btealights?\b/ },
  { value: "Tote Bags", pattern: /\btotes?\b/ },
  { value: "Bags", pattern: /\bbags?\b|\bbackpacks?\b|\bduffels?\b|\bpouch(?:es)?\b|\bwallets?\b|\bclutch(?:es)?\b|\bpotli\b/ },
  { value: "Journals & Notebooks", pattern: /\bjournals?\b|\bnotebooks?\b|\bdiar(?:y|ies)\b|\bbahi\b|\bplanners?\b|\bnotepads?\b/ },
  { value: "Toys & Games", pattern: /\bpuzzles?\b|\bgames?\b|\btoys?\b|\btic tac toe\b|\bskittles\b|\bsolitaire\b|\bjigsaw\b|\btangram\b|\bbrain teasers?\b/ },
  { value: "Personal Care", pattern: /\bcombs?\b|\bhair ?brush(?:es)?\b|\btoothbrush(?:es)?\b|\bloofah\b|\bscrubbers?\b|\bsoaps?\b|\bskin ?care\b|\bself-care\b/ },
  { value: "Kitchen & Dining", pattern: /\bmugs?\b|\bbottles?\b|\btumblers?\b|\btrays?\b|\bcoasters?\b|\bcutlery\b|\bjuicers?\b|\bspice box\b|\bsippers?\b|\bplatters?\b|\bbowls?\b|\bspoons?\b|\bstraws?\b|\blunch ?box\b/ },
  { value: "Desk Accessories", pattern: /\bpens?\b|\bpencils?\b|\bcalendars?\b|\bmouse ?pads?\b|\bpen ?stands?\b|\bmobile stand\b|\bdesk organi[sz]ers?\b|\bbookmarks?\b/ },
  { value: "Accessories", pattern: /\bluggage tags?\b|\bscar(?:f|ves)\b|\bhair (?:clips?|pins?|bands?)\b|\bscrunchies?\b|\bbelts?\b/ },
  { value: "Home Decor", pattern: /\bwall hangings?\b|\bhangings?\b|\bdecor\b|\bpots?\b|\bplanters?\b|\bclocks?\b|\bbaskets?\b|\bashtrays?\b|\bmagnets?\b|\bdoor tags?\b|\bvases?\b|\bfigurines?\b|\bstatues?\b|\bshowpieces?\b|\bphoto frames?\b|\blanterns?\b|\bcushions?\b/ },
  // Bare "chain" and "charm" last: a bag can have a chain strap, a bracelet can carry a charm.
  { value: "Necklaces & Pendants", pattern: /\bchains?\b/ },
  { value: "Charms & Beads", pattern: /\bcharms?\b|\bbeads?\b|\bstrands?\b|\bconnectors?\b/ },
];

/**
 * Raw product types that the title rules cannot place (the title has no type
 * word, e.g. "Moon Line Gold Band" filed under Bracelets). Lower-cased.
 */
const RAW_TYPE_MAP: Record<string, string> = {
  accesssories: "Accessories",
  accessories: "Accessories",
  gift: "Gift Sets",
  gifting: "Gift Sets",
  "home decor": "Home Decor",
  kitchen: "Kitchen & Dining",
  "personal care": "Personal Care",
  "skin care": "Personal Care",
  stationery: "Desk Accessories",
  cork: "Home Decor",
  jewellery: OTHER,
  jewelry: OTHER,
  "jewelry - men's": OTHER,
};

const MATERIAL_RULES: Rule[] = [
  { value: "Sterling Silver", pattern: /\b925\b|\bsterling\b/ },
  { value: "Rose Gold Plated", pattern: /\brose[- ]gold\b/ },
  { value: "Gold Plated", pattern: /\bgold[- ](?:plated|plating|vermeil|electroplated|finish|filled)\b|\b(?:14|18|22|24) ?k(?:t|arat)?\b(?: gold)?|\bvermeil\b|\bgold electroplated\b/ },
  { value: "Silver Plated", pattern: /\bsilver[- ](?:plated|plating|finish)\b|\brhodium\b/ },
  { value: "Gold Tone", pattern: /\bgold(?:en)?(?:[- ]tone)?\b/ },
  { value: "Silver Tone", pattern: /\bsilver(?:[- ]tone)?\b/ },
  { value: "Brass", pattern: /\bbrass\b/ },
  { value: "Copper", pattern: /\bcopper\b/ },
  { value: "Stainless Steel", pattern: /\bstainless\b|\b316l?\b|\bsteel\b/ },
  { value: "Alloy", pattern: /\balloy\b/ },
  { value: "Pearl", pattern: /\bpearls?\b/ },
  { value: "Bamboo", pattern: /\bbamboo\b/ },
  { value: "Cork", pattern: /\bcork\b/ },
  { value: "Coconut Shell", pattern: /\bcoconut\b/ },
  { value: "Wood", pattern: /\bwood(?:en)?\b|\bneem\b|\bteak\b|\bsheesham\b/ },
  { value: "Vegan Leather", pattern: /\bvegan leather\b|\bfaux leather\b/ },
  { value: "Leather", pattern: /\bleather\b/ },
  { value: "Canvas", pattern: /\bcanvas\b|\bpolycanvas\b/ },
  { value: "Cotton", pattern: /\bcotton\b|\bcorduroy\b/ },
  { value: "Jute", pattern: /\bjute\b/ },
  { value: "Synthetic Fabric", pattern: /\bnon[- ]woven\b|\bpolyester\b|\bnylon\b|\brpet\b|\bpolypropylene\b/ },
  { value: "Paper", pattern: /\bpaper\b|\bpapier\b/ },
  { value: "Soy Wax", pattern: /\bsoy\b/ },
  { value: "Wax", pattern: /\bwax\b/ },
  { value: "Glass", pattern: /\bglass\b/ },
  { value: "Ceramic", pattern: /\bceramic\b|\bterracotta\b/ },
  { value: "Resin", pattern: /\bresin\b/ },
  { value: "Enamel", pattern: /\benamel\b|\bmeenakari\b/ },
  { value: "Acrylic", pattern: /\bacrylic\b/ },
];

/** A more specific material makes the general one redundant. */
const MATERIAL_SUPERSEDES: [string, string[]][] = [
  ["Sterling Silver", ["Silver Tone", "Silver Plated"]],
  ["Silver Plated", ["Silver Tone"]],
  ["Rose Gold Plated", ["Gold Tone", "Gold Plated"]],
  ["Gold Plated", ["Gold Tone"]],
  ["Vegan Leather", ["Leather"]],
  ["Soy Wax", ["Wax"]],
];

const STONE_RULES: Rule[] = [
  ["Turquoise", /\bturquoise\b/],
  ["Moonstone", /\bmoonstone\b/],
  ["Rose Quartz", /\brose quartz\b|\bpink quartz\b/],
  ["Amethyst", /\bamethyst\b/],
  ["Emerald", /\bem[ea]rald\b/],
  ["Opal", /\bopal\b/],
  ["Coral", /\bcoral\b/],
  ["Tiger Eye", /\btiger'?s? eye\b/],
  ["Malachite", /\bmalachite\b/],
  ["Pyrite", /\bpyrite\b/],
  ["Labradorite", /\blabradorite\b/],
  ["Citrine", /\bcitrine\b/],
  ["Ruby", /\bruby\b/],
  ["Sapphire", /\bsapphire\b/],
  ["Agate", /\bagate\b/],
  ["Onyx", /\bon[yi]x\b|\boynx\b/],
  ["Garnet", /\bgarnet\b/],
  ["Peridot", /\bperidot\b/],
  ["Aquamarine", /\baquamarine\b/],
  ["Carnelian", /\bcarnelian\b/],
  ["Lapis Lazuli", /\blapis\b/],
  ["Jasper", /\bjasper\b/],
  ["Tourmaline", /\btourmaline\b/],
  ["Aventurine", /\baventurine\b/],
  ["Quartz", /\bquartz\b/],
  ["Cubic Zirconia", /\bcz\b|\bcubic zirconia\b|\bzircon\b|\bad stone\b/],
  ["Moissanite", /\bmoissanite\b/],
  ["Crystal", /\bcrystals?\b|\bswarovski\b|\brhinestones?\b/],
  ["Gemstone", /\bgemstones?\b|\bbirthstones?\b|\bstones?\b/],
].map(([value, pattern]) => ({ value: value as string, pattern: pattern as RegExp }));

const STYLE_RULES: Rule[] = [
  { value: "Minimalist", pattern: /\bminimal(?:ist)?\b|\bdainty\b|\bsimple\b/ },
  { value: "Statement", pattern: /\bstatement\b|\bchunky\b|\bbold\b|\boversized\b/ },
  { value: "Boho", pattern: /\bboho\b|\bbohemian\b/ },
  { value: "Vintage", pattern: /\bvintage\b|\bantique\b|\bretro\b|\boxidi[sz]ed\b/ },
  { value: "Gothic", pattern: /\bgothic\b|\bedgy\b|\bspikes?\b|\bskull\b/ },
  { value: "Korean", pattern: /\bkorean\w*\b/ },
  { value: "Traditional", pattern: /\btraditional\b|\bethnic\b|\bkundan\b|\btemple\b|\bjhumk[ai]s?\b|\bmeenakari\b/ },
  { value: "Floral", pattern: /\bfloral\b|\bflowers?\b|\bblossom\b|\bbloom\b|\bleaf\b|\bleaves\b|\bbotanical\b|\brose\b(?![- ](?:gold|quartz))|\blotus\b|\bpeony\b|\bdaisy\b|\bsunflower\b|\bclover\b/ },
  { value: "Geometric", pattern: /\bgeometric\b|\bhexagon(?:al)?\b|\btriangle\b|\brectang(?:le|ular)\b|\bchevron\b/ },
  { value: "Celestial", pattern: /\bcelestial\b|\bmoon\b|\bstars?\b|\bsun(?:burst)?\b|\bcrescent\b|\blunar\b|\bsolar\b/ },
  { value: "Hearts", pattern: /\bhearts?\b|\bsweetheart\b/ },
  { value: "Festive", pattern: /\bfestive\b|\bchristmas\b|\bsanta\b|\bvalentine'?s?\b|\bhalloween\b|\bdiwali\b|\brakhi\b/ },
  { value: "Handmade", pattern: /\bhand[- ]?(?:made|crafted|painted)\b|\bartisan\b/ },
  { value: "Eco-Friendly", pattern: /\beco[- ]?friendly\b|\bsustainable\b|\brecycled\b|\bupcycled\b|\borganic\b|\bbiodegradable\b|\bplantable\b|\bplastic[- ]free\b|\breusable\b/ },
  { value: "Customisable", pattern: /\bpersonali[sz]ed\b|\bcustom(?:i[sz]ed|i[sz]able)?\b|\bbrand(?:ed|able|ing)\b|\bpromotional\b/ },
];

const clean = (text: string | null | undefined): string =>
  (text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // décor → decor
    .toLowerCase()
    .replace(/[‐-―]/g, "-") // typographic dashes
    .replace(/[^a-z0-9&'/+\- ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function firstMatch(rules: Rule[], text: string): string | null {
  if (!text) return null;
  for (const rule of rules) if (rule.pattern.test(text)) return rule.value;
  return null;
}

function allMatches(rules: Rule[], text: string): string[] {
  if (!text) return [];
  return rules.filter((rule) => rule.pattern.test(text)).map((rule) => rule.value);
}

/** The single best type for a product, and which field decided it. */
export function classifyType(product: RawProduct): { type: string; source: AttributeSource } {
  const title = clean(product.title);
  const rawType = clean(product.productType);
  const tags = clean((product.tags ?? []).join(" "));

  // A tag that says "jewellery set" is trusted over a title that only names the main piece.
  if (/\bjewel(?:le)?ry sets?\b/.test(tags) || /\bjewel(?:le)?ry sets?\b/.test(rawType)) {
    return { type: "Jewellery Sets", source: /\bjewel(?:le)?ry sets?\b/.test(rawType) ? "type" : "tags" };
  }

  const fromTitle = firstMatch(TYPE_RULES, title);
  if (fromTitle) return { type: fromTitle, source: "title" };

  const fromRawRules = firstMatch(TYPE_RULES, rawType);
  if (fromRawRules) return { type: fromRawRules, source: "type" };
  const mapped = RAW_TYPE_MAP[rawType];
  if (mapped && mapped !== OTHER) return { type: mapped, source: "type" };

  const fromTags = firstMatch(TYPE_RULES, tags);
  if (fromTags) return { type: fromTags, source: "tags" };

  const fromCollections = firstMatch(TYPE_RULES, clean((product.collections ?? []).join(" ")));
  if (fromCollections) return { type: fromCollections, source: "collection" };

  return { type: OTHER, source: "default" };
}

function withSource(
  dimension: Dimension,
  rules: Rule[],
  fields: [AttributeSource, string][],
  limit: number,
): Attribute[] {
  const found = new Map<string, AttributeSource>();
  for (const [source, text] of fields) {
    for (const value of allMatches(rules, text)) if (!found.has(value)) found.set(value, source);
  }
  return [...found].slice(0, limit).map(([value, source]) => ({ dimension, value, source }));
}

/** Every clean attribute of one product. Always includes exactly one category and one type. */
export function normalise(product: RawProduct): Attribute[] {
  const { type, source } = classifyType(product);
  const category = CATEGORY_OF[type] ?? OTHER;

  const metafieldText = clean(Object.values(product.metafields ?? {}).flat().join(" "));
  const fields: [AttributeSource, string][] = [
    ["title", clean(product.title)],
    ["metafield", metafieldText],
    ["tags", clean((product.tags ?? []).join(" "))],
    ["type", clean(product.productType)],
  ];
  // Descriptions are long and chatty: read only for material, where sellers state it plainly.
  const materialFields: [AttributeSource, string][] = [...fields, ["description", clean(product.description).slice(0, 400)]];

  let materials = withSource("material", MATERIAL_RULES, materialFields, 6);
  const present = new Set(materials.map((m) => m.value));
  for (const [specific, general] of MATERIAL_SUPERSEDES) {
    if (present.has(specific)) materials = materials.filter((m) => !general.includes(m.value));
  }
  // Outside jewellery, "gold" and "silver" describe a colour, not what the product is made of.
  if (category !== "Jewellery") materials = materials.filter((m) => m.value !== "Gold Tone" && m.value !== "Silver Tone");
  // A candle is made of wax even when the title does not say so.
  if (type === "Candles" && !materials.some((m) => m.value === "Wax" || m.value === "Soy Wax")) {
    materials.push({ dimension: "material", value: "Wax", source: "type" });
  }

  let stones = category === "Jewellery" ? withSource("stone", STONE_RULES, fields, 5) : [];
  if (stones.length > 1) stones = stones.filter((s) => s.value !== "Gemstone"); // a named stone beats the generic word
  if (stones.some((s) => s.value === "Rose Quartz")) stones = stones.filter((s) => s.value !== "Quartz");

  const styles = withSource("style", STYLE_RULES, fields, 5);

  return [
    { dimension: "category", value: category, source },
    { dimension: "type", value: type, source },
    ...materials,
    ...stones,
    ...styles,
  ];
}

/** Convenience for tests and the admin page: attributes grouped by dimension. */
export function summarise(attributes: Attribute[]): Record<Dimension, string[]> {
  const out: Record<Dimension, string[]> = { category: [], type: [], material: [], stone: [], style: [] };
  for (const a of attributes) out[a.dimension].push(a.value);
  return out;
}
