export type WardrobeCategory = 'upper' | 'lower' | 'footwear' | 'accessories';

export type UpperSubCategory =
  | 'Formal Shirt'
  | 'Casual Shirt'
  | 'Oxford Shirt'
  | 'Linen Shirt'
  | 'T-Shirt'
  | 'Polo T-Shirt'
  | 'Sweatshirt'
  | 'Hoodie'
  | 'Sweater'
  | 'Jacket'
  | 'Blazer'
  | 'Kurta'
  | 'Ethnic Wear';

export type LowerSubCategory =
  | 'Formal Trousers'
  | 'Chinos'
  | 'Jeans'
  | 'Casual Trousers'
  | 'Shorts'
  | 'Joggers'
  | 'Cargo Pants';

export type FootwearSubCategory =
  | 'Formal Shoes'
  | 'Oxford Shoes'
  | 'Derby Shoes'
  | 'Loafers'
  | 'Sneakers'
  | 'Casual Shoes'
  | 'Boots'
  | 'Sandals'
  | 'Slippers';

export type AccessorySubCategory =
  | 'Watch'
  | 'Belt'
  | 'Sunglasses'
  | 'Wallet'
  | 'Bracelet'
  | 'Tie'
  | 'Pocket Square'
  | 'Bag';

export type WardrobeSubCategory =
  | UpperSubCategory
  | LowerSubCategory
  | FootwearSubCategory
  | AccessorySubCategory;

export type GarmentPattern = 'Solid' | 'Striped' | 'Checked' | 'Printed' | 'Textured';
export type GarmentStyle = 'Formal' | 'Casual' | 'Smart Casual' | 'Ethnic' | 'Streetwear' | 'Athletic';
export type FormalityLevel = 'Casual' | 'Smart Casual' | 'Business' | 'Formal' | 'Athletic';
export type SeasonType = 'Spring' | 'Summer' | 'Autumn' | 'Winter' | 'Monsoon';

export type OccasionType =
  | 'Office'
  | 'Business Meeting'
  | 'Casual'
  | 'College'
  | 'Date'
  | 'Party'
  | 'Wedding'
  | 'Travel'
  | 'Dinner'
  | 'Gym'
  | 'Festival'
  | 'Special Event'
  | 'Interview';

export type WeatherCondition =
  | 'Warm & Sunny (24°C+)'
  | 'Mild & Breezy (16–23°C)'
  | 'Cool & Crisp (8–15°C)'
  | 'Cold / Layered (<8°C)'
  | 'Rainy / Monsoon';

export type ZodiacSign =
  | 'Aries'
  | 'Taurus'
  | 'Gemini'
  | 'Cancer'
  | 'Leo'
  | 'Virgo'
  | 'Libra'
  | 'Scorpio'
  | 'Sagittarius'
  | 'Capricorn'
  | 'Aquarius'
  | 'Pisces';

export type AstrologySystem = 'Western' | 'Vedic';
export type MembershipTierId = 'free' | 'basic' | 'premium';
export type UserRole = 'user' | 'master_owner';

export interface WardrobeItem {
  id: string;
  userId: string;
  name: string;
  category: WardrobeCategory;
  subCategory: WardrobeSubCategory;
  colorName: string;
  colorHex: string;
  secondaryColor?: string;
  pattern: GarmentPattern;
  fabric: string;
  style: GarmentStyle;
  formality: FormalityLevel;
  formalityScore: number; // 1-10
  versatilityScore: number; // 1-10
  occasions: OccasionType[];
  seasons: SeasonType[];
  brand?: string;
  matchingColours: string[];
  matchingNotes?: string;
  imageUrl?: string;
  sourceUploadId?: string;
  notes?: string;
  inLaundry: boolean;
  wearCount: number;
  createdAt: string;
}

export interface UserProfile {
  name: string;
  email: string;
  birthDate: string;
  birthTime: string;
  birthLocation: string;
  gender?: string;
  zodiacSign: ZodiacSign;
  astrologySystem: AstrologySystem;
  preferredStyle: GarmentStyle;
  height?: string;
  skinUndertone?: 'Warm' | 'Cool' | 'Neutral' | 'Olive';
  preferredColours: string[];
  lifestyle?: string;
  profession?: string;
  defaultOccasion: OccasionType;
  defaultWeather: WeatherCondition;
  defaultSeason: SeasonType;
}

export interface NotificationPreferences {
  reminderTime: string; // HH:mm e.g. "20:00"
  inAppEnabled: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  whatsappEnabled: boolean;
  whatsappNumber?: string;
}

export interface PublicUser {
  id: string;
  role: UserRole;
  email: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  mustChangePassword: boolean;
  suspended: boolean;
  membershipTier: MembershipTierId;
  aiCallsToday: number;
  lastAiUsageDate: string;
  profile: UserProfile;
  notificationPrefs: NotificationPreferences;
  createdAt: string;
}

export interface SupportingColour {
  name: string;
  hex: string;
}

export interface DailyLuckyColour {
  date: string;
  zodiacSign: ZodiacSign;
  astrologySystem: AstrologySystem;
  primaryColour: {
    name: string;
    hex: string;
  };
  secondaryColour: {
    name: string;
    hex: string;
  };
  avoidColour: {
    name: string;
    hex: string;
    reason: string;
  };
  neutralSupporting: SupportingColour[];
  suggestedPalette: string[];
  recommendedFor: string[];
  recommendedAccessories: string[];
  planetaryInfluence: string;
  horoscopeSummary: string;
  explanation: string;
  confidenceScore: number;
  confidenceLabel: 'High Alignment' | 'Strong Alignment' | 'Moderate Alignment';
}

export interface ScoringWeights {
  horoscopeMatch: number; // default 25
  colourHarmony: number; // default 25
  occasionSuitability: number; // default 20
  styleCompatibility: number; // default 15
  footwearCompatibility: number; // default 10
  accessoryCompatibility: number; // default 5
}

export interface OutfitScoreBreakdown {
  overall: number;
  horoscopeMatch: number;
  colourHarmony: number;
  occasionSuitability: number;
  styleCompatibility: number;
  footwearCompatibility: number;
  accessoryCompatibility: number;
}

export interface RecommendedOutfit {
  id: string;
  title: string;
  upperItemId: string;
  layerItemId?: string | null;
  lowerItemId: string;
  footwearItemId: string;
  accessoryItemIds: string[];
  scores: OutfitScoreBreakdown;
  reasons: string[];
  stylingNote: string;
  colourHarmonyNote: string;
}

export interface DailyBriefResponse {
  date: string;
  tomorrowDate: string;
  context: {
    occasion: OccasionType;
    weather: WeatherCondition;
    season: SeasonType;
  };
  luckyColour: DailyLuckyColour;
  tomorrowColour: DailyLuckyColour;
  outfits: RecommendedOutfit[];
  scoringWeights: ScoringWeights;
  verifiedInventoryOnly: true;
  generatedAt: string;
}

export interface SavedOutfit {
  id: string;
  userId: string;
  title: string;
  occasion: OccasionType;
  upperItemId: string;
  layerItemId?: string | null;
  lowerItemId: string;
  footwearItemId: string;
  accessoryItemIds: string[];
  overallScore: number;
  luckyColourName: string;
  luckyColourHex: string;
  isFavourite: boolean;
  createdAt: string;
}

export interface CalendarEntry {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  occasion: OccasionType;
  eventTitle?: string;
  colourName: string;
  colourHex: string;
  outfitTitle: string;
  itemIds: string[];
  overallScore: number;
  status: 'planned' | 'worn';
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  type:
    | 'today_colour'
    | 'tomorrow_colour'
    | 'outfit_reminder'
    | 'wardrobe_tip'
    | 'membership'
    | 'system';
  title: string;
  message: string;
  colourHex?: string;
  targetDate?: string;
  read: boolean;
  createdAt: string;
}

export interface MembershipPlan {
  id: MembershipTierId;
  name: string;
  priceInr: number;
  durationLabel: string;
  billingCycle: 'unlimited' | 'monthly' | 'annual';
  discountPercent: number;
  freeTrialDays: number;
  maxWardrobeItems: number; // -1 for unlimited
  maxDailyAiCalls: number; // -1 for unlimited
  maxOutfitRecommendations: number;
  active: boolean;
  features: string[];
}

export interface PaymentRecord {
  id: string;
  userId: string;
  userEmail: string;
  planId: MembershipTierId;
  planName: string;
  amountInr: number;
  method: 'Razorpay UPI' | 'Razorpay Card' | 'Razorpay Netbanking';
  status: 'paid' | 'failed';
  referenceId: string;
  createdAt: string;
}

export interface DetectedWardrobeCandidate {
  tempId: string;
  name: string;
  category: WardrobeCategory;
  subCategory: WardrobeSubCategory;
  colorName: string;
  colorHex: string;
  secondaryColor?: string;
  pattern: GarmentPattern;
  fabric: string;
  style: GarmentStyle;
  formality: FormalityLevel;
  formalityScore: number;
  versatilityScore: number;
  occasions: OccasionType[];
  seasons: SeasonType[];
  matchingColours: string[];
  matchingNotes: string;
  boundingBox: [number, number, number, number]; // [ymin, xmin, ymax, xmax] 0..1000
  confidence: number;
  croppedImageUrl?: string;
}

export interface AdminAnalytics {
  totalUsers: number;
  activeUsers: number;
  newRegistrations30d: number;
  freeUsers: number;
  basicUsers: number;
  premiumUsers: number;
  monthlyRevenueInr: number;
  annualProjectedInr: number;
  conversionRatePercent: number;
  churnRatePercent: number;
  totalWardrobeItems: number;
  totalOutfitsLogged: number;
}

export const CATEGORY_LABELS: Record<WardrobeCategory, string> = {
  upper: 'Upper Wear',
  lower: 'Lower Wear',
  footwear: 'Footwear',
  accessories: 'Accessories',
};

export const SUBCATEGORIES_BY_CATEGORY: Record<WardrobeCategory, WardrobeSubCategory[]> = {
  upper: [
    'Formal Shirt',
    'Casual Shirt',
    'Oxford Shirt',
    'Linen Shirt',
    'T-Shirt',
    'Polo T-Shirt',
    'Sweatshirt',
    'Hoodie',
    'Sweater',
    'Jacket',
    'Blazer',
    'Kurta',
    'Ethnic Wear',
  ],
  lower: [
    'Formal Trousers',
    'Chinos',
    'Jeans',
    'Casual Trousers',
    'Shorts',
    'Joggers',
    'Cargo Pants',
  ],
  footwear: [
    'Formal Shoes',
    'Oxford Shoes',
    'Derby Shoes',
    'Loafers',
    'Sneakers',
    'Casual Shoes',
    'Boots',
    'Sandals',
    'Slippers',
  ],
  accessories: [
    'Watch',
    'Belt',
    'Sunglasses',
    'Wallet',
    'Bracelet',
    'Tie',
    'Pocket Square',
    'Bag',
  ],
};

export const OCCASIONS: OccasionType[] = [
  'Office',
  'Business Meeting',
  'Casual',
  'College',
  'Date',
  'Party',
  'Wedding',
  'Travel',
  'Dinner',
  'Gym',
  'Festival',
  'Special Event',
  'Interview',
];

export const WEATHER_OPTIONS: WeatherCondition[] = [
  'Warm & Sunny (24°C+)',
  'Mild & Breezy (16–23°C)',
  'Cool & Crisp (8–15°C)',
  'Cold / Layered (<8°C)',
  'Rainy / Monsoon',
];

export const SEASONS: SeasonType[] = ['Spring', 'Summer', 'Autumn', 'Winter', 'Monsoon'];

export const ZODIAC_SIGNS: { sign: ZodiacSign; dates: string; element: string; ruler: string }[] = [
  { sign: 'Aries', dates: 'Mar 21 – Apr 19', element: 'Fire', ruler: 'Mars' },
  { sign: 'Taurus', dates: 'Apr 20 – May 20', element: 'Earth', ruler: 'Venus' },
  { sign: 'Gemini', dates: 'May 21 – Jun 20', element: 'Air', ruler: 'Mercury' },
  { sign: 'Cancer', dates: 'Jun 21 – Jul 22', element: 'Water', ruler: 'Moon' },
  { sign: 'Leo', dates: 'Jul 23 – Aug 22', element: 'Fire', ruler: 'Sun' },
  { sign: 'Virgo', dates: 'Aug 23 – Sep 22', element: 'Earth', ruler: 'Mercury' },
  { sign: 'Libra', dates: 'Sep 23 – Oct 22', element: 'Air', ruler: 'Venus' },
  { sign: 'Scorpio', dates: 'Oct 23 – Nov 21', element: 'Water', ruler: 'Pluto / Mars' },
  { sign: 'Sagittarius', dates: 'Nov 22 – Dec 21', element: 'Fire', ruler: 'Jupiter' },
  { sign: 'Capricorn', dates: 'Dec 22 – Jan 19', element: 'Earth', ruler: 'Saturn' },
  { sign: 'Aquarius', dates: 'Jan 20 – Feb 18', element: 'Air', ruler: 'Uranus / Saturn' },
  { sign: 'Pisces', dates: 'Feb 19 – Mar 20', element: 'Water', ruler: 'Neptune / Jupiter' },
];
