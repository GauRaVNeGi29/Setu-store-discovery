/**
 * The titles, product types and tags below are real ones from the Setu Store
 * catalogue (December 2026), including the awkward cases: wrong product types,
 * missing types, "| Gifting" suffixes, tags that contradict titles.
 */
import { describe, expect, it } from "vitest";
import { CATEGORY_OF, OTHER, classifyType, normalise, summarise, type RawProduct } from "../app/lib/catalogue/normalise";

const of = (title: string, productType = "", tags: string[] = []): RawProduct => ({ title, productType, tags });
const type = (title: string, productType = "", tags: string[] = []) => classifyType(of(title, productType, tags)).type;
const attrs = (title: string, productType = "", tags: string[] = []) => summarise(normalise(of(title, productType, tags)));

describe("type", () => {
  it.each([
    // Art Palace: no tags, fine-grained and sometimes wrong product types
    ["Teardrop Turquoise Studs 925 Sterling Silver Earrings", "Stud/Post Earrings", "Earrings"],
    ["Turquoise Dangle Hoop Earrings 925 Silver for Women", "Hoop Earrings", "Earrings"],
    ["Turquoise Arch Ring 925 Sterling Silver for Women", "Individual Charm/Pendant", "Rings"],
    ["Turquoise Cluster Ring 925 Silver Bohemian Statement Ring", "Individual Charm/Pendant", "Rings"],
    ["Teardrop Turquoise Ring Set 925 Silver Chevron Band for Her", "Single Stone/Solitaire Ring", "Rings"],
    ["Turquoise Bar Necklace 925 Silver Pendant for Women", "Individual Charm/Pendant", "Necklaces & Pendants"],
    ["Turquoise & Opal Pendant in 925 Sterling Silver | Gifting", "Pendant/Charm Necklace", "Necklaces & Pendants"],
    ["Triple Protection Bracelet With 3 stones", "Beaded Bracelet", "Bracelets"],
    ["925 Silver Blue Sapphire Leaf Jewelry Set", "Jewelry Set", "Jewellery Sets"],
    // Urban Store: product type contradicts the title
    ["Gold Tone Herringbone Chain Necklace ― Minimalist Flat Snake", "Rings", "Necklaces & Pendants"],
    ["Gold Chunky Chain Link Bracelet ― Elegant Statement Bracelet for", "Necklaces", "Bracelets"],
    ["Silver Spike Chain Earrings ― Edgy Double-Layer Chain Drop Earrings for", "Earrings", "Earrings"],
    ["Red Clover Charm Bracelet ― Elegant Gold-Tone Floral Link Bracelet for", "Bracelets", "Bracelets"],
    ["Gold Floral Double-Wrap Armlet ― Elegant Statement Arm Cuff for", "Bracelets", "Bracelets"],
    ["Gold & Black Roman Numeral Ring (Pack of 2)", "Rings", "Rings"],
    // State Art Corporation: earrings filed as a necklace
    ["Modern Geometric Gold Beaded Drop Earrings", "Necklace", "Earrings"],
    // Short brand-style names
    ["Heer Studs", "Earrings", "Earrings"],
    ["Oval Top Huggies", "Earrings", "Earrings"],
    ["The Bloom Lattice Cuff", "Bracelets", "Bracelets"],
    ["Destine Charm Pendants", "gemstone pendant", "Necklaces & Pendants"],
    ["Baggute Prong Set Stud", "Earring", "Earrings"],
    ["Raw ring (2)", "Rings", "Rings"],
    ["Finger Ring RAJSONS IMPEX GOLD", "Rings", "Rings"],
    // Bags
    ["Optima Premium Leather Laptop Tote Bag - 15.6 Inch, Waterproof", "Tote Bags", "Tote Bags"],
    ["80g Non-Woven Polypropylene Promo Tote Bag, 15.75 x 15 in", "Tote Bag", "Tote Bags"],
    // The Bamboo Bae: most products have no product type at all
    ["Bamboo Mug & Wooden Clock Corporate Set - Festive Gifting by The Bamboo Bae", "", "Gift Sets"],
    ["Premium Soy Candle & Gourmet Gift Hamper - Festive Gifting by The Bamboo Bae", "", "Gift Sets"],
    ["Naturally You – Women’s  Day Self-Care Hamper", "", "Gift Sets"],
    ["Handcrafted Coconut Shell Soy Wax Candle", "", "Candles"],
    ["Bamboo Manifestation Travel Bottle with Stainless Steel Lid", "", "Kitchen & Dining"],
    ["Bamboo Laundry Basket with Removable Fabric Liner & Cotton Rope Handles", "", "Home Decor"],
    ["Natural Loofah Bath Scrubber – 100% Biodegradable Body Exfoliator | Plastic-Free Bath Sponge", "", "Personal Care"],
    ["Bamboo Luggage Tag – Eco-Friendly Travel Accessory", "", "Accessories"],
    ["Bamboo Ashtray – Accessory for Smoking", "", "Home Decor"],
    ["Cork Mouse Pad | Sustainable & Stylish Desk Accessory | Eco-Friendly Cork Pad", "Mouse Pad", "Desk Accessories"],
    ["Bamboo Lice Comb | Natural & Reusable Lice Removal Comb for Kids & Adults", "Comb", "Personal Care"],
    // ONEarth
    ["Coconut Shell Pen stand", "Stationery", "Desk Accessories"],
    ["Cork & Recycled Paper Jumbo Journal", "Stationery", "Journals & Notebooks"],
    ["Wooden Hand Juicer", "Kitchen", "Kitchen & Dining"],
    // Candles, paper goods, games
    ["Peony & Heart Candle Set", "Floral Candle", "Candles"],
    ["Traditional print Paper Bahi book", "Bahi Book", "Journals & Notebooks"],
    ["Paper mach Santa Socks Wall Hanging with handpainted design – 8x5cm | JP-1025196", "Paper Mache & Handmade Paper Decor", "Home Decor"],
    ["Paper mache Table top Halloween small hand painted Design – 8.5x8 | JP-012626", "Paper Mache & Handmade Paper Decor", "Home Decor"],
    ["Handmade Wooden Noughts and Crosses / Tic Tac Toe / Tik Tak Toe", "Wooden Toys", "Toys & Games"],
    ["Solitaire Board Game with Glass Marbles 9\"", "Wooden Toys", "Toys & Games"],
  ])("%s → %s", (title, productType, expected) => {
    expect(type(title, productType)).toBe(expected);
  });

  it("falls back to the product type when the title names no type", () => {
    expect(classifyType(of("Moon Line Gold Band", "Bracelets"))).toEqual({ type: "Bracelets", source: "type" });
    expect(classifyType(of("Solara Glow", "Earring"))).toEqual({ type: "Earrings", source: "type" });
  });

  it("trusts a 'Jewellery Sets' tag over a title that names only the main piece", () => {
    expect(
      classifyType(of("Teardrop Fringe Statement Set", "Necklace", ["Demi Fine Jewellery", "Jewellery set", "Jewellery Sets", "Necklace"])),
    ).toEqual({ type: "Jewellery Sets", source: "tags" });
  });

  it("uses tags, then collections, as a last resort", () => {
    expect(classifyType(of("Aurora", "", ["#earrings"]))).toEqual({ type: "Earrings", source: "tags" });
    expect(classifyType({ title: "Aurora", collections: ["Rings", "Wear Zing"] })).toEqual({ type: "Rings", source: "collection" });
  });

  it("does not guess", () => {
    expect(classifyType(of("Aurora", "Jewellery"))).toEqual({ type: OTHER, source: "default" });
    expect(classifyType(of("", ""))).toEqual({ type: OTHER, source: "default" });
  });

  it("is not fooled by words inside other words or by accents", () => {
    expect(type("Open Top Canvas Carrier", "")).toBe(OTHER); // "pen" inside "open", no "bag"
    expect(type("Spring Collection", "")).toBe(OTHER); // "ring" inside "spring"
    expect(type("Handpainted Home Décor Piece", "")).toBe("Home Decor");
    expect(type("Brass Key Ring with Elephant", "")).toBe("Accessories");
    expect(type("Sling Bag with Gold Chain Strap", "")).toBe("Bags");
  });

  it("every type has a category", () => {
    for (const product of [of("Heer Studs"), of("Bubble Candle"), of("Aurora")]) {
      const a = attrs(product.title);
      expect(a.category).toEqual([CATEGORY_OF[a.type[0]]]);
    }
  });
});

describe("material", () => {
  it("separates sterling silver, plating and plain colour words", () => {
    expect(attrs("Teardrop Turquoise Studs 925 Sterling Silver Earrings").material).toEqual(["Sterling Silver"]);
    expect(attrs("Turquoise & Coral Drop Earrings | Gold Plated 925 Silver").material).toEqual(["Sterling Silver", "Gold Plated"]);
    expect(attrs("Minimalist Geometric Silver Plated Pendant Necklace").material).toEqual(["Silver Plated"]);
    expect(attrs("Raw Gold Electroplated Birthstone Ring").material).toEqual(["Gold Plated"]);
    expect(attrs("Rainbow Moonstone Gold Vermeil Bezel Set Earrings.").material).toEqual(["Gold Plated"]);
    expect(attrs("Rose Gold Square Halo Necklace").material).toEqual(["Rose Gold Plated"]);
    expect(attrs("Golden Knot Statement Ring ― Elegant Twisted Rope Design Ring for").material).toEqual(["Gold Tone"]);
    expect(attrs("Silver Sun Pendant Layered Necklace").material).toEqual(["Silver Tone"]);
  });

  it("reads materials from tags when the title is silent", () => {
    expect(attrs("Earring RAJSONS IMPEX GOLD", "Earring", ["14 K Gold", "Brass Jewellery", "Earrings"]).material).toEqual([
      "Gold Plated",
      "Brass",
    ]);
    expect(
      attrs("Women's Silver Tennis Bracelet", "Bracelets", ["Bracelets", "Demi Fine Jewellery", "Silver Plating", "Stainless Steel"]).material,
    ).toEqual(["Silver Plated", "Stainless Steel"]);
  });

  it("reads Shopify's taxonomy metafields", () => {
    const product: RawProduct = { title: "Aurora Earrings", metafields: { "jewelry-material": ["Sterling silver"], "gemstone-type": ["Amethyst"] } };
    const a = summarise(normalise(product));
    expect(a.material).toEqual(["Sterling Silver"]);
    expect(a.stone).toEqual(["Amethyst"]);
    expect(normalise(product).find((x) => x.dimension === "material")?.source).toBe("metafield");
  });

  it("handles non-jewellery materials", () => {
    expect(attrs("Recycled Cotton Blend Market Tote with Jute Front Panel, 14.6 x 19.7 in").material).toEqual(["Cotton", "Jute"]);
    expect(attrs("80g Non-Woven Polypropylene Promo Tote Bag, 15.75 x 15 in").material).toEqual(["Synthetic Fabric"]);
    expect(attrs("Exclusive Vegan Leather Jumbo Journal").material).toEqual(["Vegan Leather"]);
    expect(attrs("Mandala Cork Soy Wax Candle with Bamboo Lid | Eco-Friendly Aromatherapy Home Décor Candle").material).toEqual([
      "Bamboo",
      "Cork",
      "Soy Wax",
    ]);
    expect(attrs("Rose Candle (Big)", "Floral Candle").material).toEqual(["Wax"]);
    expect(attrs("Paper mache square hanging with handpainted – 10x10cm | JP-1025238").material).toEqual(["Paper"]);
  });

  it("treats gold and silver as a colour outside jewellery", () => {
    expect(attrs("Golden Glass Water Bottle").material).toEqual(["Glass"]);
  });

  it("uses the description only for material", () => {
    const a = summarise(normalise({ title: "Aurora Earrings", description: "Hand finished statement piece in brass with floral motif." }));
    expect(a.material).toEqual(["Brass"]);
    expect(a.style).toEqual([]);
  });
});

describe("stone", () => {
  it("names the stones on jewellery", () => {
    expect(attrs("Turquoise & Opal Pendant in 925 Sterling Silver").stone).toEqual(["Turquoise", "Opal"]);
    expect(attrs("Pink Quartz Heart Carved with Necklace").stone).toEqual(["Rose Quartz"]);
    expect(attrs("Double Emarald Side Open Ring").stone).toEqual(["Emerald"]); // seller's spelling
    expect(attrs("Turquoise CZ Hoop Earrings 925 Silver").stone).toEqual(["Turquoise", "Cubic Zirconia"]);
    expect(attrs("Mini Plated Studs", "Earrings", ["Amethyst", "Black Tourmaline", "Emerald", "Gold"]).stone).toEqual([
      "Amethyst",
      "Emerald",
      "Tourmaline",
    ]);
  });
  it("falls back to a generic gemstone, and ignores stones on other products", () => {
    expect(attrs("Triple Protection Bracelet With 3 stones").stone).toEqual(["Gemstone"]);
    expect(attrs("Solitaire Board Game with Glass Marbles 9\"").stone).toEqual([]);
  });
});

describe("style", () => {
  it("reads style words from titles and tags", () => {
    expect(attrs("Turquoise Cluster Pendant 925 Silver Boho Statement Jewelry").style).toEqual(["Statement", "Boho"]);
    expect(attrs("Star & Crescent Moon Layered Necklace ― Minimalist Double Layer Pendant", "Necklaces", ["#koreanjewellery", "#necklace"]).style).toEqual([
      "Minimalist",
      "Celestial",
      "Korean",
    ]);
    expect(attrs("Paper mache Floral Handmade Square hanging with Handpainted design").style).toEqual(["Floral", "Handmade"]);
    expect(attrs("Wholesale Organic Cotton Canvas Tote Bags - OR200, Bulk & Branded").style).toEqual(["Eco-Friendly", "Customisable"]);
    expect(attrs("Valentine Heart Soy Wax Candle in Handcrafted Wooden Bowl | Romantic Eco-Friendly Gift").style).toEqual([
      "Hearts",
      "Festive",
      "Handmade",
      "Eco-Friendly",
    ]);
  });
  it("does not read 'rose gold' or 'rose quartz' as floral", () => {
    expect(attrs("Rose Gold Geometric Oval Set", "Necklace").style).toEqual(["Geometric"]);
    expect(attrs("Rose Quartz Casa Bracelet").style).toEqual([]);
    expect(attrs("Rose Ball Candle").style).toEqual(["Floral"]);
  });
});

describe("normalise", () => {
  it("always returns exactly one category and one type, and no duplicates", () => {
    for (const product of [of("Heer Studs"), of("Aurora"), of(""), of("Bold Gold Bold Statement Statement Ring", "Rings", ["Gold", "gold"])]) {
      const all = normalise(product);
      expect(all.filter((a) => a.dimension === "category")).toHaveLength(1);
      expect(all.filter((a) => a.dimension === "type")).toHaveLength(1);
      const keys = all.map((a) => `${a.dimension}:${a.value}`);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});
