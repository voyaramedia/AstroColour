import React, { useEffect, useState } from 'react';
import { Bell, Check, ShieldCheck, Trash2 } from 'lucide-react';
import type {
  AdminAnalytics,
  MembershipPlan,
  MembershipTierId,
  PaymentRecord,
  PublicUser,
  ScoringWeights,
} from '../types.ts';
import { expectJson } from '../utils/api.ts';

interface AdminDashboardProps {
  authToken: string;
  onPlansUpdated: () => void;
}

interface SystemSettings {
  defaultReminderTime: string;
  horoscopeTone: 'Balanced & Grounded' | 'Editorial Luxury' | 'Traditional Jyotish';
  siteAnnouncement: string;
  enableShoppingSuggestions: boolean;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  authToken,
  onPlansUpdated,
}) => {
  const [tab, setTab] = useState<'analytics' | 'memberships' | 'users' | 'ai'>('analytics');
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [weights, setWeights] = useState<ScoringWeights | null>(null);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = async () => {
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await expectJson<{
        analytics: AdminAnalytics;
        users: PublicUser[];
        plans: MembershipPlan[];
        payments: PaymentRecord[];
        scoringWeights: ScoringWeights;
        settings: SystemSettings;
      }>(res, 'Failed to load Master Owner overview.');
      setAnalytics(data.analytics);
      setUsers(data.users);
      setPlans(data.plans);
      setPayments(data.payments);
      setWeights(data.scoringWeights);
      setSettings(data.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Master Owner overview.');
    }
  };

  useEffect(() => {
    loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken]);

  const flash = (msg: string) => {
    setNotice(msg);
    setError(null);
    setTimeout(() => setNotice(null), 3000);
  };

  const handleSavePlan = async (plan: MembershipPlan) => {
    try {
      const res = await fetch(`/api/admin/plans/${plan.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(plan),
      });
      await expectJson(res, 'Failed to save plan changes.');
      flash(`Updated ${plan.name} membership plan.`);
      onPlansUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save plan changes.');
    }
  };

  const handleUpdateUser = async (
    userId: string,
    patch: { suspended?: boolean; membershipTier?: MembershipTierId }
  ) => {
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(patch),
      });
      const updated = await expectJson<PublicUser>(res, 'Failed to update user.');
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      flash('User updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user.');
    }
  };

  const handleDeleteUser = async (userId: string) => {
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      await expectJson(res, 'Failed to delete user.');
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      flash('User account deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user.');
    }
  };

  const handleSaveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!weights) return;
    try {
      const res = await fetch('/api/admin/scoring-weights', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(weights),
      });
      await expectJson(res, 'Could not update scoring weights.');
      flash('Outfit scoring weights saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update scoring weights.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(settings),
      });
      await expectJson(res, 'Failed to update system settings.');
      flash('System settings updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update system settings.');
    }
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/broadcast-notification', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ title: broadcastTitle, message: broadcastMsg }),
      });
      const data = await expectJson<{ sentCount: number }>(
        res,
        'Failed to broadcast notification.'
      );
      setBroadcastTitle('');
      setBroadcastMsg('');
      flash(`Notification sent to ${data.sentCount} user(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to broadcast notification.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#E6DFD3] dark:border-[#2C2721] pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-[#9B6B1E] dark:text-[#C5A059]">
            <ShieldCheck className="w-4 h-4" />
            <span>Master Owner Control Panel</span>
          </div>
          <h1 className="font-display text-3xl lg:text-4xl font-semibold">
            Platform Administration
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] dark:bg-[#24201B] rounded-md overflow-x-auto">
          {[
            { id: 'analytics', label: 'Analytics & Revenue' },
            { id: 'memberships', label: 'Membership Plans' },
            { id: 'users', label: 'Users' },
            { id: 'ai', label: 'AI & System Config' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white dark:bg-[#1A1815] text-[#1C1917] dark:text-[#F5F0E8] shadow-xs'
                  : 'text-[#6B635B]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="p-3 text-xs bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-700 rounded">
          {error}
        </div>
      )}

      {tab === 'analytics' && analytics && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Total Users', value: analytics.totalUsers },
              { label: 'Active Users', value: analytics.activeUsers },
              { label: 'Monthly Revenue', value: `₹${analytics.monthlyRevenueInr}` },
              { label: 'Annual Projected', value: `₹${analytics.annualProjectedInr}` },
              { label: 'Premium / Basic / Free', value: `${analytics.premiumUsers} / ${analytics.basicUsers} / ${analytics.freeUsers}` },
              { label: 'Conversion Rate', value: `${analytics.conversionRatePercent}%` },
              { label: 'Wardrobe Items', value: analytics.totalWardrobeItems },
              { label: 'Outfits Logged', value: analytics.totalOutfitsLogged },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-5 space-y-1"
              >
                <p className="text-xs text-[#6B635B] dark:text-[#A89F91]">{kpi.label}</p>
                <p className="font-display text-3xl font-semibold tabular-nums">{kpi.value}</p>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E6DFD3] dark:border-[#2C2721]">
              <h2 className="font-display text-2xl font-semibold">Recent Subscription Payments</h2>
            </div>
            {payments.length === 0 ? (
              <p className="p-6 text-xs text-[#6B635B]">No payment transactions yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E6DFD3] dark:border-[#2C2721] text-[#6B635B]">
                    <tr>
                      <th className="py-3 px-6">Reference</th>
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4">Plan</th>
                      <th className="py-3 px-4">Method</th>
                      <th className="py-3 px-6 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6DFD3] dark:divide-[#2C2721]">
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-6 font-mono">{p.referenceId}</td>
                        <td className="py-3 px-4">{p.userEmail}</td>
                        <td className="py-3 px-4">{p.planName}</td>
                        <td className="py-3 px-4">{p.method}</td>
                        <td className="py-3 px-6 text-right font-mono tabular-nums">₹{p.amountInr}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'memberships' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {plans.map((plan, idx) => (
            <div
              key={plan.id}
              className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-6 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-semibold">{plan.name}</h2>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={plan.active}
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, active: e.target.checked } : p))
                      )
                    }
                    className="accent-[#C5A059]"
                  />
                  <span>Active</span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Name</label>
                  <input
                    type="text"
                    value={plan.name}
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, name: e.target.value } : p))
                      )
                    }
                    className="w-full px-2.5 py-1.5 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Price (₹)</label>
                  <input
                    type="number"
                    value={plan.priceInr}
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, priceInr: Number(e.target.value) } : p
                        )
                      )
                    }
                    className="w-full px-2.5 py-1.5 font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Max Wardrobe (-1 = Unl.)</label>
                  <input
                    type="number"
                    value={plan.maxWardrobeItems}
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, maxWardrobeItems: Number(e.target.value) } : p
                        )
                      )
                    }
                    className="w-full px-2.5 py-1.5 font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Daily AI Calls (-1 = Unl.)</label>
                  <input
                    type="number"
                    value={plan.maxDailyAiCalls}
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, maxDailyAiCalls: Number(e.target.value) } : p
                        )
                      )
                    }
                    className="w-full px-2.5 py-1.5 font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Discount %</label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={plan.discountPercent}
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, discountPercent: Number(e.target.value) } : p
                        )
                      )
                    }
                    className="w-full px-2.5 py-1.5 font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Free Trial Days</label>
                  <input
                    type="number"
                    min={0}
                    value={plan.freeTrialDays}
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, freeTrialDays: Number(e.target.value) } : p
                        )
                      )
                    }
                    className="w-full px-2.5 py-1.5 font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium mb-1">Features (one per line)</label>
                <textarea
                  rows={4}
                  value={plan.features.join('\n')}
                  onChange={(e) =>
                    setPlans((prev) =>
                      prev.map((p, i) =>
                        i === idx
                          ? { ...p, features: e.target.value.split('\n').filter((x) => x.trim()) }
                          : p
                      )
                    )
                  }
                  className="w-full px-2.5 py-1.5 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                />
              </div>

              <button
                type="button"
                onClick={() => handleSavePlan(plan)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save Plan Changes</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <div className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E6DFD3] dark:border-[#2C2721] text-[#6B635B]">
                <tr>
                  <th className="py-3 px-6">User</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Membership</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DFD3] dark:divide-[#2C2721]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-6">
                      <p className="font-semibold">{u.profile.name}</p>
                      <p className="text-[11px] text-[#6B635B]">{u.email}</p>
                    </td>
                    <td className="py-3 px-4">{u.role}</td>
                    <td className="py-3 px-4">
                      <select
                        value={u.membershipTier}
                        onChange={(e) =>
                          handleUpdateUser(u.id, {
                            membershipTier: e.target.value as MembershipTierId,
                          })
                        }
                        className="px-2 py-1 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                      >
                        {plans.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      {u.suspended ? 'Suspended' : 'Active'}
                    </td>
                    <td className="py-3 px-6 text-right space-x-3">
                      {u.role !== 'master_owner' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateUser(u.id, { suspended: !u.suspended })
                            }
                            className="underline underline-offset-4"
                          >
                            {u.suspended ? 'Activate' : 'Suspend'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u.id)}
                            className="text-red-700 hover:underline inline-flex items-center"
                            aria-label={`Delete ${u.email}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'ai' && weights && settings && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveWeights}
            className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold">Outfit Scoring Weights</h2>
              <span className="font-mono tabular-nums font-semibold">
                Total:{' '}
                {weights.horoscopeMatch +
                  weights.colourHarmony +
                  weights.occasionSuitability +
                  weights.styleCompatibility +
                  weights.footwearCompatibility +
                  weights.accessoryCompatibility}
                %
              </span>
            </div>

            {(
              [
                ['horoscopeMatch', 'Horoscope Colour Match (%)'],
                ['colourHarmony', 'Colour Combination Harmony (%)'],
                ['occasionSuitability', 'Occasion Suitability (%)'],
                ['styleCompatibility', 'Style Compatibility (%)'],
                ['footwearCompatibility', 'Footwear Compatibility (%)'],
                ['accessoryCompatibility', 'Accessory Compatibility (%)'],
              ] as [keyof ScoringWeights, string][]
            ).map(([key, label]) => (
              <div key={key} className="flex items-center justify-between gap-4">
                <label className="font-medium">{label}</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={weights[key]}
                  onChange={(e) =>
                    setWeights({ ...weights, [key]: Number(e.target.value) })
                  }
                  className="w-20 px-2.5 py-1.5 font-mono text-right bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                />
              </div>
            ))}

            <button
              type="submit"
              className="w-full py-2 font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded"
            >
              Save Scoring Configuration
            </button>
          </form>

          <div className="space-y-6">
            <form
              onSubmit={handleSaveSettings}
              className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-6 space-y-4 text-xs"
            >
              <h2 className="font-display text-2xl font-semibold">Horoscope &amp; Reminder Settings</h2>
              <div>
                <label className="block font-medium mb-1">Default Reminder Time</label>
                <input
                  type="time"
                  value={settings.defaultReminderTime}
                  onChange={(e) =>
                    setSettings({ ...settings, defaultReminderTime: e.target.value })
                  }
                  className="w-full px-3 py-2 font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Horoscope Editorial Tone</label>
                <select
                  value={settings.horoscopeTone}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      horoscopeTone: e.target.value as SystemSettings['horoscopeTone'],
                    })
                  }
                  className="w-full px-3 py-2 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                >
                  <option value="Editorial Luxury">Editorial Luxury</option>
                  <option value="Balanced & Grounded">Balanced &amp; Grounded</option>
                  <option value="Traditional Jyotish">Traditional Jyotish</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full py-2 font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded"
              >
                Save System Settings
              </button>
            </form>

            <form
              onSubmit={handleBroadcast}
              className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-6 space-y-3 text-xs"
            >
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#C5A059]" />
                <h3 className="font-display text-xl font-semibold">Broadcast Notification</h3>
              </div>
              <input
                type="text"
                required
                placeholder="Notification title"
                value={broadcastTitle}
                onChange={(e) => setBroadcastTitle(e.target.value)}
                className="w-full px-3 py-2 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
              />
              <textarea
                rows={2}
                required
                placeholder="Announcement message to all users"
                value={broadcastMsg}
                onChange={(e) => setBroadcastMsg(e.target.value)}
                className="w-full px-3 py-2 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
              />
              <button
                type="submit"
                className="w-full py-2 font-semibold border border-[#C5A059] text-[#9B6B1E] dark:text-[#C5A059] rounded"
              >
                Send to All Accounts
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
