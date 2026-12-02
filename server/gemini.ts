import { GoogleGenAI, Type } from '@google/genai';
import type {
  DailyBriefResponse,
  DailyLuckyColour,
  DetectedWardrobeCandidate,
  FormalityLevel,
  GarmentPattern,
  GarmentStyle,
  OccasionType,
  RecommendedOutfit,
  ScoringWeights,
  SeasonType,
  UserProfile,
  WardrobeCategory,
  WardrobeItem,
  WardrobeSubCategory,
  WeatherCondition,
} from '../src/types.ts';
import { SUBCATEGORIES_BY_CATEGORY } from '../src/types.ts';
import {
  addDaysToIsoDate,
  computeOutfitScores,
  doesItemMatchColour,
  wardrobeHasColourMatch,
} from '../src/utils/colorMath.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isNonRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('not configured')
  );
}

function isTransientOrFallbackError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const status = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
  return (
    status === 503 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 504 ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('429') ||
    msg.includes('timeout') ||
    msg.includes('econnreset')
  );
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || 'AI request failed.');
  let extractedMsg = raw;
  let code = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
  let apiStatus = '';

  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { code?: number; message?: string; status?: string };
        message?: string;
      };
      if (parsed?.error) {
        code = parsed.error.code ?? code;
        apiStatus = parsed.error.status ?? '';
        extractedMsg = parsed.error.message || extractedMsg;
      } else if (parsed?.message) {
        extractedMsg = parsed.message;
      }
    } catch {
      // keep raw string
    }
  }

  const lower = `${extractedMsg} ${apiStatus}`.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('not configured')) {
    return {
      status: 500,
      message: 'AI service key error. Please verify GEMINI_API_KEY in the Settings > Secrets panel.',
    };
  }
  if (code === 503 || lower.includes('unavailable') || lower.includes('high demand') || lower.includes('overloaded')) {
    return {
      status: 429,
      message:
        'The AI styling engine is temporarily experiencing high demand. Please wait a few seconds and try again.',
    };
  }
  if (code === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'AI rate limit reached temporarily. Please wait a moment and try again, or check your API quota in Settings > Secrets.',
    };
  }
  if (code === 404 || lower.includes('not_found')) {
    return {
      status: 500,
      message: 'The AI model is temporarily unavailable. Please try again shortly.',
    };
  }

  return {
    status: 500,
    message: extractedMsg || 'AI service encountered an unexpected error. Please try again.',
  };
}

const GEMINI_MODEL_CHAIN = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;

async function generateWithModelFallback<T>(callWithModel: (model: string) => Promise<T>): Promise<T> {
  let lastError: unknown;

  for (const model of GEMINI_MODEL_CHAIN) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await callWithModel(model);
      } catch (err) {
        lastError = err;
        if (isNonRetryableError(err)) {
          throw err;
        }
        if (!isTransientOrFallbackError(err)) {
          throw err;
        }
        if (attempt < 2) {
          const jitter = Math.floor(Math.random() * 250);
          await new Promise((r) => setTimeout(r, 700 + jitter));
        }
      }
    }
  }

  throw lastError;
}

function normalizeHex(hex: string, fallback = '#52734D'): string {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (/^[0-9A-Fa-f]{6}$/.test(clean)) {
    return `#${clean.toUpperCase()}`;
  }
  if (/^[0-9A-Fa-f]{3}$/.test(clean)) {
    const expanded = clean
      .split('')
      .map((c) => c + c)
      .join('')
      .toUpperCase();
    return `#${expanded}`;
  }
  return fallback;
}

function parseModelJson<T>(rawText: string): T {
  let cleaned = (rawText || '').trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  }
  return JSON.parse(cleaned) as T;
}

function filterOwnedAccessorySuggestions(
  rawSuggestions: string[] | undefined,
  ownedAccessories: WardrobeItem[],
  luckyColour: Pick<DailyLuckyColour, 'primaryColour' | 'secondaryColour'>
): string[] {
  if (ownedAccessories.length === 0) return [];
  const matching = ownedAccessories.filter(
    (acc) =>
      doesItemMatchColour(acc, luckyColour.primaryColour) ||
      doesItemMatchColour(acc, luckyColour.secondaryColour)
  );
  if (matching.length > 0) {
    return matching.slice(0, 3).map((a) => a.name);
  }
  const normalizedSuggestions = (rawSuggestions || []).map((s) => s.toLowerCase());
  const byHint = ownedAccessories.filter((acc) =>
    normalizedSuggestions.some(
      (hint) =>
        hint.includes(acc.subCategory.toLowerCase()) ||
        acc.name.toLowerCase().includes(hint)
    )
  );
  return byHint.slice(0, 3).map((a) => a.name);
}

function buildLuckyColourObject(
  raw: {
    primaryName: string;
    primaryHex: string;
    secondaryName: string;
    secondaryHex: string;
    avoidName: string;
    avoidHex: string;
    avoidReason: string;
    neutralSupporting: { name: string; hex: string }[];
    recommendedFor: string[];
    recommendedAccessories: string[];
    planetaryInfluence: string;
    horoscopeSummary: string;
    explanation: string;
    confidenceScore: number;
  },
  date: string,
  profile: UserProfile,
  ownedAccessories: WardrobeItem[] = []
): DailyLuckyColour {
  const primaryHex = normalizeHex(raw.primaryHex, '#52734D');
  const secondaryHex = normalizeHex(raw.secondaryHex, '#D8C7A5');
  const avoidHex = normalizeHex(raw.avoidHex, '#991B1B');
  const neutrals = (raw.neutralSupporting || []).slice(0, 3).map((n) => ({
    name: n.name,
    hex: normalizeHex(n.hex, '#F4F0E6'),
  }));
  if (neutrals.length === 0) {
    neutrals.push({ name: 'Cream', hex: '#F4F0E6' }, { name: 'Warm Sand', hex: '#D8C7A5' });
  }
  const confScore = Math.max(74, Math.min(97, Math.round(raw.confidenceScore || 88)));
  const confidenceLabel: DailyLuckyColour['confidenceLabel'] =
    confScore >= 88 ? 'High Alignment' : confScore >= 80 ? 'Strong Alignment' : 'Moderate Alignment';

  const primaryColour = { name: raw.primaryName, hex: primaryHex };
  const secondaryColour = { name: raw.secondaryName, hex: secondaryHex };

  return {
    date,
    zodiacSign: profile.zodiacSign,
    astrologySystem: profile.astrologySystem,
    primaryColour,
    secondaryColour,
    avoidColour: {
      name: raw.avoidName,
      hex: avoidHex,
      reason: raw.avoidReason,
    },
    neutralSupporting: neutrals,
    suggestedPalette: [primaryHex, secondaryHex, ...neutrals.map((n) => n.hex)].slice(0, 4),
    recommendedFor: (raw.recommendedFor || ['Confidence', 'Focus', 'Positive energy']).slice(0, 4),
    recommendedAccessories: filterOwnedAccessorySuggestions(
      raw.recommendedAccessories,
      ownedAccessories,
      { primaryColour, secondaryColour }
    ),
    planetaryInfluence: raw.planetaryInfluence,
    horoscopeSummary: raw.horoscopeSummary,
    explanation: raw.explanation,
    confidenceScore: confScore,
    confidenceLabel,
  };
}

export interface RawOutfitSuggestion {
  title: string;
  upperItemId: string;
  layerItemId: string;
  lowerItemId: string;
  footwearItemId: string;
  accessoryItemIds: string[];
  reasons: string[];
  colourHarmonyNote: string;
  stylingNote: string;
}

export function verifyOutfitsFromUploadedWardrobe(
  rawOutfits: RawOutfitSuggestion[] | undefined,
  wardrobe: WardrobeItem[],
  luckyColour: DailyLuckyColour,
  context: {
    occasion: OccasionType;
    weather: WeatherCondition;
    season: SeasonType;
  },
  scoringWeights: ScoringWeights,
  maxOutfits: number
): RecommendedOutfit[] {
  const availableItems = wardrobe.filter((item) => !item.inLaundry);
  const uppers = availableItems.filter((i) => i.category === 'upper');
  const lowers = availableItems.filter((i) => i.category === 'lower');
  const footwear = availableItems.filter((i) => i.category === 'footwear');

  if (uppers.length === 0 || lowers.length === 0 || footwear.length === 0) {
    return [];
  }

  if (!wardrobeHasColourMatch(availableItems, luckyColour)) {
    return [];
  }

  const itemById = new Map(availableItems.map((i) => [i.id, i]));
  const seenCombos = new Set<string>();
  const verifiedOutfits: RecommendedOutfit[] = [];

  for (const raw of rawOutfits || []) {
    if (verifiedOutfits.length >= maxOutfits) break;

    const upperItem = itemById.get(raw.upperItemId);
    const lowerItem = itemById.get(raw.lowerItemId);
    const footwearItem = itemById.get(raw.footwearItemId);

    // Never substitute or hallucinate garments outside the user's uploaded ready wardrobe
    if (
      !upperItem ||
      upperItem.category !== 'upper' ||
      !lowerItem ||
      lowerItem.category !== 'lower' ||
      !footwearItem ||
      footwearItem.category !== 'footwear'
    ) {
      continue;
    }

    const layerCandidate = raw.layerItemId ? itemById.get(raw.layerItemId) : undefined;
    const layerItem =
      layerCandidate && layerCandidate.category === 'upper' && layerCandidate.id !== upperItem.id
        ? layerCandidate
        : null;

    const validAccIds = Array.from(
      new Set(
        (raw.accessoryItemIds || [])
          .map((id) => itemById.get(id))
          .filter((it): it is WardrobeItem => Boolean(it && it.category === 'accessories'))
          .map((it) => it.id)
      )
    ).slice(0, 3);

    const accItems = validAccIds
      .map((id) => itemById.get(id))
      .filter((it): it is WardrobeItem => Boolean(it));

    const outfitItems = [upperItem, layerItem, lowerItem, footwearItem, ...accItems].filter(
      (it): it is WardrobeItem => Boolean(it)
    );

    // Ensure this outfit actually includes at least one uploaded garment matching today's colour
    const matchesLuckyColour = outfitItems.some(
      (it) =>
        doesItemMatchColour(it, luckyColour.primaryColour) ||
        doesItemMatchColour(it, luckyColour.secondaryColour)
    );
    if (!matchesLuckyColour) {
      continue;
    }

    const comboKey = `${upperItem.id}|${layerItem?.id ?? ''}|${lowerItem.id}|${footwearItem.id}`;
    if (seenCombos.has(comboKey)) {
      continue;
    }
    seenCombos.add(comboKey);

    const scores = computeOutfitScores(
      {
        upper: upperItem,
        layer: layerItem,
        lower: lowerItem,
        footwear: footwearItem,
        accessories: accItems,
      },
      luckyColour,
      context,
      scoringWeights
    );

    const idx = verifiedOutfits.length;
    const safeReasons =
      Array.isArray(raw.reasons) && raw.reasons.length > 0
        ? raw.reasons.slice(0, 4)
        : [
            `Pairs your uploaded ${upperItem.name} with ${lowerItem.name} for ${context.occasion}.`,
            `Aligned with today's ${luckyColour.primaryColour.name} palette.`,
          ];

    verifiedOutfits.push({
      id: `outfit-${idx + 1}`,
      title: raw.title || `Curated Look 0${idx + 1}`,
      upperItemId: upperItem.id,
      layerItemId: layerItem?.id ?? null,
      lowerItemId: lowerItem.id,
      footwearItemId: footwearItem.id,
      accessoryItemIds: validAccIds,
      scores,
      reasons: safeReasons,
      stylingNote:
        raw.stylingNote ||
        `Styled exclusively from your uploaded wardrobe using ${upperItem.name} and ${footwearItem.name}.`,
      colourHarmonyNote:
        raw.colourHarmonyNote ||
        `${upperItem.colorName} and ${lowerItem.colorName} complement today's ${luckyColour.primaryColour.name} guidance.`,
    });
  }

  verifiedOutfits.sort((a, b) => b.scores.overall - a.scores.overall);
  return verifiedOutfits;
}

export async function generateDailyAndTomorrowBrief(
  profile: UserProfile,
  wardrobe: WardrobeItem[],
  params: {
    date: string;
    occasion: OccasionType;
    weather: WeatherCondition;
    season: SeasonType;
    tone?: string;
    maxOutfits?: number;
  },
  scoringWeights: ScoringWeights
): Promise<DailyBriefResponse> {
  const ai = getGeminiClient();
  const tomorrowDate = addDaysToIsoDate(params.date, 1);
  const availableItems = wardrobe.filter((item) => !item.inLaundry);
  const uppers = availableItems.filter((i) => i.category === 'upper');
  const lowers = availableItems.filter((i) => i.category === 'lower');
  const footwear = availableItems.filter((i) => i.category === 'footwear');
  const accessories = availableItems.filter((i) => i.category === 'accessories');

  const canBuildOutfit = uppers.length > 0 && lowers.length > 0 && footwear.length > 0;
  const desiredCount = Math.max(1, Math.min(5, params.maxOutfits ?? 4));
  const compactInventory = availableItems.map((item) => ({
    id: item.id,
    name: item.name,
    category: item.category,
    subCategory: item.subCategory,
    colorName: item.colorName,
    colorHex: item.colorHex,
    pattern: item.pattern,
    fabric: item.fabric,
    style: item.style,
    formality: item.formality,
    occasions: item.occasions,
    seasons: item.seasons,
  }));

  const task2Instructions = canBuildOutfit
    ? `TASK 2: Recommend up to ${desiredCount} distinct outfits for TODAY (${params.date}) tailored for:
- Occasion: ${params.occasion}
- Weather: ${params.weather}
- Season: ${params.season}

STRICT UPLOADED-WARDROBE & COLOUR-MATCH LOCK:
1. Determine "todayColour" and "tomorrowColour" purely from the user's astrology profile and dates — NEVER alter the astrological lucky colour to fit the wardrobe.
2. You MUST ONLY choose item IDs verbatim from this exact uploaded user wardrobe array. NEVER invent, substitute, or suggest any garment or accessory not listed below:
${JSON.stringify(compactInventory)}
3. Every suggested outfit MUST contain at least one uploaded garment matching today's "todayColour" (primaryName/primaryHex or secondaryName/secondaryHex).
4. If NO uploaded garments in the wardrobe match today's lucky colour palette, or no suitable upper + lower + footwear outfit is available in the uploaded wardrobe, you MUST return "outfits": [] so ONLY today's colour guidance is given.

For each outfit (when matching items exist):
- title (short editorial look name)
- upperItemId (must have category === "upper")
- layerItemId (optional upper Blazer/Jacket/Sweater/Hoodie distinct from upperItemId, or "")
- lowerItemId (must have category === "lower")
- footwearItemId (must have category === "footwear")
- accessoryItemIds (0 to 3 IDs with category === "accessories" from the wardrobe, or [])
- reasons (3 short bullet strings explaining why it matches today's horoscope & occasion)
- colourHarmonyNote & stylingNote referencing exact item names.`
    : `TASK 2: The user's uploaded ready wardrobe does not currently have at least one Upper Wear, Lower Wear, and Footwear item.
STRICT RULE: You MUST return "outfits": [] (empty array). Do NOT invent or suggest any outfits or garments; provide ONLY "todayColour" and "tomorrowColour" guidance.`;

  const prompt = `You are AstroColour, a luxury fashion stylist and astrological colour advisor (${params.tone || 'Editorial Luxury'}).

USER ASTROLOGICAL & STYLE PROFILE:
- Zodiac Sign: ${profile.zodiacSign}
- Astrology System: ${profile.astrologySystem}
- Birth Date: ${profile.birthDate} | Birth Time: ${profile.birthTime || 'N/A'} | Birth Place: ${profile.birthLocation || 'N/A'}
- Preferred Style: ${profile.preferredStyle} | Skin Undertone: ${profile.skinUndertone || 'Neutral'}
- Today's Date: ${params.date}
- Tomorrow's Date: ${tomorrowDate}

TASK 1: Generate BOTH "todayColour" (${params.date}) and "tomorrowColour" (${tomorrowDate}).
For each day include:
- primaryName & primaryHex (refined wearable fashion shade)
- secondaryName & secondaryHex
- avoidName, avoidHex, avoidReason (colour to minimize today)
- neutralSupporting (2-3 neutral shades with name & hex)
- recommendedFor (3-4 short tags like "Confidence", "Career", "Clarity")
- recommendedAccessories (${accessories.length > 0 ? 'names from owned accessories if relevant, otherwise []' : '[] — return empty array because no accessories are uploaded'})
- planetaryInfluence, horoscopeSummary, explanation (presented as lifestyle & entertainment guidance, not guaranteed prediction), confidenceScore (75-96).

${task2Instructions}`;

  const luckyColourSchema = {
    type: Type.OBJECT,
    properties: {
      primaryName: { type: Type.STRING },
      primaryHex: { type: Type.STRING },
      secondaryName: { type: Type.STRING },
      secondaryHex: { type: Type.STRING },
      avoidName: { type: Type.STRING },
      avoidHex: { type: Type.STRING },
      avoidReason: { type: Type.STRING },
      neutralSupporting: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            hex: { type: Type.STRING },
          },
          required: ['name', 'hex'],
        },
      },
      recommendedFor: { type: Type.ARRAY, items: { type: Type.STRING } },
      recommendedAccessories: { type: Type.ARRAY, items: { type: Type.STRING } },
      planetaryInfluence: { type: Type.STRING },
      horoscopeSummary: { type: Type.STRING },
      explanation: { type: Type.STRING },
      confidenceScore: { type: Type.INTEGER },
    },
    required: [
      'primaryName',
      'primaryHex',
      'secondaryName',
      'secondaryHex',
      'avoidName',
      'avoidHex',
      'avoidReason',
      'neutralSupporting',
      'recommendedFor',
      'recommendedAccessories',
      'planetaryInfluence',
      'horoscopeSummary',
      'explanation',
      'confidenceScore',
    ],
  };

  const response = await generateWithModelFallback((model) =>
    ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction:
          'Output valid JSON strictly matching the schema. Only select garment IDs verbatim from the provided uploaded wardrobe inventory, and return outfits: [] whenever no uploaded garments match todayColour.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            todayColour: luckyColourSchema,
            tomorrowColour: luckyColourSchema,
            outfits: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  upperItemId: { type: Type.STRING },
                  layerItemId: { type: Type.STRING },
                  lowerItemId: { type: Type.STRING },
                  footwearItemId: { type: Type.STRING },
                  accessoryItemIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  reasons: { type: Type.ARRAY, items: { type: Type.STRING } },
                  colourHarmonyNote: { type: Type.STRING },
                  stylingNote: { type: Type.STRING },
                },
                required: [
                  'title',
                  'upperItemId',
                  'layerItemId',
                  'lowerItemId',
                  'footwearItemId',
                  'accessoryItemIds',
                  'reasons',
                  'colourHarmonyNote',
                  'stylingNote',
                ],
              },
            },
          },
          required: ['todayColour', 'tomorrowColour', 'outfits'],
        },
      },
    })
  );

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Empty response received from AstroColour recommendation engine.');
  }

  const parsed = parseModelJson<{
    todayColour: Parameters<typeof buildLuckyColourObject>[0];
    tomorrowColour: Parameters<typeof buildLuckyColourObject>[0];
    outfits: RawOutfitSuggestion[];
  }>(rawText);

  const luckyColour = buildLuckyColourObject(parsed.todayColour, params.date, profile, accessories);
  const tomorrowColour = buildLuckyColourObject(
    parsed.tomorrowColour,
    tomorrowDate,
    profile,
    accessories
  );

  const verifiedOutfits = verifyOutfitsFromUploadedWardrobe(
    parsed.outfits,
    availableItems,
    luckyColour,
    { occasion: params.occasion, weather: params.weather, season: params.season },
    scoringWeights,
    desiredCount
  );

  return {
    date: params.date,
    tomorrowDate,
    context: {
      occasion: params.occasion,
      weather: params.weather,
      season: params.season,
    },
    luckyColour,
    tomorrowColour,
    outfits: verifiedOutfits,
    scoringWeights,
    verifiedInventoryOnly: true,
    generatedAt: new Date().toISOString(),
  };
}

export async function extractMultipleGarmentsWithGemini(
  base64Data: string,
  mimeType: string
): Promise<DetectedWardrobeCandidate[]> {
  const ai = getGeminiClient();

  const prompt = `Analyze this wardrobe or clothing photograph carefully.
Detect EVERY individual visible clothing item, pair of shoes, and accessory separately (do NOT merge multiple hanging shirts, folded trousers, or pairs of shoes into one item).

For EACH distinct visible item, return:
- name: clear descriptive name (e.g., "White Oxford Shirt", "Olive Linen Shirt", "Tan Chinos", "Brown Penny Loafers")
- category: one of "upper", "lower", "footwear", "accessories"
- subCategory: one of:
  - upper: "Formal Shirt", "Casual Shirt", "Oxford Shirt", "Linen Shirt", "T-Shirt", "Polo T-Shirt", "Sweatshirt", "Hoodie", "Sweater", "Jacket", "Blazer", "Kurta", "Ethnic Wear"
  - lower: "Formal Trousers", "Chinos", "Jeans", "Casual Trousers", "Shorts", "Joggers", "Cargo Pants"
  - footwear: "Formal Shoes", "Oxford Shoes", "Derby Shoes", "Loafers", "Sneakers", "Casual Shoes", "Boots", "Sandals", "Slippers"
  - accessories: "Watch", "Belt", "Sunglasses", "Wallet", "Bracelet", "Tie", "Pocket Square", "Bag"
- colorName: accurate primary colour name
- colorHex: accurate 6-character hex code matching the garment's real visual colour
- secondaryColor: optional secondary colour or ""
- pattern: "Solid", "Striped", "Checked", "Printed", or "Textured"
- fabric: estimated material (e.g., "Cotton", "Linen", "Wool", "Leather", "Suede", "Denim")
- style: "Formal", "Casual", "Smart Casual", "Ethnic", "Streetwear", or "Athletic"
- formality: "Casual", "Smart Casual", "Business", "Formal", or "Athletic"
- formalityScore: integer 1-10
- versatilityScore: integer 1-10
- occasions: array of suitable occasions from ["Office", "Business Meeting", "Casual", "College", "Date", "Party", "Wedding", "Travel", "Dinner", "Gym", "Festival", "Special Event", "Interview"]
- seasons: array from ["Spring", "Summer", "Autumn", "Winter", "Monsoon"]
- matchingColours: 2-3 complementary colour names
- matchingNotes: short 1-sentence pairing advice
- boundingBox: [ymin, xmin, ymax, xmax] normalized integers 0 to 1000 tightly enclosing that individual garment or shoe pair
- confidence: integer 60 to 99`;

  const response = await generateWithModelFallback((model) =>
    ai.models.generateContent({
      model,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  category: { type: Type.STRING },
                  subCategory: { type: Type.STRING },
                  colorName: { type: Type.STRING },
                  colorHex: { type: Type.STRING },
                  secondaryColor: { type: Type.STRING },
                  pattern: { type: Type.STRING },
                  fabric: { type: Type.STRING },
                  style: { type: Type.STRING },
                  formality: { type: Type.STRING },
                  formalityScore: { type: Type.INTEGER },
                  versatilityScore: { type: Type.INTEGER },
                  occasions: { type: Type.ARRAY, items: { type: Type.STRING } },
                  seasons: { type: Type.ARRAY, items: { type: Type.STRING } },
                  matchingColours: { type: Type.ARRAY, items: { type: Type.STRING } },
                  matchingNotes: { type: Type.STRING },
                  boundingBox: { type: Type.ARRAY, items: { type: Type.INTEGER } },
                  confidence: { type: Type.INTEGER },
                },
                required: [
                  'name',
                  'category',
                  'subCategory',
                  'colorName',
                  'colorHex',
                  'pattern',
                  'fabric',
                  'style',
                  'formality',
                  'formalityScore',
                  'versatilityScore',
                  'occasions',
                  'seasons',
                  'matchingColours',
                  'matchingNotes',
                  'boundingBox',
                  'confidence',
                ],
              },
            },
          },
          required: ['items'],
        },
      },
    })
  );

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Could not extract garments from the uploaded image.');
  }

  const parsed = parseModelJson<{ items: Partial<DetectedWardrobeCandidate>[] }>(text);
  const validCategories: WardrobeCategory[] = ['upper', 'lower', 'footwear', 'accessories'];

  return (parsed.items || []).map((item, idx) => {
    const category: WardrobeCategory = validCategories.includes(item.category as WardrobeCategory)
      ? (item.category as WardrobeCategory)
      : 'upper';
    const allowedSubs = SUBCATEGORIES_BY_CATEGORY[category];
    const subCategory: WardrobeSubCategory = allowedSubs.includes(
      item.subCategory as WardrobeSubCategory
    )
      ? (item.subCategory as WardrobeSubCategory)
      : allowedSubs[0];

    let box: [number, number, number, number] = [0, 0, 1000, 1000];
    if (Array.isArray(item.boundingBox) && item.boundingBox.length === 4) {
      const y1 = Math.max(0, Math.min(980, Number(item.boundingBox[0]) || 0));
      const x1 = Math.max(0, Math.min(980, Number(item.boundingBox[1]) || 0));
      const y2 = Math.max(y1 + 20, Math.min(1000, Number(item.boundingBox[2]) || 1000));
      const x2 = Math.max(x1 + 20, Math.min(1000, Number(item.boundingBox[3]) || 1000));
      box = [y1, x1, y2, x2];
    }

    return {
      tempId: `det-${Date.now()}-${idx}`,
      name: item.name || `${item.colorName || 'Wardrobe'} ${subCategory}`,
      category,
      subCategory,
      colorName: item.colorName || 'Neutral',
      colorHex: normalizeHex(item.colorHex || '#52734D', '#52734D'),
      secondaryColor: item.secondaryColor || undefined,
      pattern: (['Solid', 'Striped', 'Checked', 'Printed', 'Textured'].includes(
        item.pattern || ''
      )
        ? item.pattern
        : 'Solid') as GarmentPattern,
      fabric: item.fabric || 'Cotton',
      style: (['Formal', 'Casual', 'Smart Casual', 'Ethnic', 'Streetwear', 'Athletic'].includes(
        item.style || ''
      )
        ? item.style
        : 'Smart Casual') as GarmentStyle,
      formality: (['Casual', 'Smart Casual', 'Business', 'Formal', 'Athletic'].includes(
        item.formality || ''
      )
        ? item.formality
        : 'Smart Casual') as FormalityLevel,
      formalityScore: Math.max(1, Math.min(10, Number(item.formalityScore) || 6)),
      versatilityScore: Math.max(1, Math.min(10, Number(item.versatilityScore) || 7)),
      occasions: (Array.isArray(item.occasions) && item.occasions.length > 0
        ? item.occasions
        : ['Office', 'Casual']) as OccasionType[],
      seasons: (Array.isArray(item.seasons) && item.seasons.length > 0
        ? item.seasons
        : ['Spring', 'Autumn']) as SeasonType[],
      matchingColours: Array.isArray(item.matchingColours) ? item.matchingColours : ['Cream', 'Navy'],
      matchingNotes: item.matchingNotes || 'Pairs easily with neutral wardrobe staples.',
      boundingBox: box,
      confidence: Math.max(60, Math.min(99, Number(item.confidence) || 88)),
    };
  });
}

export async function searchWardrobeWithGemini(
  query: string,
  wardrobe: WardrobeItem[]
): Promise<{ matchedIds: string[]; summary: string }> {
  const ai = getGeminiClient();
  const compact = wardrobe.map((w) => ({
    id: w.id,
    name: w.name,
    category: w.category,
    subCategory: w.subCategory,
    colorName: w.colorName,
    pattern: w.pattern,
    fabric: w.fabric,
    style: w.style,
    formality: w.formality,
    occasions: w.occasions,
    seasons: w.seasons,
    matchingColours: w.matchingColours,
  }));

  const response = await generateWithModelFallback((model) =>
    ai.models.generateContent({
      model,
      contents: `User Wardrobe Search Query: "${query}"
Select ONLY item IDs from this owned wardrobe that accurately match the user's request (including colour matching requests like "clothes matching olive green" or occasion requests like "outfits for a party"):
${JSON.stringify(compact)}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            matchedIds: { type: Type.ARRAY, items: { type: Type.STRING } },
            summary: { type: Type.STRING },
          },
          required: ['matchedIds', 'summary'],
        },
      },
    })
  );

  const parsed = parseModelJson<{
    matchedIds?: string[];
    summary?: string;
  }>((response.text ?? '{}').trim());
  const validSet = new Set(wardrobe.map((w) => w.id));
  const matchedIds = (parsed.matchedIds || []).filter((id) => validSet.has(id));
  return {
    matchedIds,
    summary: parsed.summary || `Found ${matchedIds.length} matching pieces in your wardrobe.`,
  };
}
