import fs from 'fs';
import path from 'path';
import type {
  AppNotification,
  CalendarEntry,
  DailyBriefResponse,
  MembershipPlan,
  MembershipTierId,
  NotificationPreferences,
  PaymentRecord,
  PublicUser,
  SavedOutfit,
  ScoringWeights,
  UserProfile,
  UserRole,
  WardrobeItem,
} from '../src/types.ts';
import { DEFAULT_PLANS, DEFAULT_WEIGHTS } from './seedData.ts';

export interface StoredUserRecord {
  id: string;
  role: UserRole;
  email: string;
  passwordHash: string; // scrypt "salt:hash"
  emailVerified: boolean;
  verificationCode?: string;
  resetToken?: string;
  resetTokenExpiresAt?: number;
  twoFactorEnabled: boolean;
  twoFactorSecretCode?: string;
  mustChangePassword: boolean;
  suspended: boolean;
  membershipTier: MembershipTierId;
  aiCallsToday: number;
  lastAiUsageDate: string;
  profile: UserProfile;
  notificationPrefs: NotificationPreferences;
  createdAt: string;
}

export interface SystemSettings {
  defaultReminderTime: string;
  horoscopeTone: 'Balanced & Grounded' | 'Editorial Luxury' | 'Traditional Jyotish';
  siteAnnouncement: string;
  enableShoppingSuggestions: boolean;
}

export interface AstroStoreData {
  users: StoredUserRecord[];
  wardrobe: WardrobeItem[];
  savedOutfits: SavedOutfit[];
  calendar: CalendarEntry[];
  notifications: AppNotification[];
  plans: MembershipPlan[];
  payments: PaymentRecord[];
  scoringWeights: ScoringWeights;
  settings: SystemSettings;
  briefCache: Record<string, DailyBriefResponse>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'astrocolour-store.json');

export function toPublicUser(u: StoredUserRecord): PublicUser {
  return {
    id: u.id,
    role: u.role,
    email: u.email,
    emailVerified: u.emailVerified,
    twoFactorEnabled: u.twoFactorEnabled,
    mustChangePassword: u.mustChangePassword,
    suspended: u.suspended,
    membershipTier: u.membershipTier,
    aiCallsToday: u.aiCallsToday,
    lastAiUsageDate: u.lastAiUsageDate,
    profile: u.profile,
    notificationPrefs: u.notificationPrefs,
    createdAt: u.createdAt,
  };
}

function defaultStore(): AstroStoreData {
  return {
    users: [],
    wardrobe: [],
    savedOutfits: [],
    calendar: [],
    notifications: [],
    plans: DEFAULT_PLANS,
    payments: [],
    scoringWeights: DEFAULT_WEIGHTS,
    settings: {
      defaultReminderTime: '20:00',
      horoscopeTone: 'Editorial Luxury',
      siteAnnouncement: '',
      enableShoppingSuggestions: false,
    },
    briefCache: {},
  };
}

export function readStore(): AstroStoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(STORE_PATH)) {
    const initial = defaultStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }

  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AstroStoreData>;
    const base = defaultStore();
    const parsedPlans = Array.isArray(parsed.plans) && parsed.plans.length > 0 ? parsed.plans : base.plans;
    const migratedPlans = parsedPlans.map((p) =>
      p.id === 'free' && p.maxWardrobeItems === 25
        ? {
            ...p,
            maxWardrobeItems: 40,
            maxDailyAiCalls: p.maxDailyAiCalls === 10 ? 15 : p.maxDailyAiCalls,
            features: p.features.map((f) =>
              f.replace('25 items', '40 items').replace('10 Daily', '15 Daily')
            ),
          }
        : p
    );
    return {
      users: Array.isArray(parsed.users) ? parsed.users : base.users,
      wardrobe: Array.isArray(parsed.wardrobe) ? parsed.wardrobe : base.wardrobe,
      savedOutfits: Array.isArray(parsed.savedOutfits) ? parsed.savedOutfits : base.savedOutfits,
      calendar: Array.isArray(parsed.calendar) ? parsed.calendar : base.calendar,
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : base.notifications,
      plans: migratedPlans,
      payments: Array.isArray(parsed.payments) ? parsed.payments : base.payments,
      scoringWeights: parsed.scoringWeights ?? base.scoringWeights,
      settings: parsed.settings ?? base.settings,
      briefCache: parsed.briefCache ?? base.briefCache,
    };
  } catch {
    const fallback = defaultStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(fallback, null, 2), 'utf-8');
    return fallback;
  }
}

export function writeStore(data: AstroStoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf-8');
}
