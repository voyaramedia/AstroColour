import React, { useState } from 'react';
import { ShieldAlert, Sparkles, X } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../firebase.ts';

interface AuthModalProps {
  open: boolean;
  variant?: 'modal' | 'page';
  suspendedMessage?: string | null;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  variant = 'modal',
  suspendedMessage,
  onClose,
}) => {
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  React.useEffect(() => {
    if (open) {
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
      if (variant !== 'page') {
        onClose();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        setError('Sign-in popup was closed before completing. Please try again.');
      } else if (msg.includes('popup-blocked')) {
        setError('Pop-up was blocked by your browser. Please allow pop-ups and try again.');
      } else {
        setError(msg);
      }
    } finally {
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
            Sign In to Your Wardrobe
          </h2>
        </div>

        {variant !== 'page' && (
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

      <div className="p-6 space-y-5">
        <p className="text-sm text-[#575049] dark:text-[#C8BFB0] leading-relaxed">
          Save your digital wardrobe, daily horoscope colour guidance, saved outfits, and wear calendar across devices with your Google account.
        </p>

        {suspendedMessage && (
          <div className="flex items-start gap-2.5 p-3 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{suspendedMessage}</span>
          </div>
        )}

        {error && (
          <div className="p-3 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 rounded">
            {error}
          </div>
        )}

        <button
          type="button"
          disabled={submitting}
          onClick={handleGoogleSignIn}
          className="w-full inline-flex items-center justify-center gap-3 py-3 px-4 text-sm font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
            />
          </svg>
          <span>{submitting ? 'Connecting Google Account...' : 'Continue with Google'}</span>
        </button>

        <div className="pt-3 border-t border-[#E6DFD3] dark:border-[#2C2721] flex items-start gap-2.5 text-xs text-[#6B635B] dark:text-[#A89F91]">
          <Sparkles className="w-4 h-4 text-[#C5A059] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Upload your wardrobe photos or add garments manually—outfit suggestions use only your uploaded items, or show daily colour guidance when no match is in your closet.
          </span>
        </div>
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
