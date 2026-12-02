import React, { useState } from 'react';
import { Check, Shield } from 'lucide-react';
import type {
  AstrologySystem,
  GarmentStyle,
  PublicUser,
  UserProfile,
  ZodiacSign,
} from '../types.ts';
import { ZODIAC_SIGNS } from '../types.ts';
import { getZodiacFromBirthDate } from '../utils/colorMath.ts';

interface ProfileViewProps {
  user: PublicUser | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenAuth: () => void;
  onSaveProfile: (profile: UserProfile) => Promise<void>;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  theme,
  onToggleTheme,
  onOpenAuth,
  onSaveProfile,
}) => {
  const [form, setForm] = useState<UserProfile | null>(user?.profile ?? null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  React.useEffect(() => {
    if (user?.profile) setForm(user.profile);
  }, [user]);

  if (!user || !form) {
    return (
      <div className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-12 text-center space-y-4">
        <h2 className="font-display text-3xl font-semibold">Your Style &amp; Horoscope Profile</h2>
        <p className="text-sm text-[#6B635B] dark:text-[#A89F91] max-w-md mx-auto">
          Sign in with Google to save your birth chart, zodiac sign, skin undertone, and preferred styling profile.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="px-5 py-2.5 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded-md"
        >
          Sign In with Google
        </button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveErr(null);
    try {
      await onSaveProfile(form);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setSaveErr(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#E6DFD3] dark:border-[#2C2721] pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs text-[#6B635B] dark:text-[#A89F91]">
            {user.email} · {user.role === 'master_owner' ? 'Master Owner' : `${user.membershipTier.toUpperCase()} Member`}
          </p>
          <h1 className="font-display text-3xl lg:text-4xl font-semibold">
            Personal, Astrological &amp; Style Profile
          </h1>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="px-3.5 py-2 text-xs font-medium border border-[#E6DFD3] dark:border-[#3A332B] rounded-md self-start sm:self-auto"
        >
          Theme: {theme === 'light' ? 'Warm Cream (Light)' : 'Walnut Obsidian (Dark)'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-6 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Full Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Gender (Optional)</label>
              <select
                value={form.gender || 'Prefer not to say'}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
              >
                <option value="Prefer not to say">Prefer not to say</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Non-binary">Non-binary</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Date of Birth</label>
              <input
                type="date"
                required
                value={form.birthDate}
                onChange={(e) =>
                  setForm({
                    ...form,
                    birthDate: e.target.value,
                    zodiacSign: getZodiacFromBirthDate(e.target.value),
                  })
                }
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Birth Time</label>
              <input
                type="time"
                value={form.birthTime}
                onChange={(e) => setForm({ ...form, birthTime: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Birth Place</label>
              <input
                type="text"
                value={form.birthLocation}
                onChange={(e) => setForm({ ...form, birthLocation: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Zodiac Sign</label>
              <select
                value={form.zodiacSign}
                onChange={(e) => setForm({ ...form, zodiacSign: e.target.value as ZodiacSign })}
                className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
              >
                {ZODIAC_SIGNS.map((z) => (
                  <option key={z.sign} value={z.sign}>
                    {z.sign} ({z.dates})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-medium mb-1">Astrology System</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3EFE6] dark:bg-[#24201B] rounded-md">
                {(['Western', 'Vedic'] as AstrologySystem[]).map((sys) => (
                  <button
                    key={sys}
                    type="button"
                    onClick={() => setForm({ ...form, astrologySystem: sys })}
                    className={`py-1.5 text-xs font-medium rounded ${
                      form.astrologySystem === sys
                        ? 'bg-white dark:bg-[#1A1815] text-[#1C1917] dark:text-[#F5F0E8] shadow-xs'
                        : 'text-[#6B635B]'
                    }`}
                  >
                    {sys}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Preferred Style</label>
              <select
                value={form.preferredStyle}
                onChange={(e) => setForm({ ...form, preferredStyle: e.target.value as GarmentStyle })}
                className="w-full px-3 py-2 text-xs bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
              >
                {(['Smart Casual', 'Formal', 'Casual', 'Ethnic', 'Streetwear', 'Athletic'] as GarmentStyle[]).map(
                  (s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Skin Undertone (Optional)</label>
              <select
                value={form.skinUndertone || 'Neutral'}
                onChange={(e) =>
                  setForm({ ...form, skinUndertone: e.target.value as UserProfile['skinUndertone'] })
                }
                className="w-full px-3 py-2 text-xs bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
              >
                <option value="Warm">Warm</option>
                <option value="Cool">Cool</option>
                <option value="Neutral">Neutral</option>
                <option value="Olive">Olive</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Height (Optional)</label>
              <input
                type="text"
                value={form.height || ''}
                onChange={(e) => setForm({ ...form, height: e.target.value })}
                placeholder="e.g. 178 cm"
                className="w-full px-3 py-2 text-xs bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Profession</label>
              <input
                type="text"
                value={form.profession || ''}
                onChange={(e) => setForm({ ...form, profession: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Lifestyle</label>
              <input
                type="text"
                value={form.lifestyle || ''}
                onChange={(e) => setForm({ ...form, lifestyle: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Preferred Colours (comma-separated)</label>
            <input
              type="text"
              value={form.preferredColours.join(', ')}
              onChange={(e) =>
                setForm({
                  ...form,
                  preferredColours: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
            />
          </div>

          <div className="pt-3 border-t border-[#E6DFD3] dark:border-[#2C2721] flex items-center justify-between gap-3">
            <span className={`text-xs ${saveErr ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
              {saveErr || (savedNotice ? 'Profile saved & horoscope recalibrated.' : '')}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded-md"
            >
              {savedNotice && <Check className="w-3.5 h-3.5" />}
              <span>{saving ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </form>

        {/* Account Security & Cloud Sync Summary */}
        <aside className="lg:col-span-4 space-y-6">
          <section className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#C5A059]" />
              <h2 className="font-display text-2xl font-semibold">Account Security</h2>
            </div>

            <div className="text-xs space-y-3">
              <div className="flex items-center justify-between pb-3 border-b border-[#E6DFD3] dark:border-[#2C2721]">
                <span className="text-[#6B635B] dark:text-[#A89F91]">Sign-In Provider</span>
                <span className="font-medium">Google Account</span>
              </div>

              <div className="flex items-center justify-between pb-3 border-b border-[#E6DFD3] dark:border-[#2C2721]">
                <span className="text-[#6B635B] dark:text-[#A89F91]">Email Verification</span>
                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                  {user.emailVerified ? 'Verified' : 'Unverified'}
                </span>
              </div>

              <div className="flex items-center justify-between pb-3 border-b border-[#E6DFD3] dark:border-[#2C2721]">
                <span className="text-[#6B635B] dark:text-[#A89F91]">Account Tier</span>
                <span className="font-medium uppercase">{user.membershipTier}</span>
              </div>

              <p className="text-[11px] text-[#6B635B] dark:text-[#A89F91] leading-relaxed">
                Your AstroColour wardrobe, birth profile, saved outfits, and wear calendar are persisted securely in Cloud Firestore under your Google account.
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
};
