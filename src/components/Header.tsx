import React from 'react';
import { Bell, Moon, ShieldCheck, Sun, Upload, User as UserIcon } from 'lucide-react';
import type { PublicUser } from '../types.ts';

export type ActiveTab =
  | 'daily'
  | 'wardrobe'
  | 'calendar'
  | 'membership'
  | 'profile'
  | 'notifications'
  | 'admin';

interface HeaderProps {
  activeTab: ActiveTab;
  user: PublicUser | null;
  theme: 'light' | 'dark';
  unreadCount: number;
  onSelectTab: (tab: ActiveTab) => void;
  onToggleTheme: () => void;
  onOpenUpload: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

const PRIMARY_NAV: { id: ActiveTab; label: string }[] = [
  { id: 'daily', label: 'Daily AstroColour' },
  { id: 'wardrobe', label: 'My Wardrobe' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'membership', label: 'Membership' },
  { id: 'profile', label: 'Profile' },
];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  user,
  theme,
  unreadCount,
  onSelectTab,
  onToggleTheme,
  onOpenUpload,
  onOpenAuth,
  onLogout,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-[#FAF7F2]/95 dark:bg-[#12100E]/95 backdrop-blur-sm border-b border-[#E6DFD3] dark:border-[#2C2721]">
      {/* Strict 3-zone Top Bar Contract */}
      <div className="max-w-[1440px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('daily')}
          className="font-display text-2xl font-semibold tracking-tight text-[#1C1917] dark:text-[#F5F0E8] whitespace-nowrap shrink-0"
        >
          AstroColour
        </button>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
          {PRIMARY_NAV.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'text-[#1C1917] dark:text-[#F5F0E8]'
                    : 'text-[#6B635B] dark:text-[#A89F91] hover:text-[#1C1917] dark:hover:text-[#F5F0E8]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 -bottom-[1px] h-[2px] bg-[#C5A059]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary CTA */}
        <div className="flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold tracking-wide bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload Wardrobe</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold tracking-wide bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              <UserIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>

      {/* Workspace Sub-Toolbar (Theme, Notifications, Master Owner, Account Status) */}
      <div className="border-t border-[#E6DFD3]/70 dark:border-[#2C2721]/80 bg-[#F4EFE6]/70 dark:bg-[#191613]/80">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-10 h-10 flex items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-4 overflow-x-auto">
            <span className="text-[#6B635B] dark:text-[#A89F91] whitespace-nowrap hidden sm:inline">
              Align Your Style With The Stars
            </span>
            {/* Mobile primary nav quick switcher */}
            <div className="flex md:hidden items-center gap-4">
              {PRIMARY_NAV.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`whitespace-nowrap shrink-0 font-medium ${
                    activeTab === item.id
                      ? 'text-[#1C1917] dark:text-[#C5A059] underline underline-offset-4'
                      : 'text-[#6B635B] dark:text-[#A89F91]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
              className="inline-flex items-center gap-1.5 text-[#575049] dark:text-[#C8BFB0] hover:text-[#1C1917] dark:hover:text-white whitespace-nowrap shrink-0"
            >
              {theme === 'light' ? (
                <>
                  <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#C5A059]" aria-hidden="true" />
                  <span className="hidden sm:inline">Light</span>
                </>
              )}
            </button>

            {user && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectTab('notifications')}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeTab === 'notifications'
                      ? 'text-[#1C1917] dark:text-[#C5A059] font-semibold'
                      : 'text-[#575049] dark:text-[#C8BFB0] hover:text-[#1C1917] dark:hover:text-white'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Alerts</span>
                  {unreadCount > 0 && (
                    <span className="font-mono tabular-nums font-semibold text-[#9B6B1E] dark:text-[#C5A059]">
                      ({unreadCount})
                    </span>
                  )}
                </button>

                {user.role === 'master_owner' && (
                  <button
                    type="button"
                    onClick={() => onSelectTab('admin')}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      activeTab === 'admin'
                        ? 'text-[#1C1917] dark:text-[#C5A059] font-semibold'
                        : 'text-[#575049] dark:text-[#C8BFB0] hover:text-[#1C1917] dark:hover:text-white'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#C5A059]" aria-hidden="true" />
                    <span>Master Admin</span>
                  </button>
                )}

                <span className="text-[#6B635B] dark:text-[#A89F91] hidden sm:inline whitespace-nowrap">
                  {user.profile.name} · {user.membershipTier.toUpperCase()}
                </span>

                <button
                  type="button"
                  onClick={onLogout}
                  className="text-[#6B635B] dark:text-[#A89F91] hover:text-[#1C1917] dark:hover:text-white underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  Sign Out
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
