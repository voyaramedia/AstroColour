import React, { useEffect, useState } from 'react';
import { Bell, Check, Trash2 } from 'lucide-react';
import type { AppNotification, NotificationPreferences } from '../types.ts';

interface NotificationCenterProps {
  notifications: AppNotification[];
  prefs: NotificationPreferences;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDeleteNotification: (id: string) => Promise<void>;
  onSavePrefs: (prefs: NotificationPreferences) => Promise<void>;
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  notifications,
  prefs,
  onMarkRead,
  onMarkAllRead,
  onDeleteNotification,
  onSavePrefs,
}) => {
  const [form, setForm] = useState<NotificationPreferences>(prefs);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  useEffect(() => {
    setForm(prefs);
  }, [prefs]);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveErr(null);
    try {
      await onSavePrefs(form);
      setSavedMsg(true);
      setTimeout(() => setSavedMsg(false), 3000);
    } catch (err) {
      setSaveErr(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#E6DFD3] dark:border-[#2C2721] pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs text-[#6B635B] dark:text-[#A89F91]">
            Daily &amp; Previous-Day Outfit Reminders
          </p>
          <h1 className="font-display text-3xl lg:text-4xl font-semibold">
            Notification Center
          </h1>
        </div>
        {notifications.some((n) => !n.read) && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="text-xs font-medium underline underline-offset-4 text-[#1C1917] dark:text-[#C5A059] self-start sm:self-auto"
          >
            Mark All as Read
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Notifications Feed */}
        <section className="lg:col-span-7 space-y-3">
          {notifications.length === 0 ? (
            <div className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-10 text-center space-y-2">
              <Bell className="w-7 h-7 mx-auto text-[#C5A059]" />
              <p className="font-display text-2xl font-semibold">All caught up</p>
              <p className="text-xs text-[#6B635B] dark:text-[#A89F91]">
                Tomorrow&apos;s lucky colour reminders and outfit alerts appear here.
              </p>
            </div>
          ) : (
            notifications.map((n) => (
              <article
                key={n.id}
                className={`bg-white dark:bg-[#1A1815] border rounded-lg p-5 flex items-start justify-between gap-4 ${
                  n.read
                    ? 'border-[#E6DFD3] dark:border-[#2C2721] opacity-75'
                    : 'border-[#C5A059]'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {n.colourHex ? (
                    <span
                      className="w-8 h-8 rounded border border-black/15 shrink-0 mt-0.5"
                      style={{ backgroundColor: n.colourHex }}
                    />
                  ) : (
                    <Bell className="w-5 h-5 text-[#C5A059] shrink-0 mt-1" />
                  )}
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-[11px] text-[#6B635B] dark:text-[#A89F91]">
                      <span>{n.read ? 'Read' : 'New'}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{n.createdAt.slice(0, 10)}</span>
                    </div>
                    <h2 className="text-sm font-semibold text-[#1C1917] dark:text-[#F5F0E8]">
                      {n.title}
                    </h2>
                    <p className="text-xs text-[#575049] dark:text-[#C8BFB0] leading-relaxed">
                      {n.message}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(n.id)}
                      className="p-1.5 text-[#6B635B] hover:text-emerald-700"
                      title="Mark as read"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteNotification(n.id)}
                    className="p-1.5 text-[#6B635B] hover:text-red-700"
                    title="Dismiss"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </article>
            ))
          )}
        </section>

        {/* Reminder Channel Preferences */}
        <aside className="lg:col-span-5 bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-6">
          <form onSubmit={handleSavePrefs} className="space-y-5">
            <div>
              <h2 className="font-display text-2xl font-semibold">
                Tomorrow&apos;s Colour Reminder Settings
              </h2>
              <p className="text-xs text-[#6B635B] dark:text-[#A89F91] mt-1">
                Receive your next-day lucky colour alert the evening before (default 8:00 PM).
              </p>
            </div>

            <div>
              <label htmlFor="rem-time" className="block text-xs font-medium mb-1">
                Previous-Day Reminder Time
              </label>
              <input
                id="rem-time"
                type="time"
                value={form.reminderTime}
                onChange={(e) => setForm({ ...form, reminderTime: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
              />
            </div>

            <div className="space-y-3 pt-2 border-t border-[#E6DFD3] dark:border-[#2C2721] text-xs">
              {[
                { key: 'inAppEnabled', label: 'In-App Notification Center' },
                { key: 'emailEnabled', label: 'Daily Email Reminder' },
                { key: 'pushEnabled', label: 'Browser Push Notification' },
                { key: 'whatsappEnabled', label: 'WhatsApp Integration (Ready)' },
              ].map((ch) => (
                <label key={ch.key} className="flex items-center justify-between cursor-pointer">
                  <span className="font-medium">{ch.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(form[ch.key as keyof NotificationPreferences])}
                    onChange={(e) =>
                      setForm({ ...form, [ch.key]: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#C5A059]"
                  />
                </label>
              ))}

              {form.whatsappEnabled && (
                <div>
                  <label htmlFor="wa-num" className="block font-medium mb-1">
                    WhatsApp Number
                  </label>
                  <input
                    id="wa-num"
                    type="tel"
                    value={form.whatsappNumber || ''}
                    onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full px-3 py-2 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                  />
                </div>
              )}
            </div>

            <div className="pt-2 flex items-center justify-between gap-2">
              <span className={`text-xs ${saveErr ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                {saveErr || (savedMsg ? 'Preferences saved.' : '')}
              </span>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded-md shrink-0"
              >
                {saving ? 'Saving...' : 'Save Preferences'}
              </button>
            </div>
          </form>
        </aside>
      </div>
    </div>
  );
};
