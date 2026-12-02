import React, { useState } from 'react';
import { Lock, ShieldAlert, X } from 'lucide-react';
import type { PublicUser, ZodiacSign } from '../types.ts';
import { ZODIAC_SIGNS } from '../types.ts';
import { readJsonSafe } from '../utils/api.ts';
import { getZodiacFromBirthDate } from '../utils/colorMath.ts';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'bootstrap' | '2fa' | 'force-change';

interface AuthModalProps {
  open: boolean;
  variant?: 'modal' | 'page';
  initialMode?: 'login' | 'register' | 'bootstrap';
  masterOwnerEmail: string;
  masterOwnerClaimed: boolean;
  forcePasswordChangeUser: PublicUser | null;
  onClose: () => void;
  onAuthenticated: (token: string, user: PublicUser) => void;
  onPasswordChanged: (user: PublicUser) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  variant = 'modal',
  initialMode = 'login',
  masterOwnerEmail,
  masterOwnerClaimed,
  forcePasswordChangeUser,
  onClose,
  onAuthenticated,
  onPasswordChanged,
}) => {
  const [mode, setMode] = useState<AuthMode>(
    forcePasswordChangeUser ? 'force-change' : initialMode
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('1996-11-28');
  const [zodiacSign, setZodiacSign] = useState<ZodiacSign>('Sagittarius');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorAction, setErrorAction] = useState<{ label: string; targetMode: AuthMode } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  React.useEffect(() => {
    if (forcePasswordChangeUser) {
      setMode('force-change');
      setError(null);
      setErrorAction(null);
    } else if (open) {
      setMode(initialMode);
      setPassword('');
      setCode('');
      setNewPassword('');
      setError(null);
      setErrorAction(null);
      setInfoMsg(null);
    }
  }, [open, initialMode, forcePasswordChangeUser]);

  if (!open && !forcePasswordChangeUser) return null;

  const activeMode: AuthMode = forcePasswordChangeUser ? 'force-change' : mode;

  const switchMode = (next: AuthMode) => {
    setError(null);
    setErrorAction(null);
    setInfoMsg(null);
    setMode(next);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorAction(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error((data.error as string) || 'Sign in failed.');
      if (data.requiresTwoFactor) {
        setMode('2fa');
        setInfoMsg(
          `2FA verification required. Preview code: ${String(data.twoFactorPreviewCode)}`
        );
        return;
      }
      onAuthenticated(data.token as string, data.user as PublicUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorAction(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/verify-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), code: code.trim() }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error((data.error as string) || '2FA verification failed.');
      onAuthenticated(data.token as string, data.user as PublicUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorAction(null);
    setInfoMsg(null);
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName) {
      setError('Please enter your full name.');
      return;
    }
    if (!trimmedEmail) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          password,
          birthDate: birthDate || undefined,
          zodiacSign,
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        if (data.code === 'MASTER_OWNER_UNCLAIMED') {
          setErrorAction({ label: 'Switch to Master Owner Setup', targetMode: 'bootstrap' });
        } else if (data.code === 'MASTER_OWNER_CLAIMED') {
          setErrorAction({ label: 'Switch to Sign In', targetMode: 'login' });
        }
        throw new Error((data.error as string) || 'Registration failed.');
      }
      onAuthenticated(data.token as string, data.user as PublicUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorAction(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/bootstrap-owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() || 'Master Owner', password }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error((data.error as string) || 'Failed to claim Master Owner account.');
      onAuthenticated(data.token as string, data.user as PublicUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Provisioning failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error((data.error as string) || 'Request failed.');
      setMode('reset');
      setInfoMsg(
        data.resetCodePreview
          ? `Reset code generated: ${String(data.resetCodePreview)}`
          : (data.message as string) || 'Reset code generated.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), code: code.trim(), newPassword }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error((data.error as string) || 'Reset failed.');
      setMode('login');
      setInfoMsg('Password reset successfully. You can now sign in.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForceChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      // Uses session token stored in App via window custom event or callback? Wait — pass token?
      // Better: let App handle change-password call or pass token in props! Let's dispatch via callback.
      const evt = new CustomEvent('astrocolour:change-password', {
        detail: {
          currentPassword: password,
          newPassword,
          resolve: (u: PublicUser) => {
            setSubmitting(false);
            onPasswordChanged(u);
          },
          reject: (msg: string) => {
            setSubmitting(false);
            setError(msg);
          },
        },
      });
      window.dispatchEvent(evt);
    } catch {
      setSubmitting(false);
    }
  };

  const cardContent = (
    <div
      className={`bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg w-full max-w-md overflow-hidden ${
        variant === 'page' ? 'shadow-sm' : ''
      }`}
    >
      <div className="px-6 py-4 border-b border-[#E6DFD3] dark:border-[#2C2721] flex items-center justify-between">
        <div>
          <p className="text-[11px] font-medium text-[#9B6B1E] dark:text-[#C5A059]">
            AstroColour Account
          </p>
          <h2 className="font-display text-2xl font-semibold text-[#1C1917] dark:text-[#F5F0E8]">
            {activeMode === 'login' && 'Sign In'}
            {activeMode === 'register' && 'Create Your Closet Account'}
            {activeMode === 'forgot' && 'Recover Password'}
            {activeMode === 'reset' && 'Set New Password'}
            {activeMode === 'bootstrap' && 'Master Owner Initial Setup'}
            {activeMode === '2fa' && 'Two-Factor Verification'}
            {activeMode === 'force-change' && 'Update Initial Master Password'}
          </h2>
        </div>

        {variant !== 'page' && !forcePasswordChangeUser && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#6B635B] hover:text-[#1C1917] dark:hover:text-white"
            aria-label="Close sign in dialog"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

        <div className="p-6 space-y-4">
          {(activeMode === 'login' || activeMode === 'register' || activeMode === 'bootstrap') && (
            <div
              role="tablist"
              aria-label="Account mode"
              className="grid grid-flow-col auto-cols-fr gap-1 p-1 bg-[#F4EFE6] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md text-xs"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeMode === 'login'}
                onClick={() => switchMode('login')}
                className={`py-1.5 px-2 font-medium rounded transition-colors whitespace-nowrap ${
                  activeMode === 'login'
                    ? 'bg-white dark:bg-[#231F1A] text-[#1C1917] dark:text-[#F5F0E8] shadow-xs'
                    : 'text-[#6B635B] dark:text-[#A89F91] hover:text-[#1C1917] dark:hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeMode === 'register'}
                onClick={() => switchMode('register')}
                className={`py-1.5 px-2 font-medium rounded transition-colors whitespace-nowrap ${
                  activeMode === 'register'
                    ? 'bg-white dark:bg-[#231F1A] text-[#1C1917] dark:text-[#F5F0E8] shadow-xs'
                    : 'text-[#6B635B] dark:text-[#A89F91] hover:text-[#1C1917] dark:hover:text-white'
                }`}
              >
                Create Account
              </button>
              {!masterOwnerClaimed && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMode === 'bootstrap'}
                  onClick={() => switchMode('bootstrap')}
                  className={`py-1.5 px-2 font-medium rounded transition-colors whitespace-nowrap ${
                    activeMode === 'bootstrap'
                      ? 'bg-white dark:bg-[#231F1A] text-[#8C6420] dark:text-[#C5A059] shadow-xs'
                      : 'text-[#6B635B] dark:text-[#A89F91] hover:text-[#1C1917] dark:hover:text-white'
                  }`}
                >
                  Master Owner
                </button>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 rounded space-y-2">
              <p>{error}</p>
              {errorAction && (
                <button
                  type="button"
                  onClick={() => switchMode(errorAction.targetMode)}
                  className="inline-flex items-center px-2.5 py-1 text-[11px] font-semibold bg-red-700 text-white rounded hover:opacity-90"
                >
                  {errorAction.label}
                </button>
              )}
            </div>
          )}
          {infoMsg && (
            <div className="p-3 text-xs bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 rounded">
              {infoMsg}
            </div>
          )}

          {activeMode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                />
              </div>

              <div>
                <label htmlFor="auth-pass" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                  Password
                </label>
                <input
                  id="auth-pass"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 text-sm font-medium bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? 'Signing In...' : 'Sign In'}
              </button>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B635B] dark:text-[#A89F91]">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('register');
                  }}
                  className="underline underline-offset-4 hover:text-[#1C1917] dark:hover:text-white"
                >
                  Create account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('forgot');
                  }}
                  className="underline underline-offset-4 hover:text-[#1C1917] dark:hover:text-white"
                >
                  Forgot password?
                </button>
              </div>

              {!masterOwnerClaimed && (
                <div className="pt-4 border-t border-[#E6DFD3] dark:border-[#2C2721] space-y-2">
                  <p className="text-xs text-[#6B635B] dark:text-[#A89F91]">
                    First-run Master Owner setup for <span className="font-mono">{masterOwnerEmail}</span>:
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode('bootstrap');
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 py-2 text-xs font-medium border border-[#C5A059] text-[#8C6420] dark:text-[#C5A059] rounded-md hover:bg-[#C5A059]/10"
                  >
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Claim Master Owner Account</span>
                  </button>
                </div>
              )}
            </form>
          )}

          {activeMode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label htmlFor="reg-name" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                  Full Name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                />
              </div>

              <div>
                <label htmlFor="reg-email" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                  Email Address
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                />
                {email.trim().toLowerCase() === masterOwnerEmail.toLowerCase() && !masterOwnerClaimed && (
                  <p className="mt-1 text-[11px] text-[#8C6420] dark:text-[#C5A059]">
                    That is the reserved Master Owner email.{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('bootstrap')}
                      className="underline font-medium"
                    >
                      Switch to Master Owner Setup
                    </button>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-bdate" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                    Birth Date
                  </label>
                  <input
                    id="reg-bdate"
                    type="date"
                    value={birthDate}
                    onChange={(e) => {
                      setBirthDate(e.target.value);
                      setZodiacSign(getZodiacFromBirthDate(e.target.value));
                    }}
                    className="w-full px-3 py-2 text-xs font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="reg-sign" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                    Zodiac Sign
                  </label>
                  <select
                    id="reg-sign"
                    value={zodiacSign}
                    onChange={(e) => setZodiacSign(e.target.value as ZodiacSign)}
                    className="w-full px-3 py-2 text-xs bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                  >
                    {ZODIAC_SIGNS.map((z) => (
                      <option key={z.sign} value={z.sign}>
                        {z.sign}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="reg-pass" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                  Password (6+ characters)
                </label>
                <input
                  id="reg-pass"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 text-sm font-medium bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? 'Creating Account...' : 'Create Free Account'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('login');
                }}
                className="w-full text-center text-xs text-[#6B635B] dark:text-[#A89F91] underline underline-offset-4"
              >
                Already have an account? Sign in
              </button>
            </form>
          )}

          {activeMode === 'bootstrap' && (
            <form onSubmit={handleBootstrapOwner} className="space-y-4">
              <p className="text-xs text-[#575049] dark:text-[#C8BFB0] leading-relaxed">
                Provision the Master Owner account for <span className="font-mono font-medium">{masterOwnerEmail}</span>. Your password is salted and hashed on the server and cannot be claimed twice.
              </p>

              <div>
                <label htmlFor="boot-name" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                  Administrator Name
                </label>
                <input
                  id="boot-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Master Owner"
                  className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                />
              </div>

              <div>
                <label htmlFor="boot-pass" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                  Master Owner Password (8+ characters)
                </label>
                <input
                  id="boot-pass"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 text-sm font-medium bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? 'Provisioning...' : 'Provision Master Owner'}
              </button>

              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-center text-xs text-[#6B635B] underline underline-offset-4"
              >
                Back to Sign In
              </button>
            </form>
          )}

          {activeMode === '2fa' && (
            <form onSubmit={handleVerify2FA} className="space-y-4">
              <p className="text-xs text-[#575049] dark:text-[#C8BFB0]">
                Enter the 6-digit two-factor verification code for <span className="font-mono">{email}</span>.
              </p>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="6-digit code"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 text-sm font-medium bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md"
              >
                {submitting ? 'Verifying...' : 'Verify & Sign In'}
              </button>
            </form>
          )}

          {activeMode === 'forgot' && (
            <form onSubmit={handleForgot} className="space-y-4">
              <div>
                <label htmlFor="fg-email" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                  Account Email
                </label>
                <input
                  id="fg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 text-sm font-medium bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md"
              >
                {submitting ? 'Generating...' : 'Send Reset Code'}
              </button>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-center text-xs text-[#6B635B] underline underline-offset-4"
              >
                Back to Sign In
              </button>
            </form>
          )}

          {activeMode === 'reset' && (
            <form onSubmit={handleReset} className="space-y-4">
              <div>
                <label htmlFor="rs-code" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                  Reset Code
                </label>
                <input
                  id="rs-code"
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                />
              </div>
              <div>
                <label htmlFor="rs-pass" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                  New Password
                </label>
                <input
                  id="rs-pass"
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 text-sm font-medium bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md"
              >
                {submitting ? 'Updating...' : 'Reset Password'}
              </button>
            </form>
          )}

          {activeMode === 'force-change' && (
            <form onSubmit={handleForceChangePassword} className="space-y-4">
              <div className="flex items-start gap-2.5 p-3 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Security policy requires changing the initial Master Owner password before accessing the dashboard.
                </span>
              </div>
              <div>
                <label htmlFor="fc-cur" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                  Current Initial Password
                </label>
                <input
                  id="fc-cur"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                />
              </div>
              <div>
                <label htmlFor="fc-new" className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                  New Master Owner Password (8+ characters)
                </label>
                <input
                  id="fc-new"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 text-sm font-medium bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md"
              >
                {submitting ? 'Updating...' : 'Save New Password'}
              </button>
            </form>
          )}
        </div>
      </div>
  );

  if (variant === 'page') {
    return cardContent;
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      {cardContent}
    </div>
  );
};
