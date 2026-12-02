export const ROOM_TYPES = [
  "living_room",
  "family_room",
  "bedroom",
  "primary_bedroom",
  "kids_bedroom",
  "nursery",
  "dining_room",
  "kitchen",
  "home_office",
  "bathroom",
  "basement",
  "loft",
  "sunroom",
  "patio",
  "other",
] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

export const ROOM_LABELS: Record<RoomType, string> = {
  living_room: "Living room",
  family_room: "Family room",
  bedroom: "Bedroom",
  primary_bedroom: "Primary bedroom",
  kids_bedroom: "Kid's bedroom",
  nursery: "Nursery",
  dining_room: "Dining room",
  kitchen: "Kitchen",
  home_office: "Home office",
  bathroom: "Bathroom",
  basement: "Basement / rec room",
  loft: "Loft",
  sunroom: "Sunroom",
  patio: "Patio / deck",
  other: "Other",
};

/** What a stager would typically place in each room. */
export const ROOM_FURNISHINGS: Record<RoomType, string> = {
  living_room:
    "a sofa, one or two accent chairs, a coffee table, an area rug, a side table with a lamp, a few decor accents, and one or two pieces of wall art",
  family_room:
    "a comfortable sectional or sofa, a coffee table, an area rug, a media console (TV screen off), a floor lamp, throw pillows and a throw blanket",
  bedroom:
    "a queen bed with neatly made bedding and pillows, two nightstands with lamps, an area rug partly under the bed, a dresser, and simple wall art above the bed",
  primary_bedroom:
    "a king bed with layered bedding, two nightstands with matching lamps, a large area rug under the bed, a bench at the foot of the bed, a dresser, and a reading chair if space allows",
  kids_bedroom:
    "a twin or full bed with cheerful bedding, a nightstand with a lamp, a small desk and chair, a soft rug, and a bookshelf with a few books and toys",
  nursery: "a crib, a glider chair, a dresser that doubles as a changing table, a soft rug, and gentle wall decor",
  dining_room:
    "a dining table sized to the room with matching chairs, a rug under the table if appropriate, a simple centerpiece, and a sideboard or buffet if the wall allows",
  kitchen:
    "bar stools at the island or counter (only if an island or overhang exists), a bowl of fruit, a few tasteful countertop accessories, and a small plant; do not change cabinets, counters, backsplash or appliances",
  home_office:
    "a desk facing into the room or toward the window, an ergonomic chair, a bookshelf, a desk lamp, a rug, and a plant",
  bathroom:
    "rolled towels, a small plant, a bath mat, and minimal vanity accessories; do not change any fixtures, tile, vanity or mirror",
  basement:
    "a sectional sofa, a coffee table, an area rug, a media console, floor lamps for warmth, and optionally a game table if space allows",
  loft: "a flexible lounge or reading area with a sofa or two chairs, a rug, a side table and a floor lamp, or a compact office nook",
  sunroom: "lounge chairs or a loveseat, a small coffee table, an indoor-outdoor rug, and several potted plants",
  patio:
    "outdoor lounge seating or a bistro table set, outdoor cushions, potted plants, and an outdoor rug; do not change the house, railing, landscaping or sky",
  other: "furniture and decor appropriate for how this space would most likely be used",
};

export interface StylePreset {
  id: string;
  name: string;
  blurb: string;
  /** Three hex swatches for the picker UI. */
  swatches: [string, string, string];
  prompt: string;
}

export const STYLES: StylePreset[] = [
  {
    id: "modern",
    name: "Modern",
    blurb: "Clean lines, neutral palette, a few bold accents",
    swatches: ["#e8e4dd", "#2b2b2b", "#b08d57"],
    prompt:
      "contemporary modern: clean-lined low-profile furniture, neutral palette of warm white, greige and charcoal with brushed brass or black metal accents, textured boucle and linen upholstery, a large abstract art piece, uncluttered surfaces",
  },
  {
    id: "scandinavian",
    name: "Scandinavian",
    blurb: "Light woods, soft whites, cozy textures",
    swatches: ["#f4f1ea", "#c9a97c", "#8a9a8b"],
    prompt:
      "Scandinavian: light oak and ash wood furniture with tapered legs, soft white and oatmeal textiles, pale sage accents, wool throws, simple ceramic decor, paper or linen lamp shades, airy and minimal",
  },
  {
    id: "mid_century",
    name: "Mid-Century Modern",
    blurb: "Walnut, tapered legs, retro warmth",
    swatches: ["#8b5a2b", "#d9a441", "#2f5d62"],
    prompt:
      "mid-century modern: walnut and teak furniture with tapered legs, tufted sofa, mustard, teal and burnt-orange accents, sculptural lighting, geometric rug, graphic art",
  },
  {
    id: "farmhouse",
    name: "Modern Farmhouse",
    blurb: "Warm neutrals, natural wood, relaxed",
    swatches: ["#f3efe6", "#6b5842", "#2e2e2e"],
    prompt:
      "modern farmhouse: slipcovered or linen sofa, reclaimed and natural wood tables, black iron accents, woven baskets, neutral cream and warm-grey palette, vintage-style rug, greenery in stoneware",
  },
  {
    id: "coastal",
    name: "Coastal",
    blurb: "Breezy blues, rattan, sandy neutrals",
    swatches: ["#f7f4ec", "#7fa7c4", "#c8ae82"],
    prompt:
      "light coastal: white and sand-colored upholstery, rattan and whitewashed wood, soft blue and seafoam accents, jute rug, airy linen, subtle nautical-free decor (no anchors or signs)",
  },
  {
    id: "luxury",
    name: "Luxury",
    blurb: "Rich materials, statement pieces",
    swatches: ["#1d1d1f", "#c5a572", "#e9e3d8"],
    prompt:
      "high-end luxury contemporary: velvet and leather upholstery, marble and brass accent tables, layered lighting, plush wool rug, curated sculptural decor, sophisticated palette of ivory, taupe, black and gold",
  },
  {
    id: "industrial",
    name: "Industrial",
    blurb: "Leather, metal, reclaimed wood",
    swatches: ["#3a3a3a", "#8c5e3c", "#b7b2a8"],
    prompt:
      "industrial loft: cognac leather sofa, reclaimed wood and black steel tables, vintage-style rug, metal and Edison-style lamps, charcoal, rust and warm wood tones",
  },
  {
    id: "traditional",
    name: "Transitional",
    blurb: "Classic comfort with a fresh touch",
    swatches: ["#ece6da", "#4a5a6a", "#a68a64"],
    prompt:
      "transitional: classic rolled-arm or track-arm sofa, upholstered chairs, wood furniture in medium tones, traditional-patterned rug in soft colors, symmetrical lamps, framed landscape art, navy and cream accents",
  },
  {
    id: "minimalist",
    name: "Minimalist",
    blurb: "Few pieces, lots of space",
    swatches: ["#fafafa", "#d4d0c8", "#1a1a1a"],
    prompt:
      "minimalist: only essential pieces with simple geometric forms, monochrome white, stone and black palette, hidden storage, one sculptural object, lots of open floor, calm and gallery-like",
  },
  {
    id: "bohemian",
    name: "Boho",
    blurb: "Layered textiles, plants, earthy tones",
    swatches: ["#d9b99b", "#a4502b", "#5f7a4e"],
    prompt:
      "tasteful bohemian: layered vintage-style rugs, rattan and cane furniture, terracotta, rust and olive textiles, macrame and woven wall decor, many potted plants, warm and collected but not cluttered",
  },
];

export const STYLE_IDS = STYLES.map((s) => s.id) as [string, ...string[]];

export function getStyle(id: string): StylePreset {
  return STYLES.find((s) => s.id === id) ?? STYLES[0]!;
}

export function isRoomType(v: string | null | undefined): v is RoomType {
  return !!v && (ROOM_TYPES as readonly string[]).includes(v);
}
