import type {
  DailyLuckyColour,
  OccasionType,
  OutfitScoreBreakdown,
  ScoringWeights,
  SeasonType,
  WardrobeItem,
  WeatherCondition,
  ZodiacSign,
} from '../types.ts';

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  horoscopeMatch: 25,
  colourHarmony: 25,
  occasionSuitability: 20,
  styleCompatibility: 15,
  footwearCompatibility: 10,
  accessoryCompatibility: 5,
};

interface RGB {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): RGB {
  const cleaned = hex.replace('#', '').trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) {
    return { r: 120, g: 120, b: 120 };
  }
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHsl(rgb: RGB): { h: number; s: number; l: number } {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return { h: h * 360, s: s * 100, l: l * 100 };
}

export function colorDistance(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db);
}

export function isNeutralHex(hex: string): boolean {
  const { s, l } = rgbToHsl(hexToRgb(hex));
  return s < 20 || l > 88 || l < 14;
}

export function scoreColourMatch(itemHex: string, paletteHexes: string[]): number {
  if (paletteHexes.length === 0) return 75;
  const distances = paletteHexes.map((p, idx) => {
    const dist = colorDistance(itemHex, p);
    const weight = idx === 0 ? 1 : idx === 1 ? 0.94 : 0.88;
    const raw = Math.max(0, 100 - (dist / 255) * 115);
    return raw * weight;
  });
  const best = Math.max(...distances);
  if (isNeutralHex(itemHex)) {
    return Math.round(Math.max(best, 78));
  }
  return Math.round(Math.min(100, Math.max(45, best)));
}

const COLOR_KEYWORDS = new Set([
  'red',
  'crimson',
  'scarlet',
  'burgundy',
  'maroon',
  'wine',
  'rust',
  'terracotta',
  'coral',
  'salmon',
  'rose',
  'pink',
  'blush',
  'magenta',
  'orange',
  'amber',
  'peach',
  'apricot',
  'tangerine',
  'yellow',
  'gold',
  'mustard',
  'ochre',
  'saffron',
  'green',
  'olive',
  'sage',
  'emerald',
  'forest',
  'mint',
  'lime',
  'moss',
  'jade',
  'teal',
  'turquoise',
  'cyan',
  'aqua',
  'blue',
  'navy',
  'cobalt',
  'indigo',
  'sky',
  'denim',
  'slate',
  'purple',
  'violet',
  'lavender',
  'lilac',
  'plum',
  'mauve',
  'brown',
  'tan',
  'camel',
  'cognac',
  'khaki',
  'sand',
  'beige',
  'taupe',
  'chocolate',
  'espresso',
  'umber',
  'cream',
  'ivory',
  'white',
  'chalk',
  'ecru',
  'grey',
  'gray',
  'charcoal',
  'silver',
  'black',
  'obsidian',
  'onyx',
]);

function extractColourKeywords(label: string | undefined): Set<string> {
  if (!label) return new Set();
  const words = label
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  return new Set(words.filter((w) => COLOR_KEYWORDS.has(w)));
}

export function doesItemMatchColour(
  item: Pick<WardrobeItem, 'colorName' | 'secondaryColor' | 'colorHex'>,
  target: { name: string; hex: string }
): boolean {
  const targetKeywords = extractColourKeywords(target.name);
  const itemKeywords = extractColourKeywords(`${item.colorName} ${item.secondaryColor || ''}`);
  for (const kw of targetKeywords) {
    if (itemKeywords.has(kw)) {
      return true;
    }
  }

  const dist = colorDistance(item.colorHex, target.hex);
  const itemHsl = rgbToHsl(hexToRgb(item.colorHex));
  const targetHsl = rgbToHsl(hexToRgb(target.hex));

  const targetAchromatic = targetHsl.s < 10 || targetHsl.l > 92 || targetHsl.l < 10;
  const itemAchromatic = itemHsl.s < 10 || itemHsl.l > 92 || itemHsl.l < 10;

  if (targetAchromatic) {
    return itemAchromatic && dist <= 52;
  }
  if (itemAchromatic) {
    return false;
  }

  const rawHueDiff = Math.abs(itemHsl.h - targetHsl.h);
  const hueDiff = Math.min(rawHueDiff, 360 - rawHueDiff);
  return dist <= 72 && hueDiff <= 34;
}

export function wardrobeHasColourMatch(
  items: WardrobeItem[],
  luckyColour: Pick<DailyLuckyColour, 'primaryColour' | 'secondaryColour'>
): boolean {
  const ready = items.filter((it) => !it.inLaundry);
  return ready.some(
    (it) =>
      doesItemMatchColour(it, luckyColour.primaryColour) ||
      doesItemMatchColour(it, luckyColour.secondaryColour)
  );
}

export function computeOutfitScores(
  items: {
    upper?: WardrobeItem;
    layer?: WardrobeItem | null;
    lower?: WardrobeItem;
    footwear?: WardrobeItem;
    accessories: WardrobeItem[];
  },
  luckyColour: DailyLuckyColour,
  context: {
    occasion: OccasionType;
    weather: WeatherCondition;
    season: SeasonType;
  },
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS
): OutfitScoreBreakdown {
  const allItems = [
    items.upper,
    items.layer ?? undefined,
    items.lower,
    items.footwear,
    ...items.accessories,
  ].filter((x): x is WardrobeItem => Boolean(x));

  if (allItems.length === 0) {
    return {
      overall: 0,
      horoscopeMatch: 0,
      colourHarmony: 0,
      occasionSuitability: 0,
      styleCompatibility: 0,
      footwearCompatibility: 0,
      accessoryCompatibility: 0,
    };
  }

  const palette = [
    luckyColour.primaryColour.hex,
    luckyColour.secondaryColour.hex,
    ...luckyColour.neutralSupporting.map((n) => n.hex),
  ];

  // 1. Horoscope Match
  const primaryMatches = allItems.map((it) => {
    const d = colorDistance(it.colorHex, luckyColour.primaryColour.hex);
    return Math.round(Math.max(42, Math.min(100, 100 - (d / 255) * 108)));
  });
  const bestPrimary = Math.max(...primaryMatches);
  const avgPaletteMatch =
    allItems.reduce((acc, it) => acc + scoreColourMatch(it.colorHex, palette), 0) /
    allItems.length;
  const avoidPenalty = allItems.some(
    (it) => colorDistance(it.colorHex, luckyColour.avoidColour.hex) < 42
  )
    ? 12
    : 0;
  const horoscopeMatch = Math.max(
    45,
    Math.min(99, Math.round(bestPrimary * 0.56 + avgPaletteMatch * 0.44 - avoidPenalty))
  );

  // 2. Colour Harmony
  const nonNeutrals = allItems.filter((it) => !isNeutralHex(it.colorHex));
  let compatibility = 93;
  if (nonNeutrals.length >= 2) {
    const hsls = nonNeutrals.map((it) => rgbToHsl(hexToRgb(it.colorHex)));
    let pairs = 0;
    let harmonySum = 0;
    for (let i = 0; i < hsls.length; i++) {
      for (let j = i + 1; j < hsls.length; j++) {
        pairs++;
        const diff = Math.abs(hsls[i].h - hsls[j].h);
        const hueGap = Math.min(diff, 360 - diff);
        if (hueGap <= 38 || (hueGap >= 148 && hueGap <= 195)) {
          harmonySum += 95;
        } else if (hueGap <= 80) {
          harmonySum += 86;
        } else {
          harmonySum += 74;
        }
      }
    }
    compatibility = Math.round(harmonySum / Math.max(1, pairs));
  }
  if (nonNeutrals.length > 3) {
    compatibility = Math.max(66, compatibility - (nonNeutrals.length - 3) * 7);
  }
  const colourHarmony = Math.min(99, Math.max(60, compatibility));

  // 3. Occasion Suitability
  const targetFormalityMap: Record<OccasionType, string[]> = {
    Office: ['Business', 'Smart Casual'],
    'Business Meeting': ['Business', 'Formal'],
    Casual: ['Casual', 'Smart Casual'],
    College: ['Casual', 'Smart Casual'],
    Date: ['Smart Casual', 'Business', 'Formal'],
    Party: ['Smart Casual', 'Formal', 'Casual'],
    Wedding: ['Formal', 'Business'],
    Travel: ['Casual', 'Athletic', 'Smart Casual'],
    Dinner: ['Smart Casual', 'Business', 'Formal'],
    Gym: ['Athletic', 'Casual'],
    Festival: ['Formal', 'Smart Casual', 'Casual'],
    'Special Event': ['Formal', 'Business', 'Smart Casual'],
    Interview: ['Formal', 'Business'],
  };
  const preferred = targetFormalityMap[context.occasion] || ['Smart Casual'];
  const occScores = allItems.map((it) => {
    const directOcc = it.occasions?.includes(context.occasion) ? 4 : 0;
    if (preferred[0] === it.formality) return Math.min(99, 94 + directOcc);
    if (preferred.includes(it.formality)) return Math.min(97, 87 + directOcc);
    if (
      (context.occasion === 'Interview' || context.occasion === 'Business Meeting') &&
      it.formality === 'Casual'
    ) {
      return 56;
    }
    return 75 + directOcc;
  });
  const occasionSuitability = Math.round(
    occScores.reduce((a, b) => a + b, 0) / occScores.length
  );

  // 4. Style Compatibility + Weather/Season
  const needsLayer =
    context.weather.includes('Cool') ||
    context.weather.includes('Cold') ||
    context.weather.includes('Rainy');
  const isWarm = context.weather.includes('Warm');
  let styleSum =
    allItems.reduce((acc, it) => {
      const seasonMatch = it.seasons.includes(context.season) ? 93 : 76;
      const fab = it.fabric.toLowerCase();
      let delta = 0;
      if (isWarm && (fab.includes('linen') || fab.includes('cotton'))) delta += 5;
      if (isWarm && fab.includes('wool')) delta -= 12;
      if (needsLayer && (fab.includes('wool') || fab.includes('suede') || fab.includes('denim') || fab.includes('twill'))) {
        delta += 4;
      }
      return acc + Math.min(99, Math.max(58, seasonMatch + delta));
    }, 0) / allItems.length;
  if (needsLayer && !items.layer && items.upper?.subCategory !== 'Sweater' && items.upper?.subCategory !== 'Hoodie') {
    styleSum -= 7;
  }
  const styleCompatibility = Math.round(Math.min(99, Math.max(58, styleSum)));

  // 5. Footwear Compatibility
  let footwearCompatibility = 88;
  if (items.footwear && items.lower) {
    const fForm = items.footwear.formality;
    const lForm = items.lower.formality;
    if (fForm === lForm) footwearCompatibility = 96;
    else if (
      (fForm === 'Smart Casual' && (lForm === 'Business' || lForm === 'Casual')) ||
      (fForm === 'Business' && (lForm === 'Formal' || lForm === 'Smart Casual'))
    ) {
      footwearCompatibility = 91;
    } else if (fForm === 'Athletic' && lForm === 'Formal') {
      footwearCompatibility = 58;
    } else {
      footwearCompatibility = 80;
    }
  }

  // 6. Accessory Compatibility
  let accessoryCompatibility = 82;
  if (items.accessories.length > 0) {
    const footHex = items.footwear?.colorHex;
    const leatherMatch = footHex
      ? items.accessories.some((a) => colorDistance(a.colorHex, footHex) < 68)
      : false;
    accessoryCompatibility = leatherMatch ? 95 : 88;
  }

  const totalWeight =
    weights.horoscopeMatch +
      weights.colourHarmony +
      weights.occasionSuitability +
      weights.styleCompatibility +
      weights.footwearCompatibility +
      weights.accessoryCompatibility || 100;

  const weighted =
    (horoscopeMatch * weights.horoscopeMatch +
      colourHarmony * weights.colourHarmony +
      occasionSuitability * weights.occasionSuitability +
      styleCompatibility * weights.styleCompatibility +
      footwearCompatibility * weights.footwearCompatibility +
      accessoryCompatibility * weights.accessoryCompatibility) /
    totalWeight;

  return {
    overall: Math.round(weighted),
    horoscopeMatch,
    colourHarmony,
    occasionSuitability,
    styleCompatibility,
    footwearCompatibility,
    accessoryCompatibility,
  };
}

export function getZodiacFromBirthDate(birthDate: string): ZodiacSign {
  const parts = birthDate.split('-').map(Number);
  if (parts.length < 3 || parts.some(Number.isNaN)) return 'Sagittarius';
  const month = parts[1];
  const day = parts[2];

  if ((month === 3 && day >= 21) || (month === 4 && day <= 19)) return 'Aries';
  if ((month === 4 && day >= 20) || (month === 5 && day <= 20)) return 'Taurus';
  if ((month === 5 && day >= 21) || (month === 6 && day <= 20)) return 'Gemini';
  if ((month === 6 && day >= 21) || (month === 7 && day <= 22)) return 'Cancer';
  if ((month === 7 && day >= 23) || (month === 8 && day <= 22)) return 'Leo';
  if ((month === 8 && day >= 23) || (month === 9 && day <= 22)) return 'Virgo';
  if ((month === 9 && day >= 23) || (month === 10 && day <= 22)) return 'Libra';
  if ((month === 10 && day >= 23) || (month === 11 && day <= 21)) return 'Scorpio';
  if ((month === 11 && day >= 22) || (month === 12 && day <= 21)) return 'Sagittarius';
  if ((month === 12 && day >= 22) || (month === 1 && day <= 19)) return 'Capricorn';
  if ((month === 1 && day >= 20) || (month === 2 && day <= 18)) return 'Aquarius';
  return 'Pisces';
}

export function addDaysToIsoDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function formatShortWeekdayDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatReadableDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
