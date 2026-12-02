import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BellRing,
  Bookmark,
  Calendar,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  RefreshCw,
  RotateCcw,
  Share2,
  Upload,
  X,
} from 'lucide-react';
import type {
  DailyBriefResponse,
  NotificationPreferences,
  OccasionType,
  RecommendedOutfit,
  SeasonType,
  WardrobeCategory,
  WardrobeItem,
  WeatherCondition,
} from '../types.ts';
import { OCCASIONS, SEASONS, WEATHER_OPTIONS } from '../types.ts';
import {
  addDaysToIsoDate,
  computeOutfitScores,
  doesItemMatchColour,
  formatReadableDate,
  formatShortWeekdayDate,
} from '../utils/colorMath.ts';
import { GarmentMedia } from './GarmentMedia.tsx';

interface DailyDashboardProps {
  brief: DailyBriefResponse | null;
  wardrobe: WardrobeItem[];
  notificationPrefs: NotificationPreferences;
  todayIso: string;
  selectedDate: string;
  exploredColours: Record<string, { colourName: string; colourHex: string; secondaryName: string }>;
  occasion: OccasionType;
  weather: WeatherCondition;
  season: SeasonType;
  loading: boolean;
  error: string | null;
  isAuthenticated: boolean;
  onChangeContext: (next: {
    date?: string;
    occasion?: OccasionType;
    weather?: WeatherCondition;
    season?: SeasonType;
  }) => void;
  onRefresh: () => void;
  onOpenUpload: () => void;
  onOpenWardrobe: () => void;
  onOpenAuth: (mode?: 'login' | 'register') => void;
  onSaveOutfit: (outfit: RecommendedOutfit) => Promise<void>;
  onScheduleOutfit: (outfit: RecommendedOutfit, targetDate: string, status: 'planned' | 'worn') => Promise<void>;
}

type SlotKey = 'upper' | 'layer' | 'lower' | 'footwear';

export const DailyDashboard: React.FC<DailyDashboardProps> = ({
  brief,
  wardrobe,
  notificationPrefs,
  todayIso,
  selectedDate,
  exploredColours,
  occasion,
  weather,
  season,
  loading,
  error,
  isAuthenticated,
  onChangeContext,
  onRefresh,
  onOpenUpload,
  onOpenWardrobe,
  onOpenAuth,
  onSaveOutfit,
  onScheduleOutfit,
}) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [compareMode, setCompareMode] = useState(false);
  const [showTomorrowDetail, setShowTomorrowDetail] = useState(false);
  const [swaps, setSwaps] = useState<Record<string, Partial<RecommendedOutfit>>>({});
  const [swapSlot, setSwapSlot] = useState<SlotKey | null>(null);
  const [scheduleDate, setScheduleDate] = useState<string>(brief?.tomorrowDate || selectedDate);
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);

  useEffect(() => {
    if (brief?.tomorrowDate) {
      setScheduleDate(brief.tomorrowDate);
    }
    setSelectedIndex(0);
    setSwapSlot(null);
  }, [brief?.generatedAt, brief?.tomorrowDate]);

  const readyItems = useMemo(() => wardrobe.filter((w) => !w.inLaundry), [wardrobe]);
  const itemMap = useMemo(() => new Map(readyItems.map((w) => [w.id, w])), [readyItems]);

  const readyUppersCount = useMemo(
    () => readyItems.filter((w) => w.category === 'upper').length,
    [readyItems]
  );
  const readyLowersCount = useMemo(
    () => readyItems.filter((w) => w.category === 'lower').length,
    [readyItems]
  );
  const readyFootwearCount = useMemo(
    () => readyItems.filter((w) => w.category === 'footwear').length,
    [readyItems]
  );
  const readyAccessoriesCount = useMemo(
    () => readyItems.filter((w) => w.category === 'accessories').length,
    [readyItems]
  );

  const resolveOutfit = (raw: RecommendedOutfit | undefined): RecommendedOutfit | null => {
    if (!raw || !brief) return null;
    const override = swaps[raw.id];
    const merged: RecommendedOutfit = override ? { ...raw, ...override } : raw;

    const upper = itemMap.get(merged.upperItemId);
    const lower = itemMap.get(merged.lowerItemId);
    const footwear = itemMap.get(merged.footwearItemId);
    if (
      !upper ||
      upper.category !== 'upper' ||
      !lower ||
      lower.category !== 'lower' ||
      !footwear ||
      footwear.category !== 'footwear'
    ) {
      return null;
    }

    const layerCandidate = merged.layerItemId ? itemMap.get(merged.layerItemId) : undefined;
    const layer =
      layerCandidate && layerCandidate.category === 'upper' && layerCandidate.id !== upper.id
        ? layerCandidate
        : null;

    const validAccessoryIds = merged.accessoryItemIds.filter((id) => {
      const acc = itemMap.get(id);
      return Boolean(acc && acc.category === 'accessories');
    });
    const accessories = validAccessoryIds
      .map((id) => itemMap.get(id))
      .filter((x): x is WardrobeItem => Boolean(x));

    const outfitItems = [upper, layer, lower, footwear, ...accessories].filter(
      (x): x is WardrobeItem => Boolean(x)
    );
    const hasColourMatch = outfitItems.some(
      (it) =>
        doesItemMatchColour(it, brief.luckyColour.primaryColour) ||
        doesItemMatchColour(it, brief.luckyColour.secondaryColour)
    );
    if (!hasColourMatch) {
      return null;
    }

    if (!override && validAccessoryIds.length === merged.accessoryItemIds.length && layer?.id === (merged.layerItemId ?? null)) {
      return merged;
    }

    return {
      ...merged,
      layerItemId: layer?.id ?? null,
      accessoryItemIds: validAccessoryIds,
      scores: computeOutfitScores(
        { upper, layer, lower, footwear, accessories },
        brief.luckyColour,
        { occasion, weather, season },
        brief.scoringWeights
      ),
    };
  };

  const verifiedOutfits = useMemo(() => {
    if (!brief?.outfits) return [];
    return brief.outfits
      .map((o) => resolveOutfit(o))
      .filter((o): o is RecommendedOutfit => Boolean(o));
  }, [brief, itemMap, swaps, occasion, weather, season]);

  const activeOutfit = verifiedOutfits[selectedIndex] ?? verifiedOutfits[0] ?? null;
  const compareOutfit = verifiedOutfits[selectedIndex === 0 ? 1 : 0] ?? null;

  const flashNotice = (msg: string) => {
    setActionError(null);
    setFeedbackMsg(msg);
    setTimeout(() => setFeedbackMsg(null), 3000);
  };

  const runAction = async (fn: () => Promise<void>, successMsg: string) => {
    setActionError(null);
    try {
      await fn();
      flashNotice(successMsg);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleCopyHex = (hex: string) => {
    navigator.clipboard?.writeText(hex);
    setCopiedHex(hex);
    setTimeout(() => setCopiedHex(null), 1500);
  };

  const handleSwapSelection = (slot: SlotKey, newItemId: string | null) => {
    if (!activeOutfit) return;
    setSwaps((prev) => {
      const current = prev[activeOutfit.id] || {};
      if (slot === 'upper' && newItemId) {
        return { ...prev, [activeOutfit.id]: { ...current, upperItemId: newItemId } };
      }
      if (slot === 'layer') {
        return { ...prev, [activeOutfit.id]: { ...current, layerItemId: newItemId } };
      }
      if (slot === 'lower' && newItemId) {
        return { ...prev, [activeOutfit.id]: { ...current, lowerItemId: newItemId } };
      }
      if (slot === 'footwear' && newItemId) {
        return { ...prev, [activeOutfit.id]: { ...current, footwearItemId: newItemId } };
      }
      return prev;
    });
    setSwapSlot(null);
  };

  const swapCandidates = swapSlot && activeOutfit
    ? readyItems.filter((item) => {
        if (swapSlot === 'upper') return item.category === 'upper' && item.id !== activeOutfit.layerItemId;
        if (swapSlot === 'layer') {
          return (
            item.category === 'upper' &&
            ['Blazer', 'Jacket', 'Sweater', 'Hoodie', 'Sweatshirt'].includes(item.subCategory) &&
            item.id !== activeOutfit.upperItemId
          );
        }
        if (swapSlot === 'lower') return item.category === 'lower';
        return item.category === 'footwear';
      })
    : [];

  const handleShareOutfit = () => {
    if (!activeOutfit || !brief) return;
    const names = [
      itemMap.get(activeOutfit.upperItemId)?.name,
      activeOutfit.layerItemId ? itemMap.get(activeOutfit.layerItemId)?.name : null,
      itemMap.get(activeOutfit.lowerItemId)?.name,
      itemMap.get(activeOutfit.footwearItemId)?.name,
    ]
      .filter(Boolean)
      .join(' + ');
    const summary = `AstroColour (${brief.date}) — ${brief.luckyColour.primaryColour.name} · ${activeOutfit.title} (${activeOutfit.scores.overall}/100): ${names}`;
    navigator.clipboard?.writeText(summary);
    flashNotice('Outfit summary copied to clipboard.');
  };

  return (
    <div className="space-y-8">
      {/* Editorial Hero Showcase featuring Warm Modern Wood Wardrobe Inspiration */}
      <section className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 lg:p-10 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-[#9B6B1E] dark:text-[#C5A059] tracking-wide">
              Personal Astrology &amp; Owned-Wardrobe Styling
            </p>
            <h1 className="font-display text-4xl lg:text-5xl font-semibold text-[#1C1917] dark:text-[#F5F0E8] leading-[1.08]">
              Align Your Style With The Stars.
            </h1>
            <p className="text-sm text-[#575049] dark:text-[#C8BFB0] max-w-xl leading-relaxed">
              Your daily horoscope lucky colour paired exclusively with garments, footwear, and accessories already hanging in your digital wardrobe.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={onOpenUpload}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md hover:opacity-90"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Digitize Wardrobe Photo</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenWardrobe}
                  className="px-4 py-2.5 text-xs font-medium border border-[#E6DFD3] dark:border-[#3A332B] text-[#1C1917] dark:text-[#F5F0E8] rounded-md hover:border-[#C5A059]"
                >
                  Browse My Closet ({readyItems.length} Ready)
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="px-5 py-2.5 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md hover:opacity-90"
                >
                  Create Free Wardrobe Account
                </button>
                <button
                  type="button"
                  onClick={onOpenWardrobe}
                  className="px-4 py-2.5 text-xs font-medium border border-[#E6DFD3] dark:border-[#3A332B] text-[#1C1917] dark:text-[#F5F0E8] rounded-md"
                >
                  Browse My Closet
                </button>
              </>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-[280px]">
          <img
            src="/assets/aistudio/Warm_Modern_Wardrobe_Display_f3f98471.png"
            alt="Warm wooden modern wardrobe with golden lighting displaying shirts, folded trousers, and dress shoes"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex items-end p-5">
            <p className="text-xs text-[#FAF7F2]/90">
              AI Vision extracts each shirt, trouser, and shoe pair separately into your digital closet.
            </p>
          </div>
        </div>
      </section>

      {/* Tomorrow's Colour Previous-Day Reminder Strip */}
      {brief?.tomorrowColour && (
        <section className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4">
              <span
                className="w-11 h-11 rounded-md border border-black/15 shrink-0"
                style={{ backgroundColor: brief.tomorrowColour.primaryColour.hex }}
                aria-hidden="true"
              />
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#9B6B1E] dark:text-[#C5A059] font-medium">
                  <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Tomorrow&apos;s AstroColour Reminder · Scheduled {notificationPrefs.reminderTime} Tonight
                  </span>
                </div>
                <p className="text-sm font-semibold text-[#1C1917] dark:text-[#F5F0E8]">
                  Tomorrow ({brief.tomorrowDate}) is {brief.tomorrowColour.primaryColour.name} — prepare your outfit tonight.
                </p>
                <p className="text-xs text-[#6B635B] dark:text-[#A89F91]">
                  {brief.tomorrowColour.horoscopeSummary}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onChangeContext({ date: brief.tomorrowDate })}
                className="px-3.5 py-2 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded-md hover:opacity-90 whitespace-nowrap"
              >
                View Outfit Suggestions
              </button>
              {activeOutfit && (
                <button
                  type="button"
                  onClick={async () => {
                    if (!isAuthenticated) {
                      onOpenAuth();
                      return;
                    }
                    await runAction(
                      () => onScheduleOutfit(activeOutfit, brief.tomorrowDate, 'planned'),
                      `Prepared outfit on calendar for ${brief.tomorrowDate}.`
                    );
                  }}
                  className="px-3.5 py-2 text-xs font-medium border border-[#E6DFD3] dark:border-[#3A332B] text-[#1C1917] dark:text-[#F5F0E8] rounded-md hover:border-[#C5A059] whitespace-nowrap"
                >
                  Prepare My Outfit
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowTomorrowDetail((v) => !v)}
                className="px-3 py-2 text-xs font-medium text-[#6B635B] dark:text-[#A89F91] underline underline-offset-4 whitespace-nowrap"
              >
                {showTomorrowDetail ? 'Hide Horoscope' : "View Tomorrow's Horoscope"}
              </button>
            </div>
          </div>

          {showTomorrowDetail && (
            <div className="pt-4 border-t border-[#E6DFD3] dark:border-[#2C2721] grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <p className="text-[#6B635B] dark:text-[#A89F91] mb-1">Planetary Influence</p>
                <p className="text-[#1C1917] dark:text-[#F5F0E8] font-medium">
                  {brief.tomorrowColour.planetaryInfluence}
                </p>
              </div>
              <div>
                <p className="text-[#6B635B] dark:text-[#A89F91] mb-1">Recommended For</p>
                <p className="text-[#1C1917] dark:text-[#F5F0E8]">
                  {brief.tomorrowColour.recommendedFor.join(' · ')}
                </p>
              </div>
              <div>
                <p className="text-[#6B635B] dark:text-[#A89F91] mb-1">Explanation</p>
                <p className="text-[#575049] dark:text-[#C8BFB0]">
                  {brief.tomorrowColour.explanation}
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Date Filter to Identify Colour Suggestions */}
      {(() => {
        const tomorrowIso = addDaysToIsoDate(todayIso, 1);
        const quickDates = [
          { date: todayIso, label: 'Today' },
          { date: tomorrowIso, label: 'Tomorrow' },
          { date: addDaysToIsoDate(todayIso, 2), label: formatShortWeekdayDate(addDaysToIsoDate(todayIso, 2)) },
          { date: addDaysToIsoDate(todayIso, 3), label: formatShortWeekdayDate(addDaysToIsoDate(todayIso, 3)) },
        ];
        const dateStatusLabel =
          selectedDate === todayIso
            ? 'Today'
            : selectedDate === tomorrowIso
            ? 'Tomorrow'
            : selectedDate < todayIso
            ? 'Past Date'
            : 'Upcoming Date';
        const exploredEntries = Object.entries(exploredColours)
          .sort(([a], [b]) => a.localeCompare(b))
          .slice(0, 6);

        return (
          <section
            aria-label="Date filter for colour suggestions"
            className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg px-5 py-4 space-y-3"
          >
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Calendar className="w-4 h-4 text-[#9B6B1E] dark:text-[#C5A059] shrink-0" aria-hidden="true" />
                <span className="font-semibold text-[#1C1917] dark:text-[#F5F0E8]">
                  Filter Colour Suggestions by Date
                </span>
                <span aria-hidden="true" className="text-[#A89F91]">·</span>
                <span className="text-[#6B635B] dark:text-[#A89F91]">
                  {formatReadableDate(selectedDate)}
                </span>
                <span aria-hidden="true" className="text-[#A89F91]">·</span>
                <span className="text-[#9B6B1E] dark:text-[#C5A059] font-medium">
                  {dateStatusLabel}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] dark:bg-[#24201B] rounded-md">
                  {quickDates.map((qd) => (
                    <button
                      key={qd.date}
                      type="button"
                      disabled={loading}
                      onClick={() => onChangeContext({ date: qd.date })}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                        selectedDate === qd.date
                          ? 'bg-white dark:bg-[#1A1815] text-[#1C1917] dark:text-[#F5F0E8] shadow-xs'
                          : 'text-[#6B635B] dark:text-[#A89F91] hover:text-[#1C1917] dark:hover:text-white'
                      }`}
                    >
                      {qd.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onChangeContext({ date: addDaysToIsoDate(selectedDate, -1) })}
                    className="p-2 border border-[#E6DFD3] dark:border-[#3A332B] rounded-md text-[#6B635B] dark:text-[#A89F91] hover:text-[#1C1917] dark:hover:text-white hover:border-[#C5A059] disabled:opacity-50"
                    aria-label="Previous day"
                    title="Previous day"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  <input
                    type="date"
                    aria-label="Select specific date for colour suggestions"
                    value={selectedDate}
                    disabled={loading}
                    onChange={(e) => {
                      if (e.target.value) {
                        onChangeContext({ date: e.target.value });
                      }
                    }}
                    className="px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md text-[#1C1917] dark:text-[#F5F0E8]"
                  />

                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onChangeContext({ date: addDaysToIsoDate(selectedDate, 1) })}
                    className="p-2 border border-[#E6DFD3] dark:border-[#3A332B] rounded-md text-[#6B635B] dark:text-[#A89F91] hover:text-[#1C1917] dark:hover:text-white hover:border-[#C5A059] disabled:opacity-50"
                    aria-label="Next day"
                    title="Next day"
                  >
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                {selectedDate !== todayIso && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onChangeContext({ date: todayIso })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#6B635B] dark:text-[#A89F91] hover:text-[#1C1917] dark:hover:text-white underline underline-offset-4 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset to Today</span>
                  </button>
                )}
              </div>
            </div>

            {exploredEntries.length > 0 && (
              <div className="pt-2.5 border-t border-[#E6DFD3] dark:border-[#2C2721] flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[#6B635B] dark:text-[#A89F91] mr-1">
                  Identified Colours:
                </span>
                {exploredEntries.map(([d, info]) => {
                  const isActive = d === selectedDate;
                  const shortLabel =
                    d === todayIso
                      ? `Today (${formatShortWeekdayDate(d)})`
                      : d === tomorrowIso
                      ? `Tomorrow (${formatShortWeekdayDate(d)})`
                      : formatShortWeekdayDate(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      disabled={loading}
                      onClick={() => onChangeContext({ date: d })}
                      className={`inline-flex items-center gap-2 px-2.5 py-1 rounded border text-xs transition-colors whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'border-[#C5A059] bg-[#FAF7F2] dark:bg-[#24201B] text-[#1C1917] dark:text-[#F5F0E8] font-medium'
                          : 'border-[#E6DFD3] dark:border-[#2C2721] text-[#575049] dark:text-[#C8BFB0] hover:border-[#C5A059]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-sm border border-black/15 shrink-0"
                        style={{ backgroundColor: info.colourHex }}
                        aria-hidden="true"
                      />
                      <span className="tabular-nums">{shortLabel}</span>
                      <span aria-hidden="true" className="text-[#A89F91]">·</span>
                      <span>{info.colourName}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        );
      })()}

      {/* Main Split: Left Today's Lucky Colour + Controls | Right Outfit Styling Board */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column */}
        <aside className="lg:col-span-4 space-y-6">
          <section className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg overflow-hidden">
            {brief?.luckyColour ? (
              <>
                <div
                  className="h-36 px-6 py-5 flex flex-col justify-between"
                  style={{ backgroundColor: brief.luckyColour.primaryColour.hex }}
                >
                  <div className="flex items-center justify-between text-xs font-medium text-white/90">
                    <span>
                      {brief.luckyColour.zodiacSign} · {brief.luckyColour.astrologySystem}
                    </span>
                    <span className="font-mono tabular-nums">
                      {brief.luckyColour.primaryColour.hex}
                    </span>
                  </div>
                  <div>
                    <p className="text-xs text-white/85">
                      {brief.date === todayIso
                        ? `Today's Lucky Colour (${brief.date})`
                        : brief.date === addDaysToIsoDate(todayIso, 1)
                        ? `Tomorrow's Lucky Colour (${brief.date})`
                        : `Lucky Colour · ${formatShortWeekdayDate(brief.date)} (${brief.date})`}
                    </p>
                    <h2 className="font-display text-3xl font-semibold text-white leading-tight">
                      {brief.luckyColour.primaryColour.name}
                    </h2>
                  </div>
                </div>

                <div className="p-6 space-y-5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#6B635B] dark:text-[#A89F91]">
                      Alignment Confidence
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#1C1917] dark:text-[#F5F0E8]">
                      {brief.luckyColour.confidenceScore}% · {brief.luckyColour.confidenceLabel}
                    </span>
                  </div>

                  {/* Recommended For */}
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-[#6B635B] dark:text-[#A89F91]">
                      Recommended For
                    </p>
                    <p className="text-xs font-medium text-[#1C1917] dark:text-[#F5F0E8]">
                      {brief.luckyColour.recommendedFor.join(' · ')}
                    </p>
                  </div>

                  {/* Secondary, Neutral & Avoid */}
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E6DFD3] dark:border-[#2C2721]">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-5 h-5 rounded-sm border border-black/15 shrink-0"
                        style={{ backgroundColor: brief.luckyColour.secondaryColour.hex }}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#1C1917] dark:text-[#F5F0E8] truncate">
                          {brief.luckyColour.secondaryColour.name}
                        </p>
                        <p className="text-[11px] text-[#6B635B] dark:text-[#A89F91]">
                          Secondary
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-5 h-5 rounded-sm border border-black/15 shrink-0"
                        style={{ backgroundColor: brief.luckyColour.avoidColour.hex }}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#1C1917] dark:text-[#F5F0E8] truncate">
                          {brief.luckyColour.avoidColour.name}
                        </p>
                        <p className="text-[11px] text-red-700 dark:text-red-400">
                          {brief.date === todayIso
                            ? 'Avoid Today'
                            : `Avoid on ${formatShortWeekdayDate(brief.date)}`}
                        </p>
                      </div>
                    </div>

                    {brief.luckyColour.neutralSupporting.map((n) => (
                      <div key={n.name + n.hex} className="flex items-center gap-2.5">
                        <span
                          className="w-5 h-5 rounded-sm border border-black/15 shrink-0"
                          style={{ backgroundColor: n.hex }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#1C1917] dark:text-[#F5F0E8] truncate">
                            {n.name}
                          </p>
                          <p className="text-[11px] font-mono text-[#6B635B] dark:text-[#A89F91]">
                            {n.hex}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Copyable Hex Palette */}
                  <div className="pt-2 border-t border-[#E6DFD3] dark:border-[#2C2721] flex flex-wrap items-center gap-2 text-xs font-mono text-[#6B635B] dark:text-[#A89F91] tabular-nums">
                    {brief.luckyColour.suggestedPalette.map((hex, i) => (
                      <React.Fragment key={hex + i}>
                        {i > 0 && <span aria-hidden="true">·</span>}
                        <button
                          type="button"
                          onClick={() => handleCopyHex(hex)}
                          className="inline-flex items-center gap-1 hover:text-[#1C1917] dark:hover:text-white"
                        >
                          <span>{hex}</span>
                          {copiedHex === hex ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3 opacity-50" />
                          )}
                        </button>
                      </React.Fragment>
                    ))}
                  </div>

                  {/* Planetary & Horoscope Explanation */}
                  <div className="pt-3 border-t border-[#E6DFD3] dark:border-[#2C2721] space-y-2">
                    <p className="text-xs font-medium text-[#9B6B1E] dark:text-[#C5A059]">
                      {brief.luckyColour.planetaryInfluence}
                    </p>
                    <p className="text-sm text-[#1C1917] dark:text-[#F5F0E8] leading-relaxed">
                      {brief.luckyColour.explanation}
                    </p>
                    <p className="text-xs text-[#6B635B] dark:text-[#A89F91] leading-relaxed">
                      {brief.luckyColour.horoscopeSummary}
                    </p>
                    {brief.luckyColour.recommendedAccessories.length > 0 && (
                      <p className="text-xs text-[#6B635B] dark:text-[#A89F91]">
                        Owned accessories to pair: {brief.luckyColour.recommendedAccessories.join(', ')}
                      </p>
                    )}
                  </div>

                  <p className="pt-3 border-t border-[#E6DFD3] dark:border-[#2C2721] text-[11px] text-[#78716C] dark:text-[#8C8478]">
                    Astrology and colour guidance are provided for lifestyle inspiration and entertainment, not scientifically guaranteed predictions.
                  </p>
                </div>
              </>
            ) : (
              <div className="p-6 space-y-4">
                <div className="h-28 bg-[#F3EFE6] dark:bg-[#24201B] rounded animate-pulse" />
                <div className="h-4 w-2/3 bg-[#F3EFE6] dark:bg-[#24201B] rounded animate-pulse" />
              </div>
            )}
          </section>

          {/* Occasion, Weather & Season Selector */}
          <section className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[#1C1917] dark:text-[#F5F0E8]">
              Occasion &amp; Weather Context
            </h3>

            <div className="space-y-3">
              <div>
                <label htmlFor="dc-date" className="block text-xs font-medium text-[#6B635B] dark:text-[#A89F91] mb-1">
                  Target Date
                </label>
                <input
                  id="dc-date"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) onChangeContext({ date: e.target.value });
                  }}
                  className="w-full px-3 py-2 text-xs font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                />
              </div>

              <div>
                <label htmlFor="dc-occ" className="block text-xs font-medium text-[#6B635B] dark:text-[#A89F91] mb-1">
                  Occasion
                </label>
                <select
                  id="dc-occ"
                  value={occasion}
                  onChange={(e) => onChangeContext({ occasion: e.target.value as OccasionType })}
                  className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                >
                  {OCCASIONS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="dc-wea" className="block text-xs font-medium text-[#6B635B] dark:text-[#A89F91] mb-1">
                    Weather
                  </label>
                  <select
                    id="dc-wea"
                    value={weather}
                    onChange={(e) => onChangeContext({ weather: e.target.value as WeatherCondition })}
                    className="w-full px-2.5 py-2 text-xs bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                  >
                    {WEATHER_OPTIONS.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="dc-sea" className="block text-xs font-medium text-[#6B635B] dark:text-[#A89F91] mb-1">
                    Season
                  </label>
                  <select
                    id="dc-sea"
                    value={season}
                    onChange={(e) => onChangeContext({ season: e.target.value as SeasonType })}
                    className="w-full px-2.5 py-2 text-xs bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                  >
                    {SEASONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={onRefresh}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-medium bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded-md hover:opacity-90 disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{loading ? 'Matching Wardrobe...' : 'Generate Outfit'}</span>
              </button>
            </div>
          </section>
        </aside>

        {/* Right Column: Outfit Styling Board */}
        <div className="lg:col-span-8 space-y-6">
          {error ? (
            <section className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-8 space-y-4">
              <h2 className="font-display text-2xl font-semibold">Unable to Generate Recommendations</h2>
              <p className="text-sm text-[#6B635B] dark:text-[#A89F91]">{error}</p>
              <button
                type="button"
                onClick={onRefresh}
                className="px-4 py-2 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded-md"
              >
                Retry
              </button>
            </section>
          ) : loading || !brief ? (
            <section className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-8 space-y-5">
              <div className="h-7 w-64 bg-[#F3EFE6] dark:bg-[#24201B] rounded animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="aspect-[3/4] bg-[#F3EFE6] dark:bg-[#24201B] rounded animate-pulse" />
                ))}
              </div>
            </section>
          ) : !activeOutfit ? (
            <section className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E6DFD3] dark:border-[#2C2721] pb-5">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[#9B6B1E] dark:text-[#C5A059]">
                    Uploaded Wardrobe Only · Colour Guidance Mode
                  </p>
                  <h2 className="font-display text-3xl font-semibold text-[#1C1917] dark:text-[#F5F0E8]">
                    Lucky Colour Guidance Only ({brief.luckyColour.primaryColour.name})
                  </h2>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className="w-8 h-8 rounded-md border border-black/15"
                    style={{ backgroundColor: brief.luckyColour.primaryColour.hex }}
                    aria-hidden="true"
                  />
                  <span
                    className="w-8 h-8 rounded-md border border-black/15"
                    style={{ backgroundColor: brief.luckyColour.secondaryColour.hex }}
                    aria-hidden="true"
                  />
                </div>
              </div>

              <p className="text-sm text-[#575049] dark:text-[#C8BFB0] leading-relaxed">
                {readyItems.length === 0
                  ? `Your uploaded wardrobe currently has no ready garments. Outfit suggestions are strictly limited to clothes you upload, so only ${brief.date === todayIso ? "today's" : `${brief.date}'s`} lucky colour (${brief.luckyColour.primaryColour.name} with ${brief.luckyColour.secondaryColour.name}) is suggested.`
                  : readyUppersCount === 0 || readyLowersCount === 0 || readyFootwearCount === 0
                  ? `Your uploaded wardrobe needs at least one ready piece in Upper Wear (${readyUppersCount}), Lower Wear (${readyLowersCount}), and Footwear (${readyFootwearCount}) to build an outfit. Until then, only your lucky colour (${brief.luckyColour.primaryColour.name} / ${brief.luckyColour.secondaryColour.name}) is suggested.`
                  : `None of the ready garments in your uploaded wardrobe match ${brief.date === todayIso ? "today's" : `${brief.date}'s`} lucky colours (${brief.luckyColour.primaryColour.name} or ${brief.luckyColour.secondaryColour.name}). Because recommendations only use uploaded wardrobe outfits, only the colour guidance is suggested.`}
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {[
                  { label: 'Upper Wear', count: readyUppersCount },
                  { label: 'Lower Wear', count: readyLowersCount },
                  { label: 'Footwear', count: readyFootwearCount },
                  { label: 'Accessories', count: readyAccessoriesCount },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="p-3 rounded-md bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721]"
                  >
                    <p className="text-[#6B635B] dark:text-[#A89F91]">{stat.label}</p>
                    <p className="font-mono text-base font-semibold tabular-nums text-[#1C1917] dark:text-[#F5F0E8] mt-0.5">
                      {stat.count} ready
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onOpenUpload}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md hover:opacity-90"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Upload Wardrobe Photo</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenWardrobe}
                  className="px-4 py-2.5 text-xs font-medium border border-[#E6DFD3] dark:border-[#3A332B] text-[#1C1917] dark:text-[#F5F0E8] rounded-md hover:border-[#C5A059]"
                >
                  Open My Wardrobe
                </button>
              </div>
            </section>
          ) : (
            <section className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-6 space-y-6">
              {/* Top Outfit Title & Alternative Switcher */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E6DFD3] dark:border-[#2C2721] pb-5">
                <div className="space-y-1">
                  <p className="text-xs text-[#6B635B] dark:text-[#A89F91] tabular-nums">
                    Uploaded Wardrobe Only · {readyItems.length} Active Items · {occasion} · {brief.date}
                  </p>
                  <h2 className="font-display text-3xl font-semibold text-[#1C1917] dark:text-[#F5F0E8]">
                    {selectedIndex === 0 ? 'Best Match: ' : `Alternative #${selectedIndex + 1}: `}
                    {activeOutfit.title}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] dark:bg-[#24201B] rounded-md">
                    {verifiedOutfits.map((o, idx) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => {
                          setSelectedIndex(idx);
                          setCompareMode(false);
                          setSwapSlot(null);
                        }}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded tabular-nums whitespace-nowrap ${
                          selectedIndex === idx && !compareMode
                            ? 'bg-white dark:bg-[#1A1815] text-[#1C1917] dark:text-[#F5F0E8] shadow-xs'
                            : 'text-[#6B635B] dark:text-[#A89F91]'
                        }`}
                      >
                        {idx === 0 ? `Best (${o.scores.overall})` : `Alt ${idx} (${o.scores.overall})`}
                      </button>
                    ))}
                  </div>

                  {verifiedOutfits.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => setCompareMode((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-md whitespace-nowrap ${
                        compareMode
                          ? 'border-[#C5A059] text-[#9B6B1E] dark:text-[#C5A059]'
                          : 'border-[#E6DFD3] dark:border-[#3A332B] text-[#6B635B] dark:text-[#A89F91]'
                      }`}
                    >
                      <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Compare</span>
                    </button>
                  )}
                </div>
              </div>

              {feedbackMsg && (
                <div className="p-3 text-xs bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded">
                  {feedbackMsg}
                </div>
              )}
              {actionError && (
                <div className="p-3 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 rounded">
                  {actionError}
                </div>
              )}

              {compareMode && compareOutfit ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {[activeOutfit, compareOutfit].map((look, idx) => {
                    const pieces = [
                      itemMap.get(look.upperItemId),
                      look.layerItemId ? itemMap.get(look.layerItemId) : undefined,
                      itemMap.get(look.lowerItemId),
                      itemMap.get(look.footwearItemId),
                    ].filter((x): x is WardrobeItem => Boolean(x));

                    return (
                      <div
                        key={look.id + idx}
                        className="border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-5 space-y-4"
                      >
                        <div className="flex items-baseline justify-between">
                          <h3 className="font-display text-2xl font-semibold">{look.title}</h3>
                          <span className="font-mono text-lg font-semibold tabular-nums text-[#9B6B1E] dark:text-[#C5A059]">
                            {look.scores.overall}/100
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          {pieces.map((p) => (
                            <div key={p.id} className="space-y-1">
                              <GarmentMedia
                                item={p}
                                className="aspect-[3/4] rounded border border-[#E6DFD3] dark:border-[#2C2721]"
                              />
                              <p className="text-xs font-medium truncate">{p.name}</p>
                            </div>
                          ))}
                        </div>
                        <div className="text-xs text-[#6B635B] dark:text-[#A89F91] space-y-1 tabular-nums">
                          <p>Horoscope Match: {look.scores.horoscopeMatch}%</p>
                          <p>Colour Harmony: {look.scores.colourHarmony}%</p>
                          <p>Occasion Fit: {look.scores.occasionSuitability}%</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  {/* Visual Fashion Styling Board */}
                  {(() => {
                    const upperItem = itemMap.get(activeOutfit.upperItemId);
                    const layerItem = activeOutfit.layerItemId
                      ? itemMap.get(activeOutfit.layerItemId)
                      : undefined;
                    const lowerItem = itemMap.get(activeOutfit.lowerItemId);
                    const footwearItem = itemMap.get(activeOutfit.footwearItemId);
                    const accessoryItems = activeOutfit.accessoryItemIds
                      .map((id) => itemMap.get(id))
                      .filter((x): x is WardrobeItem => Boolean(x));

                    const mainSlots: {
                      slot: SlotKey;
                      label: string;
                      item: WardrobeItem | undefined;
                      category: WardrobeCategory;
                    }[] = [
                      { slot: 'upper', label: 'Upper Wear', item: upperItem, category: 'upper' },
                      ...(layerItem
                        ? [{ slot: 'layer' as const, label: 'Outer Layer', item: layerItem, category: 'upper' as const }]
                        : []),
                      { slot: 'lower', label: 'Lower Wear', item: lowerItem, category: 'lower' },
                      { slot: 'footwear', label: 'Footwear', item: footwearItem, category: 'footwear' },
                    ];

                    return (
                      <>
                        <div
                          className={`grid grid-cols-1 sm:grid-cols-2 ${
                            mainSlots.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
                          } gap-5`}
                        >
                          {mainSlots.map(({ slot, label, item }) => {
                            if (!item) return null;
                            return (
                              <article key={slot + item.id} className="flex flex-col">
                                <div className="relative aspect-[3/4] rounded-md overflow-hidden border border-[#E6DFD3] dark:border-[#2C2721]">
                                  <GarmentMedia item={item} className="w-full h-full" />
                                  <button
                                    type="button"
                                    onClick={() => setSwapSlot(swapSlot === slot ? null : slot)}
                                    className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium bg-white/95 dark:bg-[#1A1815]/95 text-[#1C1917] dark:text-[#F5F0E8] border border-[#E6DFD3] dark:border-[#2C2721] rounded hover:border-[#C5A059]"
                                  >
                                    <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
                                    <span>Swap</span>
                                  </button>
                                </div>

                                <div className="pt-3 space-y-0.5">
                                  <div className="flex items-center justify-between text-[11px] text-[#78716C] dark:text-[#A89F91]">
                                    <span>{label}</span>
                                    <span>{item.subCategory}</span>
                                  </div>
                                  <h3 className="text-sm font-semibold text-[#1C1917] dark:text-[#F5F0E8] leading-snug">
                                    {item.name}
                                  </h3>
                                  <div className="flex items-center gap-2 text-xs text-[#6B635B] dark:text-[#A89F91]">
                                    <span
                                      className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                                      style={{ backgroundColor: item.colorHex }}
                                    />
                                    <span className="truncate">{item.colorName}</span>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate">{item.fabric}</span>
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </div>

                        {!layerItem && (
                          <button
                            type="button"
                            onClick={() => setSwapSlot(swapSlot === 'layer' ? null : 'layer')}
                            className="text-xs font-medium text-[#6B635B] dark:text-[#A89F91] underline underline-offset-4 hover:text-[#1C1917] dark:hover:text-white"
                          >
                            + Add owned Blazer, Jacket, or Sweater layer
                          </button>
                        )}

                        {swapSlot && (
                          <div className="p-4 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md space-y-3">
                            <div className="flex items-center justify-between">
                              <p className="text-xs font-semibold">
                                Swap with another owned item from your wardrobe
                              </p>
                              <button
                                type="button"
                                onClick={() => setSwapSlot(null)}
                                className="p-1 text-[#6B635B]"
                                aria-label="Close swap picker"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                              {swapSlot === 'layer' && layerItem && (
                                <button
                                  type="button"
                                  onClick={() => handleSwapSelection('layer', null)}
                                  className="p-3 text-xs font-medium bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                                >
                                  Remove Layer
                                </button>
                              )}
                              {swapCandidates.map((cand) => (
                                <button
                                  key={cand.id}
                                  type="button"
                                  onClick={() => handleSwapSelection(swapSlot, cand.id)}
                                  className="p-2.5 text-left bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded hover:border-[#C5A059]"
                                >
                                  <div className="flex items-center gap-2 mb-1">
                                    <span
                                      className="w-3 h-3 rounded-full border border-black/15"
                                      style={{ backgroundColor: cand.colorHex }}
                                    />
                                    <span className="text-[11px] text-[#6B635B] dark:text-[#A89F91] truncate">
                                      {cand.subCategory}
                                    </span>
                                  </div>
                                  <p className="text-xs font-medium line-clamp-2">{cand.name}</p>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {accessoryItems.length > 0 && (
                          <div className="pt-4 border-t border-[#E6DFD3] dark:border-[#2C2721] space-y-3">
                            <h4 className="text-xs font-semibold text-[#6B635B] dark:text-[#A89F91]">
                              Paired Owned Accessories
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                              {accessoryItems.map((acc) => (
                                <div
                                  key={acc.id}
                                  className="flex items-center gap-3 p-2.5 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                                >
                                  <GarmentMedia
                                    item={acc}
                                    className="w-12 h-12 rounded shrink-0 border border-[#E6DFD3] dark:border-[#2C2721]"
                                  />
                                  <div className="min-w-0">
                                    <p className="text-[11px] text-[#6B635B] dark:text-[#A89F91]">
                                      {acc.subCategory}
                                    </p>
                                    <p className="text-xs font-semibold truncate">{acc.name}</p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {/* 6-Factor Outfit Scoring & Explanation */}
                  <div className="pt-6 border-t border-[#E6DFD3] dark:border-[#2C2721] grid grid-cols-1 lg:grid-cols-12 gap-8">
                    <div className="lg:col-span-5 space-y-4">
                      <div className="flex items-baseline justify-between">
                        <span className="text-xs font-semibold text-[#6B635B] dark:text-[#A89F91]">
                          Outfit Score
                        </span>
                        <span className="font-display text-4xl font-semibold tabular-nums">
                          {activeOutfit.scores.overall}
                          <span className="text-base font-sans font-normal text-[#78716C]">/100</span>
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {[
                          { label: `Horoscope Match (${brief.scoringWeights.horoscopeMatch}%)`, val: activeOutfit.scores.horoscopeMatch },
                          { label: `Colour Harmony (${brief.scoringWeights.colourHarmony}%)`, val: activeOutfit.scores.colourHarmony },
                          { label: `Occasion Match (${brief.scoringWeights.occasionSuitability}%)`, val: activeOutfit.scores.occasionSuitability },
                          { label: `Style Match (${brief.scoringWeights.styleCompatibility}%)`, val: activeOutfit.scores.styleCompatibility },
                          { label: `Footwear Match (${brief.scoringWeights.footwearCompatibility}%)`, val: activeOutfit.scores.footwearCompatibility },
                          { label: `Accessory Match (${brief.scoringWeights.accessoryCompatibility}%)`, val: activeOutfit.scores.accessoryCompatibility },
                        ].map((row) => (
                          <div key={row.label} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-[#6B635B] dark:text-[#A89F91]">{row.label}</span>
                              <span className="font-mono tabular-nums font-medium">{row.val}%</span>
                            </div>
                            <div className="h-1.5 w-full bg-[#F3EFE6] dark:bg-[#24201B] rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${row.val}%`,
                                  backgroundColor: brief.luckyColour.primaryColour.hex,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="lg:col-span-7 space-y-4">
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold text-[#6B635B] dark:text-[#A89F91]">
                          Why This Outfit Is Recommended
                        </h4>
                        <ul className="space-y-1 text-sm text-[#1C1917] dark:text-[#F5F0E8] list-disc pl-4">
                          {activeOutfit.reasons.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                        <p className="text-xs text-[#6B635B] dark:text-[#A89F91] leading-relaxed pt-1">
                          {activeOutfit.colourHarmonyNote} {activeOutfit.stylingNote}
                        </p>
                      </div>

                      <div className="pt-2 flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!isAuthenticated) {
                              onOpenAuth();
                              return;
                            }
                            await runAction(
                              () => onScheduleOutfit(activeOutfit, brief.date, 'worn'),
                              `Marked as worn on ${brief.date} & updated garment wear counts.`
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded-md hover:opacity-90"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Mark as Worn</span>
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            if (!isAuthenticated) {
                              onOpenAuth();
                              return;
                            }
                            await runAction(
                              () => onSaveOutfit(activeOutfit),
                              'Saved to your Favourite Outfits.'
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E6DFD3] dark:border-[#3A332B] rounded-md hover:border-[#C5A059]"
                        >
                          <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Save Outfit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (!isAuthenticated) {
                              onOpenAuth();
                              return;
                            }
                            setShowSchedulePicker((v) => !v);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E6DFD3] dark:border-[#3A332B] rounded-md hover:border-[#C5A059]"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Add to Calendar</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleShareOutfit}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E6DFD3] dark:border-[#3A332B] rounded-md hover:border-[#C5A059]"
                        >
                          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Share</span>
                        </button>
                      </div>

                      {showSchedulePicker && (
                        <div className="p-3 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md flex flex-wrap items-center gap-3">
                          <label htmlFor="sched-date" className="text-xs font-medium">
                            Plan for date:
                          </label>
                          <input
                            id="sched-date"
                            type="date"
                            value={scheduleDate}
                            onChange={(e) => setScheduleDate(e.target.value)}
                            className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              await runAction(
                                async () => {
                                  await onScheduleOutfit(activeOutfit, scheduleDate, 'planned');
                                  setShowSchedulePicker(false);
                                },
                                `Planned outfit on Calendar for ${scheduleDate}.`
                              );
                            }}
                            className="px-3 py-1.5 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded"
                          >
                            Confirm Date
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
