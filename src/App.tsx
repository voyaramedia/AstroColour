import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import type {
  AppNotification,
  CalendarEntry,
  DailyBriefResponse,
  MembershipPlan,
  MembershipTierId,
  NotificationPreferences,
  OccasionType,
  PaymentRecord,
  PublicUser,
  RecommendedOutfit,
  SavedOutfit,
  ScoringWeights,
  SeasonType,
  UserProfile,
  WardrobeItem,
  WeatherCondition,
} from './types.ts';
import { auth } from './firebase.ts';
import {
  addWardrobeBatchToFirestore,
  addWardrobeItemToFirestore,
  checkoutMembershipInFirestore,
  createCalendarEntryInFirestore,
  createNotificationInFirestore,
  deleteCalendarEntryFromFirestore,
  deleteNotificationFromFirestore,
  deleteSavedOutfitFromFirestore,
  deleteWardrobeItemFromFirestore,
  ensureUserProvisioned,
  fetchCachedDailyBrief,
  fetchGlobalConfig,
  incrementUserAiUsage,
  markAllNotificationsReadInFirestore,
  markCalendarEntryWornInFirestore,
  markNotificationReadInFirestore,
  saveDailyBriefCache,
  saveOutfitToFirestore,
  subscribeUserWorkspace,
  toggleSavedOutfitFavouriteInFirestore,
  updateNotificationPrefsInFirestore,
  updateUserProfileInFirestore,
  updateWardrobeItemInFirestore,
} from './services/firestoreService.ts';
import {
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_PLANS,
  DEFAULT_SETTINGS,
  DEFAULT_WEIGHTS,
  type SystemSettings,
} from './utils/starterData.ts';
import { Header, type ActiveTab } from './components/Header.tsx';
import { DailyDashboard } from './components/DailyDashboard.tsx';
import { WardrobeManager } from './components/WardrobeManager.tsx';
import { WardrobeUploadModal } from './components/WardrobeUploadModal.tsx';
import { OutfitCalendarView } from './components/OutfitCalendarView.tsx';
import { NotificationCenter } from './components/NotificationCenter.tsx';
import { MembershipView } from './components/MembershipView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { expectJson } from './utils/api.ts';
import { doesItemMatchColour, wardrobeHasColourMatch } from './utils/colorMath.ts';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('daily');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [suspendedMessage, setSuspendedMessage] = useState<string | null>(null);

  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [wardrobeLoaded, setWardrobeLoaded] = useState(false);
  const [savedOutfits, setSavedOutfits] = useState<SavedOutfit[]>([]);
  const [calendar, setCalendar] = useState<CalendarEntry[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [plans, setPlans] = useState<MembershipPlan[]>(DEFAULT_PLANS);
  const [scoringWeights, setScoringWeights] = useState<ScoringWeights>(DEFAULT_WEIGHTS);
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);
  const [brief, setBrief] = useState<DailyBriefResponse | null>(null);

  const [todayIso] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [exploredColours, setExploredColours] = useState<
    Record<string, { colourName: string; colourHex: string; secondaryName: string }>
  >({});
  const [occasion, setOccasion] = useState<OccasionType>('Office');
  const [weather, setWeather] = useState<WeatherCondition>('Mild & Breezy (16–23°C)');
  const [season, setSeason] = useState<SeasonType>('Autumn');

  const [loadingBrief, setLoadingBrief] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);

  const briefInitializedForUidRef = useRef<string | null>(null);
  const pendingBriefRefreshRef = useRef(false);
  const notificationsRef = useRef<AppNotification[]>([]);

  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  const recordBriefColours = useCallback((b: DailyBriefResponse) => {
    setExploredColours((prev) => ({
      ...prev,
      [b.date]: {
        colourName: b.luckyColour.primaryColour.name,
        colourHex: b.luckyColour.primaryColour.hex,
        secondaryName: b.luckyColour.secondaryColour.name,
      },
      [b.tomorrowDate]: {
        colourName: b.tomorrowColour.primaryColour.name,
        colourHex: b.tomorrowColour.primaryColour.hex,
        secondaryName: b.tomorrowColour.secondaryColour.name,
      },
    }));
  }, []);

  const openAuthModal = useCallback(() => {
    setAuthModalOpen(true);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark' && Boolean(user)) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme, user]);

  const reloadGlobalConfig = useCallback(async () => {
    try {
      const cfg = await fetchGlobalConfig();
      setPlans(cfg.plans);
      setScoringWeights(cfg.scoringWeights);
      setSettings(cfg.settings);
    } catch {
      // keep existing defaults
    }
  }, []);

  const currentPlan =
    plans.find((p) => p.id === (user?.membershipTier || 'free')) ||
    DEFAULT_PLANS.find((p) => p.id === (user?.membershipTier || 'free')) ||
    DEFAULT_PLANS[0];

  const effectiveAiCallsToday =
    user && user.lastAiUsageDate === todayIso ? user.aiCallsToday : 0;
  const canUseAi =
    !user ||
    currentPlan.maxDailyAiCalls === -1 ||
    effectiveAiCallsToday < currentPlan.maxDailyAiCalls;

  const fetchBrief = useCallback(
    async (opts?: {
      date?: string;
      occasion?: OccasionType;
      weather?: WeatherCondition;
      season?: SeasonType;
      forceRefresh?: boolean;
      profileOverride?: UserProfile;
      wardrobeOverride?: WardrobeItem[];
      userOverride?: PublicUser;
      plansOverride?: MembershipPlan[];
      weightsOverride?: ScoringWeights;
      settingsOverride?: SystemSettings;
    }) => {
      const activeUser = opts?.userOverride ?? user;
      const activeWardrobe = opts?.wardrobeOverride ?? wardrobe;
      const activeProfile = opts?.profileOverride ?? activeUser?.profile;
      const activePlans = opts?.plansOverride ?? plans;
      const activeWeights = opts?.weightsOverride ?? scoringWeights;
      const activeSettings = opts?.settingsOverride ?? settings;

      const targetDate = opts?.date ?? selectedDate;
      const targetOccasion = opts?.occasion ?? activeProfile?.defaultOccasion ?? occasion;
      const targetWeather = opts?.weather ?? activeProfile?.defaultWeather ?? weather;
      const targetSeason = opts?.season ?? activeProfile?.defaultSeason ?? season;

      setLoadingBrief(true);
      setBriefError(null);
      try {
        if (activeUser && activeProfile) {
          // 1. Check Firestore briefCache unless forceRefresh is requested
          if (!opts?.forceRefresh) {
            const cached = await fetchCachedDailyBrief(activeUser.id, targetDate);
            if (
              cached &&
              cached.date === targetDate &&
              cached.luckyColour.zodiacSign === activeProfile.zodiacSign &&
              cached.luckyColour.astrologySystem === activeProfile.astrologySystem &&
              cached.context.occasion === targetOccasion &&
              cached.context.weather === targetWeather &&
              cached.context.season === targetSeason
            ) {
              const readyItems = activeWardrobe.filter((w) => !w.inLaundry);
              const readyMap = new Map(readyItems.map((w) => [w.id, w]));
              const hasReadySet =
                readyItems.some((w) => w.category === 'upper') &&
                readyItems.some((w) => w.category === 'lower') &&
                readyItems.some((w) => w.category === 'footwear');
              const canPotentiallyMatchOutfit =
                hasReadySet && wardrobeHasColourMatch(readyItems, cached.luckyColour);

              const valid =
                cached.outfits.length > 0
                  ? cached.outfits.every((o) => {
                      const upper = readyMap.get(o.upperItemId);
                      const lower = readyMap.get(o.lowerItemId);
                      const footwear = readyMap.get(o.footwearItemId);
                      if (!upper || !lower || !footwear) return false;
                      if (o.layerItemId && !readyMap.has(o.layerItemId)) return false;
                      if ((o.accessoryItemIds || []).some((aid) => !readyMap.has(aid))) {
                        return false;
                      }
                      const layer = o.layerItemId ? readyMap.get(o.layerItemId) : undefined;
                      const accs = (o.accessoryItemIds || [])
                        .map((aid) => readyMap.get(aid))
                        .filter((x): x is WardrobeItem => Boolean(x));
                      const pieces = [upper, layer, lower, footwear, ...accs].filter(
                        (x): x is WardrobeItem => Boolean(x)
                      );
                      return pieces.some(
                        (it) =>
                          doesItemMatchColour(it, cached.luckyColour.primaryColour) ||
                          doesItemMatchColour(it, cached.luckyColour.secondaryColour)
                      );
                    })
                  : !canPotentiallyMatchOutfit;

              if (valid) {
                setBrief(cached);
                recordBriefColours(cached);
                return;
              }
            }
          }

          // 2. Enforce daily AI usage quota
          const activePlan =
            activePlans.find((p) => p.id === activeUser.membershipTier) ||
            DEFAULT_PLANS.find((p) => p.id === activeUser.membershipTier) ||
            DEFAULT_PLANS[0];
          const usedToday =
            activeUser.lastAiUsageDate === todayIso ? activeUser.aiCallsToday : 0;
          if (activePlan.maxDailyAiCalls !== -1 && usedToday >= activePlan.maxDailyAiCalls) {
            throw new Error(
              `You have reached today's AI limit (${activePlan.maxDailyAiCalls}) on the ${activePlan.name} plan. Upgrade in Membership for more recommendations.`
            );
          }

          const freshToken = (await auth.currentUser?.getIdToken()) ?? authToken;
          const res = await fetch('/api/daily-brief', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(freshToken ? { 'X-Firebase-Auth': freshToken } : {}),
            },
            body: JSON.stringify({
              date: targetDate,
              occasion: targetOccasion,
              weather: targetWeather,
              season: targetSeason,
              profile: activeProfile,
              wardrobe: activeWardrobe,
              scoringWeights: activeWeights,
              tone: activeSettings.horoscopeTone,
              maxOutfits: activePlan.maxOutfitRecommendations,
            }),
          });

          const data = await expectJson<DailyBriefResponse>(
            res,
            'Failed to generate daily brief.'
          );
          setBrief(data);
          recordBriefColours(data);

          await saveDailyBriefCache(activeUser.id, data);
          await incrementUserAiUsage(
            activeUser.id,
            activeUser.aiCallsToday,
            activeUser.lastAiUsageDate
          );

          if (activeUser.notificationPrefs.inAppEnabled) {
            const reminderExists = notificationsRef.current.some(
              (n) => n.type === 'tomorrow_colour' && n.targetDate === data.tomorrowDate
            );
            if (!reminderExists) {
              await createNotificationInFirestore(activeUser.id, {
                type: 'tomorrow_colour',
                title: `Tomorrow's AstroColour is ${data.tomorrowColour.primaryColour.name}`,
                message: `Reminder scheduled for ${activeUser.notificationPrefs.reminderTime}: Prepare your outfit tonight for ${data.tomorrowDate}. ${data.tomorrowColour.explanation}`,
                colourHex: data.tomorrowColour.primaryColour.hex,
                targetDate: data.tomorrowDate,
              });
            }
          }
          return;
        }

        // Unauthenticated fallback
        const res = await fetch('/api/daily-brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            date: targetDate,
            occasion: targetOccasion,
            weather: targetWeather,
            season: targetSeason,
          }),
        });
        const data = await expectJson<DailyBriefResponse>(
          res,
          'Failed to generate daily brief.'
        );
        setBrief(data);
        recordBriefColours(data);
      } catch (err) {
        setBriefError(
          err instanceof Error ? err.message : 'Unable to generate daily recommendations.'
        );
      } finally {
        setLoadingBrief(false);
      }
    },
    [
      authToken,
      occasion,
      plans,
      recordBriefColours,
      scoringWeights,
      season,
      selectedDate,
      settings,
      todayIso,
      user,
      wardrobe,
      weather,
    ]
  );

  // Firebase Authentication State & Firestore Workspace Subscriptions
  useEffect(() => {
    let unsubWorkspace: (() => void) | null = null;
    let cancelled = false;

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (unsubWorkspace) {
        unsubWorkspace();
        unsubWorkspace = null;
      }

      if (!fbUser) {
        if (cancelled) return;
        briefInitializedForUidRef.current = null;
        setFirebaseUser(null);
        setAuthToken(null);
        setUser(null);
        setWardrobe([]);
        setWardrobeLoaded(false);
        setSavedOutfits([]);
        setCalendar([]);
        setNotifications([]);
        setBrief(null);
        setExploredColours({});
        setSelectedDate(todayIso);
        setPlans(DEFAULT_PLANS);
        setScoringWeights(DEFAULT_WEIGHTS);
        setSettings(DEFAULT_SETTINGS);
        setAuthReady(true);
        return;
      }

      try {
        setSuspendedMessage(null);
        const token = await fbUser.getIdToken();
        const provisioned = await ensureUserProvisioned(fbUser);
        if (cancelled) return;

        if (provisioned.suspended) {
          setSuspendedMessage('This account has been suspended by the administrator.');
          await signOut(auth);
          setAuthReady(true);
          return;
        }

        const cfg = await fetchGlobalConfig();
        if (cancelled) return;

        setFirebaseUser(fbUser);
        setAuthToken(token);
        setUser(provisioned);
        setPlans(cfg.plans);
        setScoringWeights(cfg.scoringWeights);
        setSettings(cfg.settings);
        setOccasion(provisioned.profile.defaultOccasion);
        setWeather(provisioned.profile.defaultWeather);
        setSeason(provisioned.profile.defaultSeason);
        setSelectedDate(todayIso);
        setExploredColours({});
        setAuthModalOpen(false);
        setWardrobeLoaded(false);
        briefInitializedForUidRef.current = null;

        unsubWorkspace = subscribeUserWorkspace(fbUser, provisioned.role, {
          onUser: (nextUser) => {
            if (nextUser.suspended) {
              setSuspendedMessage('This account has been suspended by the administrator.');
              void signOut(auth);
              return;
            }
            setUser(nextUser);
          },
          onWardrobe: (items) => {
            setWardrobe(items);
            setWardrobeLoaded(true);
          },
          onSavedOutfits: (outfits) => setSavedOutfits(outfits),
          onCalendar: (entries) => setCalendar(entries),
          onNotifications: (notifs) => setNotifications(notifs),
        });
      } catch (err) {
        if (!cancelled) {
          setBriefError(
            err instanceof Error ? err.message : 'Unable to connect to your Cloud Firestore account.'
          );
        }
      } finally {
        if (!cancelled) {
          setAuthReady(true);
        }
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
      if (unsubWorkspace) unsubWorkspace();
    };
  }, [todayIso]);

  // Trigger initial daily brief once Firestore wardrobe snapshot has loaded
  useEffect(() => {
    if (!authReady || !user || !wardrobeLoaded) return;
    if (briefInitializedForUidRef.current === user.id) return;
    briefInitializedForUidRef.current = user.id;

    void fetchBrief({
      date: todayIso,
      occasion: user.profile.defaultOccasion,
      weather: user.profile.defaultWeather,
      season: user.profile.defaultSeason,
      userOverride: user,
      profileOverride: user.profile,
      wardrobeOverride: wardrobe,
      plansOverride: plans,
      weightsOverride: scoringWeights,
      settingsOverride: settings,
    });
  }, [authReady, fetchBrief, plans, scoringWeights, settings, todayIso, user, wardrobe, wardrobeLoaded]);

  // Refresh daily brief automatically when uploaded wardrobe changes and user triggers a wardrobe mutation
  useEffect(() => {
    if (!authReady || !user || !wardrobeLoaded) return;
    if (!pendingBriefRefreshRef.current) return;
    pendingBriefRefreshRef.current = false;
    if (!canUseAi) return;
    void fetchBrief({
      forceRefresh: true,
      wardrobeOverride: wardrobe,
    });
  }, [authReady, canUseAi, fetchBrief, user, wardrobe, wardrobeLoaded]);

  const handleLogout = async () => {
    await signOut(auth);
    setActiveTab('daily');
    setAuthModalOpen(false);
  };

  const handleContextChange = (next: {
    date?: string;
    occasion?: OccasionType;
    weather?: WeatherCondition;
    season?: SeasonType;
  }) => {
    const d = next.date ?? selectedDate;
    const o = next.occasion ?? occasion;
    const w = next.weather ?? weather;
    const s = next.season ?? season;
    if (next.date) setSelectedDate(d);
    if (next.occasion) setOccasion(o);
    if (next.weather) setWeather(w);
    if (next.season) setSeason(s);
    void fetchBrief({ date: d, occasion: o, weather: w, season: s, forceRefresh: false });
  };

  const handleSaveBatch = async (items: Partial<WardrobeItem>[]) => {
    if (!user) throw new Error('Please sign in to save wardrobe items.');
    const addedCount = await addWardrobeBatchToFirestore(user.id, items, wardrobe, currentPlan);
    if (addedCount > 0) {
      pendingBriefRefreshRef.current = true;
    }
  };

  const handleSaveSingle = async (
    item: Omit<WardrobeItem, 'id' | 'userId' | 'wearCount' | 'createdAt'>
  ) => {
    if (!user) throw new Error('Please sign in to add garments.');
    await addWardrobeItemToFirestore(user.id, item, currentPlan, wardrobe.length);
    pendingBriefRefreshRef.current = true;
  };

  const handleUpdateWardrobeItem = async (id: string, patch: Partial<WardrobeItem>) => {
    if (!user) return;
    await updateWardrobeItemInFirestore(user.id, id, patch);
    const affectsShownOutfit = Boolean(
      brief?.outfits.some(
        (o) =>
          o.upperItemId === id ||
          o.layerItemId === id ||
          o.lowerItemId === id ||
          o.footwearItemId === id ||
          o.accessoryItemIds.includes(id)
      )
    );
    if (affectsShownOutfit || (brief && brief.outfits.length === 0)) {
      pendingBriefRefreshRef.current = true;
    }
  };

  const handleDeleteWardrobeItem = async (id: string) => {
    if (!user) return;
    await deleteWardrobeItemFromFirestore(user.id, id);
    const affectsShownOutfit = Boolean(
      brief?.outfits.some(
        (o) =>
          o.upperItemId === id ||
          o.layerItemId === id ||
          o.lowerItemId === id ||
          o.footwearItemId === id ||
          o.accessoryItemIds.includes(id)
      )
    );
    if (affectsShownOutfit) {
      pendingBriefRefreshRef.current = true;
    }
  };

  const handleSaveOutfit = async (outfit: RecommendedOutfit) => {
    if (!user || !brief) throw new Error('Please sign in to save outfits.');
    await saveOutfitToFirestore(user.id, {
      title: outfit.title,
      occasion,
      upperItemId: outfit.upperItemId,
      layerItemId: outfit.layerItemId ?? null,
      lowerItemId: outfit.lowerItemId,
      footwearItemId: outfit.footwearItemId,
      accessoryItemIds: outfit.accessoryItemIds,
      overallScore: outfit.scores.overall,
      luckyColourName: brief.luckyColour.primaryColour.name,
      luckyColourHex: brief.luckyColour.primaryColour.hex,
      isFavourite: true,
    });
  };

  const handleScheduleOutfit = async (
    outfit: RecommendedOutfit,
    targetDate: string,
    status: 'planned' | 'worn'
  ) => {
    if (!user || !brief) throw new Error('Please sign in to schedule outfits.');
    const targetColour =
      targetDate === brief.tomorrowDate ? brief.tomorrowColour : brief.luckyColour;
    const itemIds = [
      outfit.upperItemId,
      outfit.layerItemId,
      outfit.lowerItemId,
      outfit.footwearItemId,
      ...outfit.accessoryItemIds,
    ].filter((x): x is string => Boolean(x));

    await createCalendarEntryInFirestore(
      user.id,
      {
        date: targetDate,
        occasion,
        colourName: targetColour.primaryColour.name,
        colourHex: targetColour.primaryColour.hex,
        outfitTitle: outfit.title,
        itemIds,
        overallScore: outfit.scores.overall,
        status,
      },
      wardrobe
    );
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] text-[#1C1917]">
        <div className="text-center space-y-2">
          <span className="font-display text-2xl font-semibold tracking-tight">AstroColour</span>
          <p className="text-xs text-[#6B635B]">Connecting your wardrobe...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col bg-white text-[#1C1917]">
        <header className="w-full px-6 lg:px-10 h-16 flex items-center bg-white">
          <span className="font-display text-2xl font-semibold tracking-tight text-[#1C1917] whitespace-nowrap shrink-0">
            AstroColour
          </span>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 bg-white">
          <AuthModal
            open
            variant="page"
            suspendedMessage={suspendedMessage}
            onClose={() => {}}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2] dark:bg-[#12100E] text-[#1C1917] dark:text-[#F5F0E8] transition-colors">
      <Header
        activeTab={activeTab}
        user={user}
        theme={theme}
        unreadCount={unreadCount}
        onSelectTab={setActiveTab}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onOpenUpload={() => setUploadModalOpen(true)}
        onOpenAuth={openAuthModal}
        onLogout={handleLogout}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 lg:px-10 py-8 lg:py-10">
        {activeTab === 'daily' && (
          <DailyDashboard
            brief={brief}
            wardrobe={wardrobe}
            notificationPrefs={user.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFS}
            todayIso={todayIso}
            selectedDate={selectedDate}
            exploredColours={exploredColours}
            occasion={occasion}
            weather={weather}
            season={season}
            loading={loadingBrief}
            error={briefError}
            isAuthenticated={Boolean(user)}
            onChangeContext={handleContextChange}
            onRefresh={() => void fetchBrief({ forceRefresh: true })}
            onOpenUpload={() => setUploadModalOpen(true)}
            onOpenWardrobe={() => setActiveTab('wardrobe')}
            onOpenAuth={openAuthModal}
            onSaveOutfit={handleSaveOutfit}
            onScheduleOutfit={handleScheduleOutfit}
          />
        )}

        {activeTab === 'wardrobe' && (
          <WardrobeManager
            wardrobe={wardrobe}
            authToken={authToken}
            isAuthenticated={Boolean(user)}
            onOpenUpload={() => setUploadModalOpen(true)}
            onOpenAuth={openAuthModal}
            onUpdateItem={handleUpdateWardrobeItem}
            onDeleteItem={handleDeleteWardrobeItem}
          />
        )}

        {activeTab === 'calendar' && (
          <OutfitCalendarView
            calendar={calendar}
            savedOutfits={savedOutfits}
            wardrobe={wardrobe}
            isAuthenticated={Boolean(user)}
            onOpenAuth={openAuthModal}
            onMarkWorn={async (entryId) => {
              const target = calendar.find((c) => c.id === entryId);
              if (!target) return;
              await markCalendarEntryWornInFirestore(user.id, target, wardrobe);
            }}
            onDeleteCalendar={async (entryId) => {
              await deleteCalendarEntryFromFirestore(user.id, entryId);
            }}
            onToggleFavourite={async (saved) => {
              await toggleSavedOutfitFavouriteInFirestore(
                user.id,
                saved.id,
                !saved.isFavourite
              );
            }}
            onDeleteSaved={async (savedId) => {
              await deleteSavedOutfitFromFirestore(user.id, savedId);
            }}
            onScheduleSaved={async (saved, date) => {
              const itemIds = [
                saved.upperItemId,
                saved.layerItemId,
                saved.lowerItemId,
                saved.footwearItemId,
                ...saved.accessoryItemIds,
              ].filter((x): x is string => Boolean(x));
              await createCalendarEntryInFirestore(
                user.id,
                {
                  date,
                  occasion: saved.occasion,
                  colourName: saved.luckyColourName,
                  colourHex: saved.luckyColourHex,
                  outfitTitle: saved.title,
                  itemIds,
                  overallScore: saved.overallScore,
                  status: 'planned',
                },
                wardrobe
              );
            }}
          />
        )}

        {activeTab === 'notifications' && (
          <NotificationCenter
            notifications={notifications}
            prefs={user.notificationPrefs}
            onMarkRead={async (id) => {
              await markNotificationReadInFirestore(user.id, id);
            }}
            onMarkAllRead={async () => {
              await markAllNotificationsReadInFirestore(user.id, notifications);
            }}
            onDeleteNotification={async (id) => {
              await deleteNotificationFromFirestore(user.id, id);
            }}
            onSavePrefs={async (prefs: NotificationPreferences) => {
              await updateNotificationPrefsInFirestore(user.id, prefs);
            }}
          />
        )}

        {activeTab === 'membership' && (
          <MembershipView
            plans={plans}
            user={user}
            wardrobeCount={wardrobe.length}
            onOpenAuth={openAuthModal}
            onCheckout={async (planId: MembershipTierId, method: PaymentRecord['method']) => {
              const selectedPlan = plans.find((p) => p.id === planId && p.active);
              if (!selectedPlan) {
                throw new Error('Selected membership plan is unavailable.');
              }
              return checkoutMembershipInFirestore(user, selectedPlan, method);
            }}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            user={user}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            onOpenAuth={openAuthModal}
            onSaveProfile={async (nextProfile: UserProfile) => {
              await updateUserProfileInFirestore(user.id, nextProfile);
              await fetchBrief({
                forceRefresh: true,
                profileOverride: nextProfile,
              });
            }}
          />
        )}

        {activeTab === 'admin' && user.role === 'master_owner' && firebaseUser && (
          <AdminDashboard
            currentUserId={user.id}
            onPlansUpdated={() => {
              void reloadGlobalConfig();
            }}
          />
        )}
      </main>

      <footer className="border-t border-[#E6DFD3] dark:border-[#2C2721] bg-[#FAF7F2] dark:bg-[#12100E]">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-10 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6B635B] dark:text-[#A89F91]">
          <span>AstroColour — Align Your Style With The Stars.</span>
          <span>
            Horoscope suggestions are for personal guidance &amp; entertainment. Outfits use only your uploaded wardrobe.
          </span>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        suspendedMessage={suspendedMessage}
        onClose={() => setAuthModalOpen(false)}
      />

      <WardrobeUploadModal
        open={uploadModalOpen}
        authToken={authToken}
        canRunAiExtract={canUseAi}
        quotaExceededMessage={`Daily AI usage limit reached (${currentPlan.maxDailyAiCalls}) for your ${currentPlan.name} plan.`}
        onAfterExtract={async () => {
          await incrementUserAiUsage(
            user.id,
            user.aiCallsToday,
            user.lastAiUsageDate
          );
        }}
        onClose={() => setUploadModalOpen(false)}
        onSaveBatch={handleSaveBatch}
        onSaveSingle={handleSaveSingle}
      />
    </div>
  );
}
