import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type {
  AdminAnalytics,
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
} from '../types.ts';
import {
  ADMIN_EMAILS,
  createStarterNotifications,
  createStarterProfile,
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_PLANS,
  DEFAULT_SETTINGS,
  DEFAULT_WEIGHTS,
  type SystemSettings,
} from '../utils/starterData.ts';

function sanitizeId(raw: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `id-${Date.now().toString(36)}`;
}

function clampStr(val: string | undefined, max: number, fallback = ''): string {
  return (val ?? fallback).trim().slice(0, max);
}

function normalizeHex(hex: string | undefined, fallback = '#52734D'): string {
  const clean = (hex || '').trim().toUpperCase();
  return /^#[0-9A-F]{6}$/.test(clean) ? clean : fallback;
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function isAdminEmail(email: string | null | undefined, emailVerified?: boolean): boolean {
  if (!email || !emailVerified) return false;
  return ADMIN_EMAILS.has(email.trim().toLowerCase());
}

function toSafeNotificationPrefs(
  prefs: Partial<NotificationPreferences> | undefined
): NotificationPreferences {
  const clean: NotificationPreferences = {
    reminderTime: clampStr(prefs?.reminderTime, 10, '20:00') || '20:00',
    inAppEnabled: prefs?.inAppEnabled ?? true,
    emailEnabled: prefs?.emailEnabled ?? true,
    pushEnabled: prefs?.pushEnabled ?? false,
    whatsappEnabled: prefs?.whatsappEnabled ?? false,
  };
  const wa = clampStr(prefs?.whatsappNumber, 30);
  if (wa) clean.whatsappNumber = wa;
  return clean;
}

function buildPublicUser(
  uid: string,
  role: UserRole,
  emailVerified: boolean,
  workspace: Record<string, unknown>,
  privateInfo: Record<string, unknown> | null
): PublicUser {
  const email = String(privateInfo?.email || '');
  const displayName = String(workspace.displayName || 'AstroColour Member');
  const starter = createStarterProfile(displayName, email);

  const profile: UserProfile = {
    name: displayName,
    email,
    birthDate: String(privateInfo?.birthDate ?? starter.birthDate),
    birthTime: String(privateInfo?.birthTime ?? starter.birthTime),
    birthLocation: String(privateInfo?.birthLocation ?? starter.birthLocation),
    gender: String(privateInfo?.gender ?? starter.gender ?? 'Prefer not to say'),
    zodiacSign: (workspace.zodiacSign as UserProfile['zodiacSign']) || starter.zodiacSign,
    astrologySystem:
      (workspace.astrologySystem as UserProfile['astrologySystem']) || starter.astrologySystem,
    preferredStyle:
      (workspace.preferredStyle as UserProfile['preferredStyle']) || starter.preferredStyle,
    height: String(privateInfo?.height ?? starter.height ?? ''),
    skinUndertone:
      (workspace.skinUndertone as UserProfile['skinUndertone']) || starter.skinUndertone,
    preferredColours: Array.isArray(workspace.preferredColours)
      ? (workspace.preferredColours as string[]).slice(0, 20)
      : starter.preferredColours,
    lifestyle: String(privateInfo?.lifestyle ?? starter.lifestyle ?? ''),
    profession: String(privateInfo?.profession ?? starter.profession ?? ''),
    defaultOccasion:
      (workspace.defaultOccasion as UserProfile['defaultOccasion']) || starter.defaultOccasion,
    defaultWeather:
      (workspace.defaultWeather as UserProfile['defaultWeather']) || starter.defaultWeather,
    defaultSeason:
      (workspace.defaultSeason as UserProfile['defaultSeason']) || starter.defaultSeason,
  };

  return {
    id: uid,
    role,
    email,
    emailVerified,
    twoFactorEnabled: false,
    mustChangePassword: false,
    suspended: Boolean(workspace.suspended),
    membershipTier: (workspace.membershipTier as MembershipTierId) || 'free',
    aiCallsToday: Number(workspace.aiCallsToday ?? 0),
    lastAiUsageDate: String(workspace.lastAiUsageDate || new Date().toISOString().slice(0, 10)),
    profile,
    notificationPrefs: toSafeNotificationPrefs(
      (privateInfo?.notificationPrefs as Partial<NotificationPreferences>) ||
        DEFAULT_NOTIFICATION_PREFS
    ),
    createdAt: timestampToIso(workspace.createdAt),
  };
}

export async function resolveUserRole(fbUser: FirebaseUser): Promise<UserRole> {
  if (isAdminEmail(fbUser.email, fbUser.emailVerified)) return 'master_owner';
  const adminRef = doc(db, 'admins', fbUser.uid);
  try {
    const snap = await getDoc(adminRef);
    return snap.exists() ? 'master_owner' : 'user';
  } catch {
    return 'user';
  }
}

export async function ensureGlobalDefaultsIfAdmin(fbUser: FirebaseUser): Promise<void> {
  if (!isAdminEmail(fbUser.email, fbUser.emailVerified)) return;
  try {
    const adminRef = doc(db, 'admins', fbUser.uid);
    const adminSnap = await getDoc(adminRef);
    if (!adminSnap.exists()) {
      await setDoc(adminRef, { uid: fbUser.uid, createdAt: serverTimestamp() });
    }

    for (const plan of DEFAULT_PLANS) {
      const planRef = doc(db, 'plans', plan.id);
      const snap = await getDoc(planRef);
      if (!snap.exists()) {
        await setDoc(planRef, {
          ...plan,
          updatedAt: serverTimestamp(),
        });
      }
    }

    const weightsRef = doc(db, 'appConfig', 'scoringWeights');
    if (!(await getDoc(weightsRef)).exists()) {
      await setDoc(weightsRef, {
        ...DEFAULT_WEIGHTS,
        updatedAt: serverTimestamp(),
      });
    }

    const settingsRef = doc(db, 'appConfig', 'settings');
    if (!(await getDoc(settingsRef)).exists()) {
      await setDoc(settingsRef, {
        ...DEFAULT_SETTINGS,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'appConfig/plans');
  }
}

export async function ensureUserProvisioned(fbUser: FirebaseUser): Promise<PublicUser> {
  const uid = sanitizeId(fbUser.uid);
  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;
  const userRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'info');

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const email = clampStr(fbUser.email || `${uid}@astrocolour.app`, 254).toLowerCase();
  const displayName = clampStr(fbUser.displayName || email.split('@')[0] || 'Member', 100) || 'Member';
  const today = new Date().toISOString().slice(0, 10);

  if (!userSnap.exists()) {
    const starterProfile = createStarterProfile(displayName, email);
    try {
      await setDoc(userRef, {
        userId: uid,
        displayName,
        membershipTier: 'free',
        aiCallsToday: 0,
        lastAiUsageDate: today,
        zodiacSign: starterProfile.zodiacSign,
        astrologySystem: starterProfile.astrologySystem,
        preferredStyle: starterProfile.preferredStyle,
        skinUndertone: starterProfile.skinUndertone || 'Warm',
        preferredColours: starterProfile.preferredColours.slice(0, 20),
        defaultOccasion: starterProfile.defaultOccasion,
        defaultWeather: starterProfile.defaultWeather,
        defaultSeason: starterProfile.defaultSeason,
        suspended: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }

    try {
      await setDoc(privateRef, {
        userId: uid,
        email,
        birthDate: starterProfile.birthDate,
        birthTime: starterProfile.birthTime,
        birthLocation: starterProfile.birthLocation,
        gender: starterProfile.gender || 'Prefer not to say',
        height: starterProfile.height || '',
        profession: starterProfile.profession || '',
        lifestyle: starterProfile.lifestyle || '',
        notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, privatePath);
    }

    // New accounts start with an empty uploaded wardrobe; seed starter notifications only
    const starterNotifs = createStarterNotifications(uid);
    try {
      const batch = writeBatch(db);
      for (const n of starterNotifs) {
        const cleanNotifId = sanitizeId(n.id);
        const nRef = doc(db, 'users', uid, 'notifications', cleanNotifId);
        const notifPayload: Record<string, unknown> = {
          id: cleanNotifId,
          userId: uid,
          type: n.type,
          title: clampStr(n.title, 160),
          message: clampStr(n.message, 1000),
          read: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (n.colourHex) notifPayload.colourHex = normalizeHex(n.colourHex);
        if (n.targetDate) notifPayload.targetDate = clampStr(n.targetDate, 10);
        batch.set(nRef, notifPayload);
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/notifications`);
    }

    userSnap = await getDoc(userRef);
  }

  let privateSnap;
  try {
    privateSnap = await getDoc(privateRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, privatePath);
  }

  const role = await resolveUserRole(fbUser);
  if (role === 'master_owner') {
    await ensureGlobalDefaultsIfAdmin(fbUser);
  }

  return buildPublicUser(
    uid,
    role,
    fbUser.emailVerified,
    (userSnap.data() as Record<string, unknown>) || {},
    privateSnap.exists() ? (privateSnap.data() as Record<string, unknown>) : null
  );
}

export async function fetchGlobalConfig(): Promise<{
  plans: MembershipPlan[];
  scoringWeights: ScoringWeights;
  settings: SystemSettings;
}> {
  const plans: MembershipPlan[] = [];
  for (const def of DEFAULT_PLANS) {
    try {
      const snap = await getDoc(doc(db, 'plans', def.id));
      if (snap.exists()) {
        const d = snap.data() as MembershipPlan;
        if (d.active) plans.push(d);
      } else {
        plans.push(def);
      }
    } catch {
      plans.push(def);
    }
  }

  let scoringWeights = DEFAULT_WEIGHTS;
  try {
    const wSnap = await getDoc(doc(db, 'appConfig', 'scoringWeights'));
    if (wSnap.exists()) {
      const d = wSnap.data() as Partial<ScoringWeights>;
      scoringWeights = {
        horoscopeMatch: Number(d.horoscopeMatch ?? DEFAULT_WEIGHTS.horoscopeMatch),
        colourHarmony: Number(d.colourHarmony ?? DEFAULT_WEIGHTS.colourHarmony),
        occasionSuitability: Number(d.occasionSuitability ?? DEFAULT_WEIGHTS.occasionSuitability),
        styleCompatibility: Number(d.styleCompatibility ?? DEFAULT_WEIGHTS.styleCompatibility),
        footwearCompatibility: Number(
          d.footwearCompatibility ?? DEFAULT_WEIGHTS.footwearCompatibility
        ),
        accessoryCompatibility: Number(
          d.accessoryCompatibility ?? DEFAULT_WEIGHTS.accessoryCompatibility
        ),
      };
    }
  } catch {
    // fallback to defaults
  }

  let settings = DEFAULT_SETTINGS;
  try {
    const sSnap = await getDoc(doc(db, 'appConfig', 'settings'));
    if (sSnap.exists()) {
      const d = sSnap.data() as Partial<SystemSettings>;
      settings = {
        defaultReminderTime: d.defaultReminderTime ?? DEFAULT_SETTINGS.defaultReminderTime,
        horoscopeTone: d.horoscopeTone ?? DEFAULT_SETTINGS.horoscopeTone,
        siteAnnouncement: d.siteAnnouncement ?? DEFAULT_SETTINGS.siteAnnouncement,
        enableShoppingSuggestions: Boolean(d.enableShoppingSuggestions),
      };
    }
  } catch {
    // fallback to defaults
  }

  return {
    plans: plans.length > 0 ? plans : DEFAULT_PLANS,
    scoringWeights,
    settings,
  };
}

export function subscribeUserWorkspace(
  fbUser: FirebaseUser,
  role: UserRole,
  callbacks: {
    onUser: (user: PublicUser) => void;
    onWardrobe: (items: WardrobeItem[]) => void;
    onSavedOutfits: (outfits: SavedOutfit[]) => void;
    onCalendar: (entries: CalendarEntry[]) => void;
    onNotifications: (notifs: AppNotification[]) => void;
  }
): Unsubscribe {
  const uid = sanitizeId(fbUser.uid);
  let latestWorkspace: Record<string, unknown> = {};
  let latestPrivate: Record<string, unknown> | null = null;
  let hasWorkspace = false;

  const emitUser = () => {
    if (!hasWorkspace) return;
    callbacks.onUser(
      buildPublicUser(uid, role, fbUser.emailVerified, latestWorkspace, latestPrivate)
    );
  };

  const unsubUser = onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (snap.exists()) {
        latestWorkspace = snap.data() as Record<string, unknown>;
        hasWorkspace = true;
        emitUser();
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
  );

  const unsubPrivate = onSnapshot(
    doc(db, 'users', uid, 'private', 'info'),
    (snap) => {
      if (snap.exists()) {
        latestPrivate = snap.data() as Record<string, unknown>;
        emitUser();
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/private/info`)
  );

  const sortByCreatedAtDesc = <T extends { createdAt: string }>(arr: T[]): T[] =>
    arr.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const wardrobePath = `users/${uid}/wardrobe`;
  const unsubWardrobe = onSnapshot(
    query(collection(db, 'users', uid, 'wardrobe'), where('userId', '==', uid)),
    (snap) => {
      const items = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          ...(data as unknown as WardrobeItem),
          id: d.id,
          createdAt: timestampToIso(data.createdAt),
        };
      });
      callbacks.onWardrobe(sortByCreatedAtDesc(items));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, wardrobePath)
  );

  const savedPath = `users/${uid}/savedOutfits`;
  const unsubSaved = onSnapshot(
    query(collection(db, 'users', uid, 'savedOutfits'), where('userId', '==', uid)),
    (snap) => {
      const outfits = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          ...(data as unknown as SavedOutfit),
          id: d.id,
          createdAt: timestampToIso(data.createdAt),
        };
      });
      callbacks.onSavedOutfits(sortByCreatedAtDesc(outfits));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, savedPath)
  );

  const calPath = `users/${uid}/calendar`;
  const unsubCal = onSnapshot(
    query(collection(db, 'users', uid, 'calendar'), where('userId', '==', uid)),
    (snap) => {
      const entries = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          ...(data as unknown as CalendarEntry),
          id: d.id,
          createdAt: timestampToIso(data.createdAt),
        };
      });
      callbacks.onCalendar(sortByCreatedAtDesc(entries));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, calPath)
  );

  const notifPath = `users/${uid}/notifications`;
  const unsubNotifs = onSnapshot(
    query(collection(db, 'users', uid, 'notifications'), where('userId', '==', uid)),
    (snap) => {
      const notifs = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          ...(data as unknown as AppNotification),
          id: d.id,
          createdAt: timestampToIso(data.createdAt),
        };
      });
      callbacks.onNotifications(sortByCreatedAtDesc(notifs));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, notifPath)
  );

  return () => {
    unsubUser();
    unsubPrivate();
    unsubWardrobe();
    unsubSaved();
    unsubCal();
    unsubNotifs();
  };
}

export async function fetchCachedDailyBrief(
  uid: string,
  date: string
): Promise<DailyBriefResponse | null> {
  const path = `users/${uid}/briefCache/${date}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'briefCache', date));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    return {
      date: String(d.date),
      tomorrowDate: String(d.tomorrowDate),
      context: d.context as DailyBriefResponse['context'],
      luckyColour: d.luckyColour as DailyBriefResponse['luckyColour'],
      tomorrowColour: d.tomorrowColour as DailyBriefResponse['tomorrowColour'],
      outfits: d.outfits as DailyBriefResponse['outfits'],
      scoringWeights: d.scoringWeights as DailyBriefResponse['scoringWeights'],
      verifiedInventoryOnly: true,
      generatedAt: String(d.generatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveDailyBriefCache(
  uid: string,
  brief: DailyBriefResponse
): Promise<void> {
  const path = `users/${uid}/briefCache/${brief.date}`;
  const ref = doc(db, 'users', uid, 'briefCache', brief.date);
  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        userId: uid,
        date: brief.date,
        tomorrowDate: brief.tomorrowDate,
        context: brief.context,
        luckyColour: brief.luckyColour,
        tomorrowColour: brief.tomorrowColour,
        outfits: brief.outfits.slice(0, 10),
        scoringWeights: brief.scoringWeights,
        verifiedInventoryOnly: true,
        generatedAt: clampStr(brief.generatedAt, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        tomorrowDate: brief.tomorrowDate,
        context: brief.context,
        luckyColour: brief.luckyColour,
        tomorrowColour: brief.tomorrowColour,
        outfits: brief.outfits.slice(0, 10),
        scoringWeights: brief.scoringWeights,
        generatedAt: clampStr(brief.generatedAt, 40),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function incrementUserAiUsage(
  uid: string,
  currentAiCallsToday: number,
  lastAiUsageDate: string
): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const nextCount = lastAiUsageDate === today ? currentAiCallsToday + 1 : 1;
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      aiCallsToday: nextCount,
      lastAiUsageDate: today,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateUserProfileInFirestore(
  uid: string,
  profile: UserProfile
): Promise<void> {
  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;

  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clampStr(profile.name, 100, 'Member') || 'Member',
      zodiacSign: clampStr(profile.zodiacSign, 20, 'Sagittarius'),
      astrologySystem: profile.astrologySystem === 'Western' ? 'Western' : 'Vedic',
      preferredStyle: clampStr(profile.preferredStyle, 30, 'Smart Casual'),
      skinUndertone: (['Warm', 'Cool', 'Neutral', 'Olive'].includes(profile.skinUndertone || '')
        ? profile.skinUndertone
        : 'Neutral') as UserProfile['skinUndertone'],
      preferredColours: (profile.preferredColours || []).slice(0, 20).map((c) => clampStr(c, 40)),
      defaultOccasion: clampStr(profile.defaultOccasion, 30, 'Office'),
      defaultWeather: clampStr(profile.defaultWeather, 40, 'Mild & Breezy (16–23°C)'),
      defaultSeason: clampStr(profile.defaultSeason, 20, 'Autumn'),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      birthDate: clampStr(profile.birthDate, 20),
      birthTime: clampStr(profile.birthTime, 20),
      birthLocation: clampStr(profile.birthLocation, 120),
      gender: clampStr(profile.gender, 40),
      height: clampStr(profile.height, 30),
      profession: clampStr(profile.profession, 120),
      lifestyle: clampStr(profile.lifestyle, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, privatePath);
  }
}

export async function updateNotificationPrefsInFirestore(
  uid: string,
  prefs: NotificationPreferences
): Promise<void> {
  const path = `users/${uid}/private/info`;
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      notificationPrefs: toSafeNotificationPrefs(prefs),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

function buildWardrobeDocPayload(
  uid: string,
  itemId: string,
  body: Partial<WardrobeItem>
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: itemId,
    userId: uid,
    name: clampStr(body.name, 120, 'Wardrobe Garment') || 'Wardrobe Garment',
    category: body.category || 'upper',
    subCategory: clampStr(body.subCategory, 40, 'Casual Shirt'),
    colorName: clampStr(body.colorName, 60, 'Neutral'),
    colorHex: normalizeHex(body.colorHex),
    pattern: body.pattern || 'Solid',
    fabric: clampStr(body.fabric, 80, 'Cotton') || 'Cotton',
    style: body.style || 'Smart Casual',
    formality: body.formality || 'Smart Casual',
    formalityScore: Math.max(1, Math.min(10, Number(body.formalityScore ?? 6))),
    versatilityScore: Math.max(1, Math.min(10, Number(body.versatilityScore ?? 7))),
    occasions:
      Array.isArray(body.occasions) && body.occasions.length > 0
        ? body.occasions.slice(0, 20)
        : ['Office', 'Casual'],
    seasons:
      Array.isArray(body.seasons) && body.seasons.length > 0
        ? body.seasons.slice(0, 10)
        : ['Spring', 'Autumn'],
    matchingColours: Array.isArray(body.matchingColours)
      ? body.matchingColours.slice(0, 20).map((c) => clampStr(c, 40))
      : ['Cream', 'Deep Navy'],
    inLaundry: Boolean(body.inLaundry),
    wearCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const secondaryColor = clampStr(body.secondaryColor, 60);
  if (secondaryColor) payload.secondaryColor = secondaryColor;
  const brand = clampStr(body.brand, 80);
  if (brand) payload.brand = brand;
  const matchingNotes = clampStr(body.matchingNotes, 300);
  if (matchingNotes) payload.matchingNotes = matchingNotes;
  const notes = clampStr(body.notes, 500);
  if (notes) payload.notes = notes;
  if (body.imageUrl && body.imageUrl.length <= 200000) {
    payload.imageUrl = body.imageUrl;
  }
  return payload;
}

export async function addWardrobeItemToFirestore(
  uid: string,
  item: Omit<WardrobeItem, 'id' | 'userId' | 'wearCount' | 'createdAt'>,
  plan: MembershipPlan,
  currentCount: number
): Promise<void> {
  if (plan.maxWardrobeItems !== -1 && currentCount >= plan.maxWardrobeItems) {
    throw new Error(
      `Your ${plan.name} plan allows up to ${plan.maxWardrobeItems} wardrobe items. Upgrade in Membership for more.`
    );
  }
  const itemId = sanitizeId(`${uid.slice(0, 6)}-${Date.now().toString(36)}`);
  const path = `users/${uid}/wardrobe/${itemId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'wardrobe', itemId), buildWardrobeDocPayload(uid, itemId, item));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function addWardrobeBatchToFirestore(
  uid: string,
  rawItems: Partial<WardrobeItem>[],
  existingWardrobe: WardrobeItem[],
  plan: MembershipPlan
): Promise<number> {
  const existingKeys = new Set(
    existingWardrobe.map((w) => `${w.name.toLowerCase()}:${w.colorHex.toLowerCase()}`)
  );

  const uniqueItems: Partial<WardrobeItem>[] = [];
  for (const body of rawItems) {
    if (!body?.name || !body.category || !body.subCategory) continue;
    const hex = normalizeHex(body.colorHex);
    const key = `${body.name.trim().toLowerCase()}:${hex.toLowerCase()}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    uniqueItems.push(body);
  }

  if (uniqueItems.length === 0) return 0;

  if (
    plan.maxWardrobeItems !== -1 &&
    existingWardrobe.length + uniqueItems.length > plan.maxWardrobeItems
  ) {
    throw new Error(
      `Importing ${uniqueItems.length} new item(s) would exceed your ${plan.name} plan limit (${plan.maxWardrobeItems} items, currently ${existingWardrobe.length}). Upgrade in Membership for more.`
    );
  }

  const path = `users/${uid}/wardrobe`;
  try {
    const batch = writeBatch(db);
    const baseTs = Date.now().toString(36);
    uniqueItems.forEach((body, idx) => {
      const itemId = sanitizeId(`${uid.slice(0, 6)}-${baseTs}-${idx}`);
      batch.set(
        doc(db, 'users', uid, 'wardrobe', itemId),
        buildWardrobeDocPayload(uid, itemId, body)
      );
    });
    await batch.commit();
    return uniqueItems.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateWardrobeItemInFirestore(
  uid: string,
  itemId: string,
  patch: Partial<WardrobeItem>
): Promise<void> {
  const path = `users/${uid}/wardrobe/${itemId}`;
  const ref = doc(db, 'users', uid, 'wardrobe', itemId);
  try {
    const keys = Object.keys(patch);
    if (keys.length === 1 && keys[0] === 'inLaundry') {
      await updateDoc(ref, {
        inLaundry: Boolean(patch.inLaundry),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const updatePayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.name !== undefined) updatePayload.name = clampStr(patch.name, 120) || 'Garment';
    if (patch.category !== undefined) updatePayload.category = patch.category;
    if (patch.subCategory !== undefined) {
      updatePayload.subCategory = clampStr(patch.subCategory, 40) || 'Casual Shirt';
    }
    if (patch.colorName !== undefined) {
      updatePayload.colorName = clampStr(patch.colorName, 60) || 'Neutral';
    }
    if (patch.colorHex !== undefined) updatePayload.colorHex = normalizeHex(patch.colorHex);
    if (patch.secondaryColor !== undefined) {
      updatePayload.secondaryColor = clampStr(patch.secondaryColor, 60);
    }
    if (patch.pattern !== undefined) updatePayload.pattern = patch.pattern;
    if (patch.fabric !== undefined) {
      updatePayload.fabric = clampStr(patch.fabric, 80, 'Cotton') || 'Cotton';
    }
    if (patch.style !== undefined) updatePayload.style = patch.style;
    if (patch.formality !== undefined) updatePayload.formality = patch.formality;
    if (patch.formalityScore !== undefined) {
      updatePayload.formalityScore = Math.max(1, Math.min(10, Number(patch.formalityScore)));
    }
    if (patch.versatilityScore !== undefined) {
      updatePayload.versatilityScore = Math.max(1, Math.min(10, Number(patch.versatilityScore)));
    }
    if (patch.occasions !== undefined) updatePayload.occasions = patch.occasions.slice(0, 20);
    if (patch.seasons !== undefined) updatePayload.seasons = patch.seasons.slice(0, 10);
    if (patch.brand !== undefined) updatePayload.brand = clampStr(patch.brand, 80);
    if (patch.matchingColours !== undefined) {
      updatePayload.matchingColours = patch.matchingColours
        .slice(0, 20)
        .map((c) => clampStr(c, 40));
    }
    if (patch.matchingNotes !== undefined) {
      updatePayload.matchingNotes = clampStr(patch.matchingNotes, 300);
    }
    if (patch.notes !== undefined) updatePayload.notes = clampStr(patch.notes, 500);
    if (patch.inLaundry !== undefined) updatePayload.inLaundry = Boolean(patch.inLaundry);

    await updateDoc(ref, updatePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteWardrobeItemFromFirestore(uid: string, itemId: string): Promise<void> {
  const path = `users/${uid}/wardrobe/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'wardrobe', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveOutfitToFirestore(
  uid: string,
  outfit: Omit<SavedOutfit, 'id' | 'userId' | 'createdAt'>
): Promise<void> {
  const savedId = sanitizeId(`sav-${Date.now().toString(36)}`);
  const path = `users/${uid}/savedOutfits/${savedId}`;
  try {
    const payload: Record<string, unknown> = {
      id: savedId,
      userId: uid,
      title: clampStr(outfit.title, 120, 'Saved Look'),
      occasion: clampStr(outfit.occasion, 40, 'Office'),
      upperItemId: sanitizeId(outfit.upperItemId),
      layerItemId: outfit.layerItemId ? sanitizeId(outfit.layerItemId) : null,
      lowerItemId: sanitizeId(outfit.lowerItemId),
      footwearItemId: sanitizeId(outfit.footwearItemId),
      accessoryItemIds: (outfit.accessoryItemIds || []).slice(0, 10).map(sanitizeId),
      overallScore: Math.max(0, Math.min(100, Number(outfit.overallScore || 0))),
      luckyColourName: clampStr(outfit.luckyColourName, 60, 'Olive Green'),
      luckyColourHex: normalizeHex(outfit.luckyColourHex),
      isFavourite: Boolean(outfit.isFavourite),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'savedOutfits', savedId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function toggleSavedOutfitFavouriteInFirestore(
  uid: string,
  savedId: string,
  isFavourite: boolean
): Promise<void> {
  const path = `users/${uid}/savedOutfits/${savedId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'savedOutfits', savedId), {
      isFavourite,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSavedOutfitFromFirestore(uid: string, savedId: string): Promise<void> {
  const path = `users/${uid}/savedOutfits/${savedId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'savedOutfits', savedId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createCalendarEntryInFirestore(
  uid: string,
  entry: Omit<CalendarEntry, 'id' | 'userId' | 'createdAt'>,
  wardrobe: WardrobeItem[]
): Promise<void> {
  const entryId = sanitizeId(`cal-${Date.now().toString(36)}`);
  const path = `users/${uid}/calendar/${entryId}`;
  try {
    const batch = writeBatch(db);
    const payload: Record<string, unknown> = {
      id: entryId,
      userId: uid,
      date: clampStr(entry.date, 10),
      occasion: clampStr(entry.occasion, 40, 'Office'),
      colourName: clampStr(entry.colourName, 60, 'Olive Green'),
      colourHex: normalizeHex(entry.colourHex),
      outfitTitle: clampStr(entry.outfitTitle, 120, 'Curated Look'),
      itemIds: (entry.itemIds || []).slice(0, 20).map(sanitizeId),
      overallScore: Math.max(0, Math.min(100, Number(entry.overallScore || 0))),
      status: entry.status === 'worn' ? 'worn' : 'planned',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (entry.eventTitle) payload.eventTitle = clampStr(entry.eventTitle, 120);
    batch.set(doc(db, 'users', uid, 'calendar', entryId), payload);

    if (entry.status === 'worn') {
      const wardrobeMap = new Map(wardrobe.map((w) => [w.id, w]));
      for (const itemId of new Set(entry.itemIds)) {
        const w = wardrobeMap.get(itemId);
        if (w) {
          batch.update(doc(db, 'users', uid, 'wardrobe', itemId), {
            wearCount: w.wearCount + 1,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function markCalendarEntryWornInFirestore(
  uid: string,
  entry: CalendarEntry,
  wardrobe: WardrobeItem[]
): Promise<void> {
  const path = `users/${uid}/calendar/${entry.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'calendar', entry.id), {
      status: 'worn',
      updatedAt: serverTimestamp(),
    });
    if (entry.status !== 'worn') {
      const wardrobeMap = new Map(wardrobe.map((w) => [w.id, w]));
      for (const itemId of new Set(entry.itemIds)) {
        const w = wardrobeMap.get(itemId);
        if (w) {
          batch.update(doc(db, 'users', uid, 'wardrobe', itemId), {
            wearCount: w.wearCount + 1,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCalendarEntryFromFirestore(
  uid: string,
  entryId: string
): Promise<void> {
  const path = `users/${uid}/calendar/${entryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'calendar', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createNotificationInFirestore(
  uid: string,
  notif: Omit<AppNotification, 'id' | 'userId' | 'createdAt' | 'read'>
): Promise<void> {
  const notifId = sanitizeId(`notif-${Date.now().toString(36)}`);
  const path = `users/${uid}/notifications/${notifId}`;
  try {
    const payload: Record<string, unknown> = {
      id: notifId,
      userId: uid,
      type: notif.type,
      title: clampStr(notif.title, 160),
      message: clampStr(notif.message, 1000),
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (notif.colourHex) payload.colourHex = normalizeHex(notif.colourHex);
    if (notif.targetDate) payload.targetDate = clampStr(notif.targetDate, 10);
    await setDoc(doc(db, 'users', uid, 'notifications', notifId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function markNotificationReadInFirestore(
  uid: string,
  notifId: string
): Promise<void> {
  const path = `users/${uid}/notifications/${notifId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notifId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsReadInFirestore(
  uid: string,
  notifications: AppNotification[]
): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;
  const path = `users/${uid}/notifications`;
  try {
    const batch = writeBatch(db);
    unread.forEach((n) => {
      batch.update(doc(db, 'users', uid, 'notifications', n.id), {
        read: true,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteNotificationFromFirestore(
  uid: string,
  notifId: string
): Promise<void> {
  const path = `users/${uid}/notifications/${notifId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'notifications', notifId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function checkoutMembershipInFirestore(
  user: PublicUser,
  plan: MembershipPlan,
  method: PaymentRecord['method']
): Promise<PaymentRecord> {
  const effectivePrice =
    plan.discountPercent > 0
      ? Math.round(plan.priceInr * (1 - plan.discountPercent / 100))
      : plan.priceInr;
  const paymentId = sanitizeId(`pay-${Date.now().toString(36)}`);
  const referenceId = `rzp_test_${Date.now().toString(36).toUpperCase()}`;
  const notifId = sanitizeId(`notif-mem-${Date.now().toString(36)}`);
  const path = `payments/${paymentId}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'payments', paymentId), {
      id: paymentId,
      userId: user.id,
      userEmail: clampStr(user.email, 254),
      planId: plan.id,
      planName: clampStr(plan.name, 60),
      amountInr: effectivePrice,
      method,
      status: 'paid',
      referenceId,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.id), {
      membershipTier: plan.id,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.id, 'notifications', notifId), {
      id: notifId,
      userId: user.id,
      type: 'membership',
      title: `Upgraded to ${plan.name} Plan`,
      message: `Your AstroColour ${plan.name} membership is now active (Ref: ${referenceId}).`,
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      id: paymentId,
      userId: user.id,
      userEmail: user.email,
      planId: plan.id,
      planName: plan.name,
      amountInr: effectivePrice,
      method,
      status: 'paid',
      referenceId,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// =========================================================================
// ADMIN FIRESTORE OPERATIONS
// =========================================================================

export async function fetchAdminOverviewFromFirestore(): Promise<{
  analytics: AdminAnalytics;
  users: PublicUser[];
  plans: MembershipPlan[];
  payments: PaymentRecord[];
  scoringWeights: ScoringWeights;
  settings: SystemSettings;
}> {
  let usersSnap;
  try {
    usersSnap = await getDocs(collection(db, 'users'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }

  let paymentsSnap;
  try {
    paymentsSnap = await getDocs(
      query(collection(db, 'payments'), orderBy('createdAt', 'desc'))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'payments');
  }

  const users: PublicUser[] = [];
  let totalWardrobeItems = 0;
  let totalOutfitsLogged = 0;

  await Promise.all(
    usersSnap.docs.map(async (uDoc) => {
      const uid = uDoc.id;
      const ws = uDoc.data() as Record<string, unknown>;
      let priv: Record<string, unknown> | null = null;
      try {
        const privSnap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
        if (privSnap.exists()) priv = privSnap.data() as Record<string, unknown>;
      } catch {
        // ignore if missing
      }
      try {
        const wSnap = await getDocs(collection(db, 'users', uid, 'wardrobe'));
        totalWardrobeItems += wSnap.size;
      } catch {
        // ignore
      }
      try {
        const cSnap = await getDocs(collection(db, 'users', uid, 'calendar'));
        totalOutfitsLogged += cSnap.docs.filter((d) => d.data().status === 'worn').length;
      } catch {
        // ignore
      }
      const email = String(priv?.email || '');
      const role: UserRole = ADMIN_EMAILS.has(email.toLowerCase()) ? 'master_owner' : 'user';
      users.push(buildPublicUser(uid, role, true, ws, priv));
    })
  );

  const { plans, scoringWeights, settings } = await fetchGlobalConfig();
  const allPlans: MembershipPlan[] = [];
  for (const def of DEFAULT_PLANS) {
    try {
      const pSnap = await getDoc(doc(db, 'plans', def.id));
      allPlans.push(pSnap.exists() ? (pSnap.data() as MembershipPlan) : def);
    } catch {
      allPlans.push(def);
    }
  }

  const freeUsers = users.filter((u) => u.membershipTier === 'free').length;
  const basicUsers = users.filter((u) => u.membershipTier === 'basic').length;
  const premiumUsers = users.filter((u) => u.membershipTier === 'premium').length;
  const activeUsers = users.filter((u) => !u.suspended).length;
  const basicPlan = allPlans.find((p) => p.id === 'basic');
  const premiumPlan = allPlans.find((p) => p.id === 'premium');
  const monthlyRevenueInr =
    basicUsers * (basicPlan?.priceInr ?? 99) + premiumUsers * (premiumPlan?.priceInr ?? 199);

  const analytics: AdminAnalytics = {
    totalUsers: users.length,
    activeUsers,
    newRegistrations30d: users.length,
    freeUsers,
    basicUsers,
    premiumUsers,
    monthlyRevenueInr,
    annualProjectedInr: monthlyRevenueInr * 12,
    conversionRatePercent:
      users.length > 0 ? Math.round(((basicUsers + premiumUsers) / users.length) * 100) : 0,
    churnRatePercent: 2.4,
    totalWardrobeItems,
    totalOutfitsLogged,
  };

  const payments: PaymentRecord[] = paymentsSnap.docs.map((d) => {
    const data = d.data() as Record<string, unknown>;
    return {
      ...(data as unknown as PaymentRecord),
      id: d.id,
      createdAt: timestampToIso(data.createdAt),
    };
  });

  return {
    analytics,
    users,
    plans: allPlans,
    payments,
    scoringWeights,
    settings,
  };
}

export async function savePlanInFirestore(plan: MembershipPlan): Promise<void> {
  const path = `plans/${plan.id}`;
  try {
    await setDoc(doc(db, 'plans', plan.id), {
      id: plan.id,
      name: clampStr(plan.name, 60, plan.id),
      priceInr: Math.max(0, Number(plan.priceInr || 0)),
      durationLabel: clampStr(plan.durationLabel, 40, 'Monthly'),
      billingCycle: plan.billingCycle,
      discountPercent: Math.max(0, Math.min(90, Number(plan.discountPercent || 0))),
      freeTrialDays: Math.max(0, Math.min(365, Math.round(Number(plan.freeTrialDays || 0)))),
      maxWardrobeItems: Math.max(-1, Math.round(Number(plan.maxWardrobeItems ?? 40))),
      maxDailyAiCalls: Math.max(-1, Math.round(Number(plan.maxDailyAiCalls ?? 15))),
      maxOutfitRecommendations: Math.max(
        1,
        Math.min(10, Math.round(Number(plan.maxOutfitRecommendations || 3)))
      ),
      active: Boolean(plan.active),
      features: (plan.features || []).slice(0, 20).map((f) => clampStr(f, 160)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserAdminInFirestore(
  userId: string,
  patch: { suspended?: boolean; membershipTier?: MembershipTierId }
): Promise<void> {
  const path = `users/${userId}`;
  try {
    const updateData: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof patch.suspended === 'boolean') updateData.suspended = patch.suspended;
    if (patch.membershipTier) updateData.membershipTier = patch.membershipTier;
    await updateDoc(doc(db, 'users', userId), updateData);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteUserAdminInFirestore(userId: string): Promise<void> {
  const path = `users/${userId}`;
  try {
    await deleteDoc(doc(db, 'users', userId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveScoringWeightsInFirestore(weights: ScoringWeights): Promise<void> {
  const sum =
    Number(weights.horoscopeMatch) +
    Number(weights.colourHarmony) +
    Number(weights.occasionSuitability) +
    Number(weights.styleCompatibility) +
    Number(weights.footwearCompatibility) +
    Number(weights.accessoryCompatibility);
  if (sum !== 100) {
    throw new Error(`Scoring weights must total 100% (currently ${sum}%).`);
  }
  const path = 'appConfig/scoringWeights';
  try {
    await setDoc(doc(db, 'appConfig', 'scoringWeights'), {
      horoscopeMatch: Number(weights.horoscopeMatch),
      colourHarmony: Number(weights.colourHarmony),
      occasionSuitability: Number(weights.occasionSuitability),
      styleCompatibility: Number(weights.styleCompatibility),
      footwearCompatibility: Number(weights.footwearCompatibility),
      accessoryCompatibility: Number(weights.accessoryCompatibility),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveSettingsInFirestore(settings: SystemSettings): Promise<void> {
  const path = 'appConfig/settings';
  try {
    await setDoc(doc(db, 'appConfig', 'settings'), {
      defaultReminderTime: clampStr(settings.defaultReminderTime, 10, '20:00'),
      horoscopeTone: settings.horoscopeTone,
      siteAnnouncement: clampStr(settings.siteAnnouncement, 500),
      enableShoppingSuggestions: Boolean(settings.enableShoppingSuggestions),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function broadcastNotificationInFirestore(
  userIds: string[],
  title: string,
  message: string
): Promise<number> {
  if (!title.trim() || !message.trim()) {
    throw new Error('Title and message are required.');
  }
  try {
    const batch = writeBatch(db);
    const base = Date.now().toString(36);
    userIds.forEach((uid, idx) => {
      const notifId = sanitizeId(`notif-bc-${base}-${idx}`);
      batch.set(doc(db, 'users', uid, 'notifications', notifId), {
        id: notifId,
        userId: uid,
        type: 'system',
        title: clampStr(title, 160),
        message: clampStr(message, 1000),
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    return userIds.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'users/*/notifications');
  }
}
