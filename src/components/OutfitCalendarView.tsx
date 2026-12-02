import React, { useMemo, useState } from 'react';
import { Bookmark, Calendar, CheckCircle2, Heart, Trash2 } from 'lucide-react';
import type { CalendarEntry, SavedOutfit, WardrobeItem } from '../types.ts';
import { addDaysToIsoDate } from '../utils/colorMath.ts';
import { GarmentMedia } from './GarmentMedia.tsx';

interface OutfitCalendarViewProps {
  calendar: CalendarEntry[];
  savedOutfits: SavedOutfit[];
  wardrobe: WardrobeItem[];
  isAuthenticated: boolean;
  onOpenAuth: () => void;
  onMarkWorn: (entryId: string) => Promise<void>;
  onDeleteCalendar: (entryId: string) => Promise<void>;
  onToggleFavourite: (saved: SavedOutfit) => Promise<void>;
  onDeleteSaved: (savedId: string) => Promise<void>;
  onScheduleSaved: (saved: SavedOutfit, date: string) => Promise<void>;
}

export const OutfitCalendarView: React.FC<OutfitCalendarViewProps> = ({
  calendar,
  savedOutfits,
  wardrobe,
  isAuthenticated,
  onOpenAuth,
  onMarkWorn,
  onDeleteCalendar,
  onToggleFavourite,
  onDeleteSaved,
  onScheduleSaved,
}) => {
  const [viewMode, setViewMode] = useState<'weekly' | 'monthly' | 'saved'>('weekly');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | 'upcoming' | 'past'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [colourQuery, setColourQuery] = useState('');
  const [calError, setCalError] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const itemMap = useMemo(() => new Map(wardrobe.map((w) => [w.id, w])), [wardrobe]);

  const filteredCalendar = useMemo(() => {
    const q = colourQuery.trim().toLowerCase();
    return calendar.filter((entry) => {
      if (datePreset === 'today' && entry.date !== today) return false;
      if (datePreset === 'upcoming' && entry.date < today) return false;
      if (datePreset === 'past' && entry.date >= today) return false;
      if (fromDate && entry.date < fromDate) return false;
      if (toDate && entry.date > toDate) return false;
      if (
        q &&
        !entry.colourName.toLowerCase().includes(q) &&
        !entry.outfitTitle.toLowerCase().includes(q) &&
        !entry.occasion.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [calendar, colourQuery, datePreset, fromDate, toDate, today]);

  const hasActiveHistoryFilter =
    datePreset !== 'all' || Boolean(fromDate) || Boolean(toDate) || Boolean(colourQuery.trim());

  const runCalAction = async (fn: () => Promise<void>) => {
    setCalError(null);
    try {
      await fn();
    } catch (err) {
      setCalError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysToIsoDate(today, i)),
    [today]
  );

  const monthDates = useMemo(() => {
    const [y, m] = today.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return Array.from({ length: daysInMonth }, (_, i) => {
      const day = String(i + 1).padStart(2, '0');
      return `${y}-${String(m).padStart(2, '0')}-${day}`;
    });
  }, [today]);

  if (!isAuthenticated) {
    return (
      <div className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-12 text-center space-y-4">
        <Calendar className="w-8 h-8 mx-auto text-[#C5A059]" aria-hidden="true" />
        <h2 className="font-display text-3xl font-semibold">Personal Outfit Calendar &amp; Saved Looks</h2>
        <p className="text-sm text-[#6B635B] dark:text-[#A89F91] max-w-md mx-auto">
          Sign in to schedule outfits for tomorrow, plan upcoming weeks, and track wear history across your wardrobe.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="px-5 py-2.5 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded-md"
        >
          Sign In to Plan Your Week
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E6DFD3] dark:border-[#2C2721] pb-6">
        <div className="space-y-1">
          <p className="text-xs text-[#6B635B] dark:text-[#A89F91] tabular-nums">
            {calendar.length} scheduled &amp; logged outfits · {savedOutfits.length} saved looks
          </p>
          <h1 className="font-display text-3xl lg:text-4xl font-semibold">
            Outfit Calendar &amp; Saved Looks
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] dark:bg-[#24201B] rounded-md self-start sm:self-auto">
          {[
            { id: 'weekly', label: '7-Day Planner' },
            { id: 'monthly', label: 'Monthly Grid' },
            { id: 'saved', label: 'Saved Outfits' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setViewMode(t.id as typeof viewMode)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                viewMode === t.id
                  ? 'bg-white dark:bg-[#1A1815] text-[#1C1917] dark:text-[#F5F0E8] shadow-xs'
                  : 'text-[#6B635B] dark:text-[#A89F91]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {calError && (
        <div className="p-3 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 rounded">
          {calError}
        </div>
      )}

      {viewMode === 'weekly' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {weekDates.map((d, idx) => {
              const dayEntries = calendar.filter((c) => c.date === d);
              const label = idx === 0 ? 'Today' : idx === 1 ? 'Tomorrow' : d;
              return (
                <div
                  key={d}
                  className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-4 space-y-3"
                >
                  <div className="flex items-center justify-between text-xs border-b border-[#E6DFD3] dark:border-[#2C2721] pb-2">
                    <span className="font-semibold">{label}</span>
                    <span className="font-mono text-[#6B635B] dark:text-[#A89F91] tabular-nums">
                      {d}
                    </span>
                  </div>

                  {dayEntries.length === 0 ? (
                    <p className="text-xs text-[#78716C] dark:text-[#8C8478] py-4">
                      No outfit assigned yet. Schedule one from Daily AstroColour or Saved Outfits.
                    </p>
                  ) : (
                    dayEntries.map((entry) => (
                      <div key={entry.id} className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: entry.colourHex }}
                            />
                            <p className="text-xs font-semibold truncate">{entry.outfitTitle}</p>
                          </div>
                          <span className="font-mono text-[11px] tabular-nums">
                            {entry.overallScore}/100
                          </span>
                        </div>
                        <p className="text-[11px] text-[#6B635B] dark:text-[#A89F91]">
                          {entry.occasion} · {entry.colourName} · {entry.status === 'worn' ? 'Worn' : 'Planned'}
                        </p>
                        <div className="flex items-center justify-between pt-1 text-[11px]">
                          {entry.status !== 'worn' ? (
                            <button
                              type="button"
                              onClick={() => runCalAction(() => onMarkWorn(entry.id))}
                              className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium hover:underline"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Mark Worn</span>
                            </button>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400">Logged</span>
                          )}
                          <button
                            type="button"
                            onClick={() => runCalAction(() => onDeleteCalendar(entry.id))}
                            className="text-[#78716C] hover:text-red-700"
                            aria-label="Remove entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>

          {/* Complete Outfit History Table with Date & Colour Filters */}
          <div className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E6DFD3] dark:border-[#2C2721] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-semibold">
                  Outfit History &amp; Planned Events
                </h2>
                <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] dark:bg-[#24201B] rounded-md self-start sm:self-auto">
                  {[
                    { id: 'all', label: 'All Dates' },
                    { id: 'today', label: 'Today' },
                    { id: 'upcoming', label: 'Upcoming' },
                    { id: 'past', label: 'Past' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setDatePreset(p.id as typeof datePreset)}
                      className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                        datePreset === p.id
                          ? 'bg-white dark:bg-[#1A1815] text-[#1C1917] dark:text-[#F5F0E8] shadow-xs'
                          : 'text-[#6B635B] dark:text-[#A89F91]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="flex items-center gap-1.5">
                  <label htmlFor="cal-from" className="text-[#6B635B] dark:text-[#A89F91]">
                    From
                  </label>
                  <input
                    id="cal-from"
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="px-2.5 py-1.5 font-mono tabular-nums bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label htmlFor="cal-to" className="text-[#6B635B] dark:text-[#A89F91]">
                    To
                  </label>
                  <input
                    id="cal-to"
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="px-2.5 py-1.5 font-mono tabular-nums bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                  />
                </div>
                <input
                  type="search"
                  value={colourQuery}
                  onChange={(e) => setColourQuery(e.target.value)}
                  placeholder="Filter by colour or occasion..."
                  aria-label="Filter outfit history by colour or occasion"
                  className="px-3 py-1.5 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded min-w-[200px]"
                />
                {hasActiveHistoryFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setDatePreset('all');
                      setFromDate('');
                      setToDate('');
                      setColourQuery('');
                    }}
                    className="text-xs font-medium underline underline-offset-4 text-[#6B635B] dark:text-[#A89F91] hover:text-[#1C1917] dark:hover:text-white"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            </div>

            {calendar.length === 0 ? (
              <p className="p-6 text-xs text-[#6B635B] dark:text-[#A89F91]">
                No history entries recorded yet.
              </p>
            ) : filteredCalendar.length === 0 ? (
              <div className="p-6 flex items-center justify-between gap-4 text-xs text-[#6B635B] dark:text-[#A89F91]">
                <span>No colour suggestions or scheduled outfits match this date filter.</span>
                <button
                  type="button"
                  onClick={() => {
                    setDatePreset('all');
                    setFromDate('');
                    setToDate('');
                    setColourQuery('');
                  }}
                  className="font-medium underline underline-offset-4 text-[#1C1917] dark:text-[#C5A059] whitespace-nowrap"
                >
                  Show All Dates
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E6DFD3] dark:border-[#2C2721] text-[#6B635B] dark:text-[#A89F91]">
                    <tr>
                      <th className="py-3 px-6 font-medium">Date</th>
                      <th className="py-3 px-4 font-medium">Colour</th>
                      <th className="py-3 px-4 font-medium">Outfit</th>
                      <th className="py-3 px-4 font-medium">Occasion</th>
                      <th className="py-3 px-4 font-medium text-right">Score</th>
                      <th className="py-3 px-6 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6DFD3] dark:divide-[#2C2721]">
                    {filteredCalendar.map((entry) => (
                      <tr key={entry.id} className="hover:bg-[#FAF7F2]/60 dark:hover:bg-[#24201B]/40">
                        <td className="py-3 px-6 font-mono tabular-nums">{entry.date}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-full border border-black/15"
                              style={{ backgroundColor: entry.colourHex }}
                            />
                            <span>{entry.colourName}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-medium">{entry.outfitTitle}</td>
                        <td className="py-3 px-4 text-[#6B635B] dark:text-[#A89F91]">{entry.occasion}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {entry.overallScore}/100
                        </td>
                        <td className="py-3 px-6 text-right">
                          {entry.status === 'worn' ? 'Worn' : 'Planned'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {viewMode === 'monthly' && (
        <div className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-6 space-y-4">
          <h2 className="font-display text-2xl font-semibold tabular-nums">
            Month View ({today.slice(0, 7)})
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
            {monthDates.map((d) => {
              const entry = calendar.find((c) => c.date === d);
              const isToday = d === today;
              return (
                <div
                  key={d}
                  className={`p-2.5 rounded border min-h-[84px] flex flex-col justify-between text-xs ${
                    isToday
                      ? 'border-[#C5A059] bg-[#FAF7F2] dark:bg-[#24201B]'
                      : 'border-[#E6DFD3] dark:border-[#2C2721]'
                  }`}
                >
                  <span className="font-mono text-[11px] text-[#6B635B] dark:text-[#A89F91] tabular-nums">
                    {d.slice(8)}
                  </span>
                  {entry ? (
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: entry.colourHex }}
                        />
                        <span className="font-medium truncate">{entry.outfitTitle}</span>
                      </div>
                      <p className="text-[10px] text-[#6B635B] dark:text-[#A89F91] truncate">
                        {entry.occasion}
                      </p>
                    </div>
                  ) : (
                    <span className="text-[10px] text-[#A89F91]">—</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === 'saved' && (
        <div className="space-y-4">
          {savedOutfits.length === 0 ? (
            <div className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-12 text-center space-y-2">
              <Bookmark className="w-7 h-7 mx-auto text-[#C5A059]" />
              <h2 className="font-display text-2xl font-semibold">No saved outfits yet</h2>
              <p className="text-xs text-[#6B635B] dark:text-[#A89F91]">
                Save any recommended combination from Daily AstroColour to reuse or schedule it later.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {savedOutfits.map((saved) => {
                const pieces = [
                  itemMap.get(saved.upperItemId),
                  saved.layerItemId ? itemMap.get(saved.layerItemId) : undefined,
                  itemMap.get(saved.lowerItemId),
                  itemMap.get(saved.footwearItemId),
                ].filter((x): x is WardrobeItem => Boolean(x));

                return (
                  <article
                    key={saved.id}
                    className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-[#6B635B] dark:text-[#A89F91]">
                          {saved.occasion} · {saved.luckyColourName} · {saved.overallScore}/100
                        </p>
                        <h3 className="font-display text-2xl font-semibold">{saved.title}</h3>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => runCalAction(() => onToggleFavourite(saved))}
                          aria-label="Toggle favourite"
                          className={saved.isFavourite ? 'text-amber-600' : 'text-[#78716C]'}
                        >
                          <Heart className={`w-4 h-4 ${saved.isFavourite ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => runCalAction(() => onDeleteSaved(saved.id))}
                          aria-label="Delete saved outfit"
                          className="text-[#78716C] hover:text-red-700"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2.5">
                      {pieces.map((p) => (
                        <GarmentMedia
                          key={p.id}
                          item={p}
                          className="aspect-[3/4] rounded border border-[#E6DFD3] dark:border-[#2C2721]"
                        />
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => runCalAction(() => onScheduleSaved(saved, addDaysToIsoDate(today, 1)))}
                      className="text-xs font-medium underline underline-offset-4 text-[#1C1917] dark:text-[#C5A059]"
                    >
                      Schedule for Tomorrow ({addDaysToIsoDate(today, 1)})
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
