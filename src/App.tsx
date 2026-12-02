import React, { useCallback, useEffect, useState } from 'react';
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
  SeasonType,
  UserProfile,
  WardrobeItem,
  WeatherCondition,
} from './types.ts';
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
import { expectJson, readJsonSafe } from './utils/api.ts';

const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  reminderTime: '20:00',
  inAppEnabled: true,
  emailEnabled: true,
  pushEnabled: false,
  whatsappEnabled: false,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('daily');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  // Session token kept strictly in JS/React memory (never localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [masterOwnerEmail, setMasterOwnerEmail] = useState('voyaramedia@gmail.com');
  const [masterOwnerClaimed, setMasterOwnerClaimed] = useState(false);

  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [savedOutfits, setSavedOutfits] = useState<SavedOutfit[]>([]);
  const [calendar, setCalendar] = useState<CalendarEntry[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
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
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [uploadModalOpen, setUploadModalOpen] = useState(false);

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

  const openAuthModal = useCallback((initial: 'login' | 'register' = 'login') => {
    setAuthInitialMode(initial);
    setAuthModalOpen(true);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark' && Boolean(user)) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme, user]);

  const fetchBrief = useCallback(
    async (
      tokenOverride?: string | null,
      opts?: {
        date?: string;
        occasion?: OccasionType;
        weather?: WeatherCondition;
        season?: SeasonType;
        forceRefresh?: boolean;
      }
    ) => {
      setLoadingBrief(true);
      setBriefError(null);
      try {
        const activeToken = tokenOverride !== undefined ? tokenOverride : authToken;
        const res = await fetch('/api/daily-brief', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
          },
          body: JSON.stringify({
            date: opts?.date ?? selectedDate,
            occasion: opts?.occasion ?? occasion,
            weather: opts?.weather ?? weather,
            season: opts?.season ?? season,
            forceRefresh: opts?.forceRefresh ?? false,
          }),
        });
        const data = await expectJson<DailyBriefResponse & { user?: PublicUser }>(
          res,
          'Failed to generate daily brief.'
        );
        setBrief(data);
        recordBriefColours(data);
        if (data.user) setUser(data.user);
      } catch (err) {
        setBriefError(err instanceof Error ? err.message : 'Unable to generate daily recommendations.');
      } finally {
        setLoadingBrief(false);
      }
    },
    [authToken, occasion, recordBriefColours, season, selectedDate, weather]
  );

  const loadAuthenticatedState = useCallback(
    async (token: string) => {
      try {
        const res = await fetch('/api/me/state', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await expectJson<{
          user: PublicUser;
          wardrobe?: WardrobeItem[];
          savedOutfits?: SavedOutfit[];
          calendar?: CalendarEntry[];
          notifications?: AppNotification[];
          plans?: MembershipPlan[];
          cachedBrief?: DailyBriefResponse | null;
        }>(res, 'Unable to load workspace state.');

        setUser(data.user);
        setWardrobe(data.wardrobe || []);
        setSavedOutfits(data.savedOutfits || []);
        setCalendar(data.calendar || []);
        setNotifications(data.notifications || []);
        setPlans(data.plans || []);

        const initOcc = data.user?.profile?.defaultOccasion ?? 'Office';
        const initWea = data.user?.profile?.defaultWeather ?? 'Mild & Breezy (16–23°C)';
        const initSea = data.user?.profile?.defaultSeason ?? 'Autumn';
        setOccasion(initOcc);
        setWeather(initWea);
        setSeason(initSea);

        if (data.cachedBrief) {
          setBrief(data.cachedBrief);
          recordBriefColours(data.cachedBrief);
          setSelectedDate(data.cachedBrief.date);
        } else {
          await fetchBrief(token, {
            date: todayIso,
            occasion: initOcc,
            weather: initWea,
            season: initSea,
          });
        }
      } catch (err) {
        setBriefError(err instanceof Error ? err.message : 'Unable to load workspace state.');
      }
    },
    [fetchBrief, recordBriefColours, todayIso]
  );

  const loadAuthStatus = useCallback(async () => {
    try {
      const statusRes = await fetch('/api/auth/status');
      if (statusRes.ok) {
        const st = await readJsonSafe(statusRes);
        setMasterOwnerEmail((st.masterOwnerEmail as string) || 'voyaramedia@gmail.com');
        setMasterOwnerClaimed(Boolean(st.masterOwnerClaimed));
      }
    } catch {
      // ignore transient auth status error
    }
  }, []);

  useEffect(() => {
    loadAuthStatus();
  }, [loadAuthStatus]);

  // Mandatory Master Owner password change event bridge
  useEffect(() => {
    const handler = async (e: Event) => {
      const custom = e as CustomEvent<{
        currentPassword: string;
        newPassword: string;
        resolve: (u: PublicUser) => void;
        reject: (msg: string) => void;
      }>;
      if (!authToken) {
        custom.detail.reject('Session not found.');
        return;
      }
      try {
        const res = await fetch('/api/auth/change-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            currentPassword: custom.detail.currentPassword,
            newPassword: custom.detail.newPassword,
          }),
        });
        const data = await expectJson<{ user: PublicUser }>(res, 'Password update failed.');
        custom.detail.resolve(data.user);
      } catch (err) {
        custom.detail.reject(err instanceof Error ? err.message : 'Password update failed.');
      }
    };
    window.addEventListener('astrocolour:change-password', handler);
    return () => window.removeEventListener('astrocolour:change-password', handler);
  }, [authToken]);

  const handleAuthenticated = async (token: string, authedUser: PublicUser) => {
    setAuthToken(token);
    setUser(authedUser);
    setExploredColours({});
    setSelectedDate(todayIso);
    setAuthModalOpen(false);
    if (authedUser.role === 'master_owner') {
      setMasterOwnerClaimed(true);
    }
    await loadAuthenticatedState(token);
  };

  const handleLogout = async () => {
    setAuthToken(null);
    setUser(null);
    setWardrobe([]);
    setSavedOutfits([]);
    setCalendar([]);
    setNotifications([]);
    setBrief(null);
    setExploredColours({});
    setSelectedDate(todayIso);
    setActiveTab('daily');
    setAuthInitialMode('login');
    setAuthModalOpen(false);
    await loadAuthStatus();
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
    fetchBrief(authToken, { date: d, occasion: o, weather: w, season: s, forceRefresh: false });
  };

  const handleSaveBatch = async (items: Partial<WardrobeItem>[]) => {
    if (!authToken) throw new Error('Please sign in to save wardrobe items.');
    const CHUNK_SIZE = 3;
    const allCreated: WardrobeItem[] = [];
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const chunk = items.slice(i, i + CHUNK_SIZE);
      const res = await fetch('/api/wardrobe/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ items: chunk }),
      });
      const data = await expectJson<{ created: WardrobeItem[] }>(res, 'Batch import failed.');
      if (Array.isArray(data.created)) {
        allCreated.push(...data.created);
      }
    }
    if (allCreated.length > 0) {
      setWardrobe((prev) => [...allCreated, ...prev]);
    }
  };

  const handleSaveSingle = async (
    item: Omit<WardrobeItem, 'id' | 'userId' | 'wearCount' | 'createdAt'>
  ) => {
    if (!authToken) throw new Error('Please sign in to add garments.');
    const res = await fetch('/api/wardrobe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(item),
    });
    const data = await expectJson<WardrobeItem>(res, 'Failed to add garment.');
    setWardrobe((prev) => [data, ...prev]);
  };

  const handleUpdateWardrobeItem = async (id: string, patch: Partial<WardrobeItem>) => {
    if (!authToken) return;
    const res = await fetch(`/api/wardrobe/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(patch),
    });
    const updated = await expectJson<WardrobeItem>(res, 'Failed to update garment.');
    setWardrobe((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
  };

  const handleDeleteWardrobeItem = async (id: string) => {
    if (!authToken) return;
    const res = await fetch(`/api/wardrobe/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    await expectJson(res, 'Failed to delete garment.');
    setWardrobe((prev) => prev.filter((w) => w.id !== id));
  };

  const handleSaveOutfit = async (outfit: RecommendedOutfit) => {
    if (!authToken || !brief) throw new Error('Please sign in to save outfits.');
    const res = await fetch('/api/saved-outfits', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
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
      }),
    });
    const saved = await expectJson<SavedOutfit>(res, 'Failed to save outfit.');
    setSavedOutfits((prev) => [saved, ...prev]);
  };

  const handleScheduleOutfit = async (
    outfit: RecommendedOutfit,
    targetDate: string,
    status: 'planned' | 'worn'
  ) => {
    if (!authToken || !brief) throw new Error('Please sign in to schedule outfits.');
    const targetColour =
      targetDate === brief.tomorrowDate ? brief.tomorrowColour : brief.luckyColour;
    const itemIds = [
      outfit.upperItemId,
      outfit.layerItemId,
      outfit.lowerItemId,
      outfit.footwearItemId,
      ...outfit.accessoryItemIds,
    ].filter((x): x is string => Boolean(x));

    const res = await fetch('/api/calendar', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        date: targetDate,
        occasion,
        colourName: targetColour.primaryColour.name,
        colourHex: targetColour.primaryColour.hex,
        outfitTitle: outfit.title,
        itemIds,
        overallScore: outfit.scores.overall,
        status,
      }),
    });
    const data = await expectJson<{ entry: CalendarEntry; wardrobe?: WardrobeItem[] }>(
      res,
      'Failed to schedule outfit.'
    );
    setCalendar((prev) => [data.entry, ...prev]);
    if (Array.isArray(data.wardrobe)) setWardrobe(data.wardrobe);
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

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
            initialMode={authInitialMode}
            masterOwnerEmail={masterOwnerEmail}
            masterOwnerClaimed={masterOwnerClaimed}
            forcePasswordChangeUser={null}
            onClose={() => {}}
            onAuthenticated={handleAuthenticated}
            onPasswordChanged={(updated) => setUser(updated)}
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
        onOpenAuth={() => openAuthModal('login')}
        onLogout={handleLogout}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 lg:px-10 py-8 lg:py-10">
        {activeTab === 'daily' && (
          <DailyDashboard
            brief={brief}
            wardrobe={wardrobe}
            notificationPrefs={user?.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFS}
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
            onRefresh={() => fetchBrief(authToken, { forceRefresh: true })}
            onOpenUpload={() => setUploadModalOpen(true)}
            onOpenWardrobe={() => setActiveTab('wardrobe')}
            onOpenAuth={(mode) => openAuthModal(mode ?? 'login')}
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
            onOpenAuth={() => openAuthModal('login')}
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
            onOpenAuth={() => openAuthModal('login')}
            onMarkWorn={async (entryId) => {
              if (!authToken) return;
              const res = await fetch(`/api/calendar/${entryId}`, {
                method: 'PATCH',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${authToken}`,
                },
                body: JSON.stringify({ status: 'worn' }),
              });
              const data = await expectJson<{ entry: CalendarEntry; wardrobe?: WardrobeItem[] }>(
                res,
                'Failed to update calendar entry.'
              );
              setCalendar((prev) =>
                prev.map((c) => (c.id === entryId ? data.entry : c))
              );
              if (Array.isArray(data.wardrobe)) setWardrobe(data.wardrobe);
            }}
            onDeleteCalendar={async (entryId) => {
              if (!authToken) return;
              const res = await fetch(`/api/calendar/${entryId}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${authToken}` },
              });
              await expectJson(res, 'Failed to delete calendar entry.');
              setCalendar((prev) => prev.filter((c) => c.id !== entryId));
            }}
            onToggleFavourite={async (saved) => {
              if (!authToken) return;
              const res = await fetch(`/api/saved-outfits/${saved.id}`, {
                method: 'PATCH',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${authToken}`,
                },
                body: JSON.stringify({ isFavourite: !saved.isFavourite }),
              });
              const updated = await expectJson<SavedOutfit>(res, 'Failed to update saved outfit.');
              setSavedOutfits((prev) =>
                prev.map((s) => (s.id === updated.id ? updated : s))
              );
            }}
            onDeleteSaved={async (savedId) => {
              if (!authToken) return;
              const res = await fetch(`/api/saved-outfits/${savedId}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${authToken}` },
              });
              await expectJson(res, 'Failed to delete saved outfit.');
              setSavedOutfits((prev) => prev.filter((s) => s.id !== savedId));
            }}
            onScheduleSaved={async (saved, date) => {
              if (!authToken) return;
              const itemIds = [
                saved.upperItemId,
                saved.layerItemId,
                saved.lowerItemId,
                saved.footwearItemId,
                ...saved.accessoryItemIds,
              ].filter((x): x is string => Boolean(x));
              const res = await fetch('/api/calendar', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${authToken}`,
                },
                body: JSON.stringify({
                  date,
                  occasion: saved.occasion,
                  colourName: saved.luckyColourName,
                  colourHex: saved.luckyColourHex,
                  outfitTitle: saved.title,
                  itemIds,
                  overallScore: saved.overallScore,
                  status: 'planned',
                }),
              });
              const data = await expectJson<{ entry: CalendarEntry }>(res, 'Failed to schedule outfit.');
              setCalendar((prev) => [data.entry, ...prev]);
            }}
          />
        )}

        {activeTab === 'notifications' && user && (
          <NotificationCenter
            notifications={notifications}
            prefs={user.notificationPrefs}
            onMarkRead={async (id) => {
              if (!authToken) return;
              const res = await fetch(`/api/notifications/${id}/read`, {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${authToken}` },
              });
              await expectJson(res, 'Failed to mark alert as read.');
              setNotifications((prev) =>
                prev.map((n) => (n.id === id ? { ...n, read: true } : n))
              );
            }}
            onMarkAllRead={async () => {
              if (!authToken) return;
              const res = await fetch('/api/notifications/read-all', {
                method: 'POST',
                headers: { Authorization: `Bearer ${authToken}` },
              });
              await expectJson(res, 'Failed to mark alerts as read.');
              setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
            }}
            onDeleteNotification={async (id) => {
              if (!authToken) return;
              const res = await fetch(`/api/notifications/${id}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${authToken}` },
              });
              await expectJson(res, 'Failed to delete alert.');
              setNotifications((prev) => prev.filter((n) => n.id !== id));
            }}
            onSavePrefs={async (prefs) => {
              if (!authToken) return;
              const res = await fetch('/api/me/notification-prefs', {
                method: 'PUT',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${authToken}`,
                },
                body: JSON.stringify(prefs),
              });
              const data = await expectJson<{ user: PublicUser }>(
                res,
                'Failed to save notification preferences.'
              );
              setUser(data.user);
            }}
          />
        )}

        {activeTab === 'membership' && (
          <MembershipView
            plans={plans}
            user={user}
            wardrobeCount={wardrobe.length}
            onOpenAuth={() => openAuthModal('login')}
            onCheckout={async (planId: MembershipTierId, method: PaymentRecord['method']) => {
              const res = await fetch('/api/membership/checkout', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${authToken}`,
                },
                body: JSON.stringify({ planId, method }),
              });
              const data = await expectJson<{ user: PublicUser; payment: PaymentRecord }>(
                res,
                'Checkout failed.'
              );
              setUser(data.user);
              return data.payment;
            }}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            user={user}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            onOpenAuth={() => openAuthModal('login')}
            onSaveProfile={async (nextProfile: UserProfile) => {
              if (!authToken) return;
              const res = await fetch('/api/me/profile', {
                method: 'PUT',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${authToken}`,
                },
                body: JSON.stringify(nextProfile),
              });
              const data = await expectJson<{ user: PublicUser }>(res, 'Failed to save profile.');
              setUser(data.user);
              await fetchBrief(authToken, { forceRefresh: true });
            }}
            onVerifyEmail={async (code: string) => {
              if (!authToken) return;
              const res = await fetch('/api/auth/verify-email', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${authToken}`,
                },
                body: JSON.stringify({ code }),
              });
              const data = await expectJson<{ user: PublicUser }>(res, 'Verification failed.');
              setUser(data.user);
            }}
            onToggle2FA={async () => {
              if (!authToken) return;
              const res = await fetch('/api/auth/toggle-2fa', {
                method: 'POST',
                headers: { Authorization: `Bearer ${authToken}` },
              });
              const data = await expectJson<{ user: PublicUser }>(res, 'Failed to update 2FA.');
              setUser(data.user);
            }}
            onChangePassword={async (currentPassword: string, newPassword: string) => {
              if (!authToken) return;
              const res = await fetch('/api/auth/change-password', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${authToken}`,
                },
                body: JSON.stringify({ currentPassword, newPassword }),
              });
              const data = await expectJson<{ user: PublicUser }>(res, 'Password update failed.');
              setUser(data.user);
            }}
          />
        )}

        {activeTab === 'admin' && user?.role === 'master_owner' && authToken && (
          <AdminDashboard
            authToken={authToken}
            onPlansUpdated={() => loadAuthenticatedState(authToken)}
          />
        )}
      </main>

      <footer className="border-t border-[#E6DFD3] dark:border-[#2C2721] bg-[#FAF7F2] dark:bg-[#12100E]">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-10 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6B635B] dark:text-[#A89F91]">
          <span>AstroColour — Align Your Style With The Stars.</span>
          <span>
            Horoscope suggestions are for personal guidance &amp; entertainment. Outfits use only your owned wardrobe.
          </span>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        initialMode={authInitialMode}
        masterOwnerEmail={masterOwnerEmail}
        masterOwnerClaimed={masterOwnerClaimed}
        forcePasswordChangeUser={user?.mustChangePassword ? user : null}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
        onPasswordChanged={(updated) => setUser(updated)}
      />

      <WardrobeUploadModal
        open={uploadModalOpen}
        authToken={authToken}
        onClose={() => setUploadModalOpen(false)}
        onSaveBatch={handleSaveBatch}
        onSaveSingle={handleSaveSingle}
      />
    </div>
  );
}
