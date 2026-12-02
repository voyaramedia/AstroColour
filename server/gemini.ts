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
import { addDaysToIsoDate, computeOutfitScores } from '../src/utils/colorMath.ts';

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
      status: 403,
      message: 'AI service key error. Please verify GEMINI_API_KEY in the Settings > Secrets panel.',
    };
  }
  if (code === 503 || lower.includes('unavailable') || lower.includes('high demand') || lower.includes('overloaded')) {
    return {
      status: 503,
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
      status: 502,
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
  const clean = (hex || '').trim();
  return /^#[0-9A-Fa-f]{6}$/.test(clean) ? clean.toUpperCase() : fallback;
}

function parseModelJson<T>(rawText: string): T {
  let cleaned = (rawText || '').trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  }
  return JSON.parse(cleaned) as T;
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
  profile: UserProfile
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

  return {
    date,
    zodiacSign: profile.zodiacSign,
    astrologySystem: profile.astrologySystem,
    primaryColour: { name: raw.primaryName, hex: primaryHex },
    secondaryColour: { name: raw.secondaryName, hex: secondaryHex },
    avoidColour: {
      name: raw.avoidName,
      hex: avoidHex,
      reason: raw.avoidReason,
    },
    neutralSupporting: neutrals,
    suggestedPalette: [primaryHex, secondaryHex, ...neutrals.map((n) => n.hex)].slice(0, 4),
    recommendedFor: (raw.recommendedFor || ['Confidence', 'Focus', 'Positive energy']).slice(0, 4),
    recommendedAccessories: (raw.recommendedAccessories || ['Warm leather watch', 'Minimal belt']).slice(0, 3),
    planetaryInfluence: raw.planetaryInfluence,
    horoscopeSummary: raw.horoscopeSummary,
    explanation: raw.explanation,
    confidenceScore: confScore,
    confidenceLabel,
  };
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

  if (uppers.length === 0 || lowers.length === 0 || footwear.length === 0) {
    throw new Error(
      `Your active wardrobe needs at least one ready piece in Upper Wear (${uppers.length}), Lower Wear (${lowers.length}), and Footwear (${footwear.length}) to build outfits.`
    );
  }

  const desiredCount = Math.max(3, Math.min(5, params.maxOutfits ?? 4));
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
- recommendedAccessories (2-3 accessory style ideas)
- planetaryInfluence, horoscopeSummary, explanation (presented as lifestyle & entertainment guidance, not guaranteed prediction), confidenceScore (75-96).

TASK 2: Recommend ${desiredCount} distinct outfits for TODAY (${params.date}) tailored for:
- Occasion: ${params.occasion}
- Weather: ${params.weather}
- Season: ${params.season}

STRICT OWNED-WARDROBE LOCK:
You MUST ONLY choose item IDs from this exact user wardrobe array. NEVER invent garments the user does not own:
${JSON.stringify(compactInventory)}

For each outfit:
- title (short editorial look name)
- upperItemId (must have category === "upper")
- layerItemId (optional upper Blazer/Jacket/Sweater/Hoodie distinct from upperItemId, or "")
- lowerItemId (must have category === "lower")
- footwearItemId (must have category === "footwear")
- accessoryItemIds (1 to 3 IDs with category === "accessories")
- reasons (3 short bullet strings explaining why it matches today's horoscope & occasion)
- colourHarmonyNote & stylingNote referencing exact item names.`;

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
          'Output valid JSON strictly matching the schema. Only select garment IDs verbatim from the provided wardrobe inventory.',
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
    outfits: {
      title: string;
      upperItemId: string;
      layerItemId: string;
      lowerItemId: string;
      footwearItemId: string;
      accessoryItemIds: string[];
      reasons: string[];
      colourHarmonyNote: string;
      stylingNote: string;
    }[];
  }>(rawText);

  const luckyColour = buildLuckyColourObject(parsed.todayColour, params.date, profile);
  const tomorrowColour = buildLuckyColourObject(parsed.tomorrowColour, tomorrowDate, profile);

  // Strict server-side inventory verification pass
  const itemById = new Map(availableItems.map((i) => [i.id, i]));
  const verifiedOutfits: RecommendedOutfit[] = (parsed.outfits || [])
    .slice(0, desiredCount)
    .map((raw, idx) => {
      const uCand = itemById.get(raw.upperItemId);
      const upperItem =
        uCand && uCand.category === 'upper' ? uCand : uppers[idx % uppers.length];

      const lCand = raw.layerItemId ? itemById.get(raw.layerItemId) : undefined;
      const layerItem =
        lCand && lCand.category === 'upper' && lCand.id !== upperItem.id ? lCand : null;

      const lowCand = itemById.get(raw.lowerItemId);
      const lowerItem =
        lowCand && lowCand.category === 'lower' ? lowCand : lowers[idx % lowers.length];

      const footCand = itemById.get(raw.footwearItemId);
      const footwearItem =
        footCand && footCand.category === 'footwear'
          ? footCand
          : footwear[idx % footwear.length];

      const validAccIds = Array.from(
        new Set(
          (raw.accessoryItemIds || [])
            .map((id) => itemById.get(id))
            .filter((it): it is WardrobeItem => Boolean(it && it.category === 'accessories'))
            .map((it) => it.id)
        )
      ).slice(0, 3);

      if (validAccIds.length === 0 && accessories.length > 0) {
        validAccIds.push(accessories[idx % accessories.length].id);
      }

      const accItems = validAccIds
        .map((id) => itemById.get(id))
        .filter((it): it is WardrobeItem => Boolean(it));

      const scores = computeOutfitScores(
        {
          upper: upperItem,
          layer: layerItem,
          lower: lowerItem,
          footwear: footwearItem,
          accessories: accItems,
        },
        luckyColour,
        { occasion: params.occasion, weather: params.weather, season: params.season },
        scoringWeights
      );

      const safeReasons =
        Array.isArray(raw.reasons) && raw.reasons.length > 0
          ? raw.reasons.slice(0, 4)
          : [
              `Pairs your owned ${upperItem.name} with ${lowerItem.name} for ${params.occasion}.`,
              `Complements today's ${luckyColour.primaryColour.name} palette.`,
            ];

      return {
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
          `Styled exclusively from your wardrobe using ${upperItem.name} and ${footwearItem.name}.`,
        colourHarmonyNote:
          raw.colourHarmonyNote ||
          `${upperItem.colorName} and ${lowerItem.colorName} balance today's ${luckyColour.primaryColour.name} energy.`,
      };
    });

  verifiedOutfits.sort((a, b) => b.scores.overall - a.scores.overall);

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
