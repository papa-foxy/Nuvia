'use client';

import React, { useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ProgressBar, ProgressRing } from '@/components/ui';

interface LandingViewProps {
  onStartOnboarding: () => void;
  onEnterDashboard: () => void;
}

const PRIMARY_BUTTON =
  'w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm transition active:scale-[0.98] cursor-pointer disabled:bg-elevated disabled:text-muted disabled:cursor-not-allowed disabled:active:scale-100';
const LABEL = 'block text-sm font-semibold text-fg-soft mb-1.5';
const FIELD =
  'w-full h-12 px-4 text-base rounded-[var(--radius-control)] bg-elevated border border-line text-fg placeholder:text-subtle focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/40 transition-shadow';
const CODE_FIELD =
  'w-full h-14 text-center tracking-[0.4em] tabular-nums font-bold text-2xl rounded-[var(--radius-control)] bg-elevated border border-line text-fg placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/40 transition-shadow';
const QUIET_LINK = 'h-10 text-xs font-semibold text-muted hover:text-fg transition-colors cursor-pointer';
const ACCENT_LINK =
  'h-10 text-xs font-semibold text-green-ink hover:underline disabled:text-muted disabled:no-underline cursor-pointer disabled:cursor-default';

const PREVIEW_MACROS = [
  { label: 'Protein', grams: 82, target: 120, tone: 'protein', dot: 'bg-protein' },
  { label: 'Carbs', grams: 135, target: 210, tone: 'carbs', dot: 'bg-carbs' },
  { label: 'Fat', grams: 41, target: 64, tone: 'fat', dot: 'bg-fat' },
] as const;

/** Decorative sample of the Home summary. Hidden when the screen is too short for it. */
function DayPreview() {
  return (
    <div
      aria-hidden="true"
      className="ios-card p-4 mb-6 select-none pointer-events-none [@media(max-height:640px)]:hidden"
    >
      <p className="text-[11px] font-semibold text-muted mb-2.5">Example day</p>
      <div className="flex items-center gap-5">
        <ProgressRing
          value={1240}
          max={1900}
          size={104}
          stroke={11}
          label="Example"
          from="var(--theme-calories)"
          to="var(--theme-calories-2)"
        >
          <span className="text-xl font-extrabold tracking-tight text-fg tabular-nums leading-none">1,240</span>
          <span className="text-[11px] text-muted mt-1">kcal</span>
        </ProgressRing>
        <div className="flex-1 min-w-0 space-y-2.5">
          {PREVIEW_MACROS.map((m) => (
            <div key={m.label}>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="flex items-center gap-1.5 text-muted font-medium">
                  <span className={`w-2 h-2 rounded-full ${m.dot}`} />
                  {m.label}
                </span>
                <span className="font-bold text-fg tabular-nums">{m.grams} g</span>
              </div>
              <ProgressBar value={m.grams} max={m.target} tone={m.tone} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LandingView({ onStartOnboarding, onEnterDashboard }: LandingViewProps) {
  const { signInWithEmail, sendOtp, verifyOtp, resetPassword } = useAuth();
  const [showAuthModal, setShowAuthModal] = useState<'login' | 'signup' | 'forgot_password' | null>(null);
  const [otpStep, setOtpStep] = useState<'form' | 'verify'>('form');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [name, setName] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [loading, setLoading] = useState(false);

  // Countdown timer for resending OTP
  React.useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (!name.trim()) {
      setErrorMsg('Please enter your name.');
      return;
    }
    if (!password || password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }

    setErrorMsg('');
    setLoading(true);

    const res = await sendOtp(email, name, password, 'signup');
    setLoading(false);

    if (!res.success) {
      setErrorMsg(res.error || 'Failed to send OTP verification code.');
      return;
    }

    setOtpStep('verify');
    setResendCooldown(60);
  };

  const handleVerifyRegisterOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpCode || otpCode.trim().length !== 6) {
      setErrorMsg('Please enter the complete 6-digit OTP code.');
      return;
    }

    setErrorMsg('');
    setLoading(true);

    const res = await verifyOtp(email, otpCode.trim(), name);
    setLoading(false);

    if (!res.success) {
      setErrorMsg(res.error || 'Invalid or expired 6-digit code.');
      return;
    }

    setShowAuthModal(null);
    setOtpStep('form');
    setOtpCode('');
    onStartOnboarding();
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setErrorMsg('');
    setLoading(true);

    const res = await signInWithEmail(email, password);
    setLoading(false);

    if (res.error) {
      setErrorMsg(res.error);
      return;
    }

    setShowAuthModal(null);
    onEnterDashboard();
  };


  const handleSendResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    setErrorMsg('');
    setLoading(true);

    const res = await sendOtp(email, undefined, undefined, 'reset_password');
    setLoading(false);

    if (!res.success) {
      setErrorMsg(res.error || 'Failed to send reset code.');
      return;
    }

    setOtpStep('verify');
    setResendCooldown(60);
  };

  const handleVerifyAndResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpCode || otpCode.trim().length !== 6) {
      setErrorMsg('Please enter the complete 6-digit reset code.');
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      setErrorMsg('New password must be at least 6 characters long.');
      return;
    }

    setErrorMsg('');
    setLoading(true);

    const res = await resetPassword(email, otpCode.trim(), newPassword);

    if (!res.success) {
      setLoading(false);
      setErrorMsg(res.error || 'Invalid or expired reset code.');
      return;
    }

    // Automatically sign in with the new password
    const loginRes = await signInWithEmail(email, newPassword);
    setLoading(false);

    if (!loginRes.error) {
      setShowAuthModal(null);
      onEnterDashboard();
    } else {
      setShowAuthModal('login');
      setOtpStep('form');
      setSuccessMsg('Password updated successfully. Please log in.');
    }
  };

  const openModal = (mode: 'login' | 'signup' | 'forgot_password') => {
    setShowAuthModal(mode);
    setOtpStep('form');
    setErrorMsg('');
    setSuccessMsg('');
    setOtpCode('');
  };

  return (
    <div
      className="relative w-full bg-app text-fg overflow-y-auto overflow-x-hidden overscroll-contain"
      style={{
        // The page itself never scrolls, so this screen does when a phone is very short.
        height: 'var(--sheet-viewport-h, 100dvh)',
      }}
    >
      <div aria-hidden="true" className="ambient fixed inset-0 pointer-events-none z-0" />

      {/* Main Container */}
      <div
        className="relative z-10 w-full max-w-md mx-auto min-h-full flex flex-col px-6"
        style={{
          paddingTop: 'calc(var(--screen-top) + 16px)',
          paddingBottom: 'max(20px, calc(env(safe-area-inset-bottom, 0px) + 12px))',
        }}
      >
        {/* Top Brand Mark */}
        <div className="flex items-center gap-2.5">
          <img
            src="/icon.png"
            alt="Nuvia Logo"
            className="w-10 h-10 rounded-xl shadow-lg shadow-accent/30"
          />
          <span className="text-xl font-bold tracking-tight text-fg">
            Nuvia
          </span>
        </div>

        {/* Hero Body */}
        <div className="my-auto py-5">
          <DayPreview />
          <h1 className="text-[32px] sm:text-4xl [@media(max-height:700px)]:text-[28px] font-extrabold tracking-tight text-fg leading-[1.15] text-balance">
            Track your food and fitness in one place
          </h1>
          <p className="mt-3 text-base text-fg-soft leading-relaxed">
            Snap a photo or describe your meal, log your workouts, and get clear advice every day.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2.5">
          <button
            onClick={() => openModal('signup')}
            className={PRIMARY_BUTTON}
          >
            Get Started
          </button>

          <button
            onClick={() => openModal('login')}
            className="w-full h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 border border-line text-fg font-semibold text-sm transition active:scale-[0.98] cursor-pointer"
          >
            Log In
          </button>

          <button
            onClick={onStartOnboarding}
            className="w-full h-10 text-center text-xs text-muted hover:text-fg transition-colors font-semibold cursor-pointer"
          >
            Or preview onboarding as guest →
          </button>
        </div>
      </div>

      {/* Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-title"
            className="w-full max-w-md sm:max-w-sm overflow-y-auto overscroll-contain bg-card border border-line/60 rounded-t-[28px] sm:rounded-[28px] px-5 pt-6 soft-card animate-slideUp"
            style={{
              maxHeight: 'calc(var(--sheet-viewport-h, 100dvh) - var(--screen-top))',
              paddingBottom: 'max(16px, calc(env(safe-area-inset-bottom, 0px) + 8px))',
            }}
          >
            {/* Header */}
            <div className="mb-5">
              <h3 id="auth-title" className="text-[22px] leading-tight font-extrabold tracking-tight text-fg mb-1.5">
                {showAuthModal === 'signup'
                  ? otpStep === 'verify'
                    ? 'Verify Your Email'
                    : 'Create Your Account'
                  : showAuthModal === 'forgot_password'
                  ? otpStep === 'verify'
                    ? 'Set New Password'
                    : 'Reset Password'
                  : 'Welcome Back'}
              </h3>
              <p className="text-sm text-muted leading-relaxed break-words">
                {showAuthModal === 'signup'
                  ? otpStep === 'verify'
                    ? `Enter the 6-digit code sent to ${email}`
                    : 'Create your credentials to get started.'
                  : showAuthModal === 'forgot_password'
                  ? otpStep === 'verify'
                    ? `Enter the 6-digit reset code sent to ${email}`
                    : 'Enter your email address to receive a 6-digit reset code.'
                  : 'Sign in with your email and password.'}
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-[var(--radius-control)] bg-danger/20 text-sm font-medium text-red-ink break-words"
              >
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="mb-4 p-3 rounded-[var(--radius-control)] bg-success/20 text-sm font-medium text-activity-ink"
              >
                {successMsg}
              </div>
            )}

            {/* ======================================================= */}
            {/* 1. REGISTRATION (SIGN UP) FLOW                          */}
            {/* ======================================================= */}
            {showAuthModal === 'signup' && (
              <>
                {otpStep === 'form' ? (
                  <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                    <div>
                      <label className={LABEL}>
                        Full name
                      </label>
                      <input
                        type="text"
                        required
                        aria-label="Full name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your name"
                        className={FIELD}
                      />
                    </div>

                    <div>
                      <label className={LABEL}>
                        Email address
                      </label>
                      <input
                        type="email"
                        required
                        aria-label="Email address"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className={FIELD}
                      />
                    </div>

                    <div>
                      <label className={LABEL}>
                        Create password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        aria-label="Create password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className={FIELD}
                      />
                      <p className="text-xs text-subtle mt-1.5">
                        Must be at least 6 characters long.
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className={PRIMARY_BUTTON}
                    >
                      {loading ? 'Sending code...' : 'Continue & Verify Email'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyRegisterOtp} className="space-y-4">
                    <div>
                      <label className={LABEL}>
                        6-digit verification code
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        required
                        autoFocus
                        aria-label="6-digit verification code"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        className={CODE_FIELD}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={loading || otpCode.length !== 6}
                      className={PRIMARY_BUTTON}
                    >
                      {loading ? 'Verifying...' : 'Verify & Complete Registration'}
                    </button>

                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setOtpStep('form');
                          setErrorMsg('');
                        }}
                        className={QUIET_LINK}
                      >
                        Change Details
                      </button>

                      <button
                        type="button"
                        disabled={resendCooldown > 0 || loading}
                        onClick={(e) => handleRegisterSubmit(e)}
                        className={ACCENT_LINK}
                      >
                        {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend Code'}
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}

            {/* ======================================================= */}
            {/* 2. LOGIN FLOW (EMAIL & PASSWORD ONLY)                    */}
            {/* ======================================================= */}
            {showAuthModal === 'login' && (
              <form onSubmit={handlePasswordLogin} className="space-y-3.5">
                <div>
                  <label className={LABEL}>
                    Email address
                  </label>
                  <input
                    type="email"
                    required
                    aria-label="Email address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className={FIELD}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-sm font-semibold text-fg-soft">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => openModal('forgot_password')}
                      className={`${ACCENT_LINK} -my-2.5`}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <input
                    type="password"
                    required
                    aria-label="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={FIELD}
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className={PRIMARY_BUTTON}
                >
                  {loading ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
            )}

            {/* ======================================================= */}
            {/* 3. FORGOT / RESET PASSWORD FLOW                         */}
            {/* ======================================================= */}
            {showAuthModal === 'forgot_password' && (
              <>
                {otpStep === 'form' ? (
                  <form onSubmit={handleSendResetCode} className="space-y-3.5">
                    <div>
                      <label className={LABEL}>
                        Email address
                      </label>
                      <input
                        type="email"
                        required
                        aria-label="Email address"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className={FIELD}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className={PRIMARY_BUTTON}
                    >
                      {loading ? 'Sending code...' : 'Send Reset Code'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyAndResetPassword} className="space-y-3.5">
                    <div>
                      <label className={LABEL}>
                        6-digit reset code
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        required
                        autoFocus
                        aria-label="6-digit reset code"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        className={CODE_FIELD}
                      />
                    </div>

                    <div>
                      <label className={LABEL}>
                        New password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        aria-label="New password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className={FIELD}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={loading || otpCode.length !== 6 || newPassword.length < 6}
                      className={PRIMARY_BUTTON}
                    >
                      {loading ? 'Resetting...' : 'Save New Password & Sign In'}
                    </button>

                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setOtpStep('form');
                          setErrorMsg('');
                        }}
                        className={QUIET_LINK}
                      >
                        Change Email
                      </button>

                      <button
                        type="button"
                        disabled={resendCooldown > 0 || loading}
                        onClick={(e) => handleSendResetCode(e)}
                        className={ACCENT_LINK}
                      >
                        {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend Code'}
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}

            {/* Modal Bottom Switchers */}
            <div className="mt-4 pt-2 border-t border-line/60 flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  openModal(showAuthModal === 'login' ? 'signup' : 'login')
                }
                className={ACCENT_LINK}
              >
                {showAuthModal === 'login'
                  ? 'Need an account? Sign up'
                  : 'Already registered? Log in'}
              </button>

              <button
                type="button"
                onClick={() => setShowAuthModal(null)}
                className={QUIET_LINK}
              >
                Cancel
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
