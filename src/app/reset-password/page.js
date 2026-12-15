'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { clearPinUnlocked } from '@/lib/quick-pin-session';
import { AuthScreen } from '@/components/AuthScreen';
import '../register/register.css';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [phase, setPhase] = useState('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let recovered = false;
    let subscription;
    let timer;
    const params = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const linkError = params.get('error_description') || params.get('error') || hash.get('error_description') || hash.get('error');
    const code = params.get('code');
    const accessToken = hash.get('access_token');
    const refreshToken = hash.get('refresh_token');
    const legacyRecovery = hash.get('type') === 'recovery' && accessToken && refreshToken;

    function markReady() {
      if (cancelled) return;
      recovered = true;
      clearTimeout(timer);
      window.history.replaceState({}, '', '/reset-password');
      setPhase('ready');
    }

    async function boot() {
      if (linkError || (!code && !legacyRecovery)) {
        setPhase('invalid');
        return;
      }

      // Browser client automatically exchanges PKCE codes on initialization.
      // Exchanging the same single-use code again causes valid links to fail.
      // Legacy recovery hashes are removed before initializing, then handled explicitly.
      if (legacyRecovery) window.history.replaceState({}, '', '/reset-password');
      const supabase = createClient();
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY' && session?.user) markReady();
      });
      subscription = data.subscription;

      if (legacyRecovery) {
        const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (cancelled) return;
        if (sessionError || !sessionData?.session?.user) setPhase('invalid');
        else markReady();
        return;
      }

      // Do not accept an unrelated existing session as proof of password recovery.
      // PASSWORD_RECOVERY is emitted when the SDK successfully exchanges the code.
      if (!recovered && !cancelled) {
        timer = window.setTimeout(() => {
          if (!cancelled && !recovered) setPhase('invalid');
        }, 15000);
      }
    }

    boot().catch(() => { if (!cancelled && !recovered) setPhase('invalid'); });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      subscription?.unsubscribe();
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (phase !== 'ready' || loading) return;
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      setError('The two passwords don’t match.');
      return;
    }
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) throw err;
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user?.id) clearPinUnlocked(user.id);
      // Revoke refresh sessions and require a fresh login with the new password.
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'global' });
      if (signOutError) {
        setPhase('success');
        return;
      }
      router.replace('/login?passwordReset=1');
      router.refresh();
    } catch (err) {
      setError(err?.message || 'Could not update the password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthScreen kicker="Account" title="Choose a new password." lede="Use it the next time you sign in.">
      <main className="auth-panel">
        <h2 className="auth-panel-title">New password</h2>
        {phase === 'checking' && <p className="auth-panel-sub">Confirming your reset link…</p>}
        {phase === 'invalid' && (
          <>
            <p className="auth-panel-sub">This reset link is invalid or has expired.</p>
            <p className="auth-footer">
              <Link href="/forgot-password">Request a new link</Link>
            </p>
          </>
        )}
        {phase === 'success' && (
          <>
            <p className="auth-panel-sub">Your password was updated. Please sign in again.</p>
            <p className="auth-footer"><Link href="/login?passwordReset=1">Back to log in</Link></p>
          </>
        )}
        {phase === 'ready' && (
          <>
            <p className="auth-panel-sub">At least 6 characters.</p>
            <form onSubmit={handleSubmit} className="auth-form">
              <div className="form-group">
                <label className="form-label" htmlFor="reset-password">
                  New password
                </label>
                <div className="auth-password">
                  <input
                    id="reset-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    className="form-input"
                  />
                  <button
                    type="button"
                    className="auth-eye"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  </button>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="reset-confirm">
                  Confirm password
                </label>
                <input
                  id="reset-confirm"
                  type={showPassword ? 'text' : 'password'}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  className="form-input"
                />
              </div>
              {error && <div className="alert alert-error">{error}</div>}
              <button type="submit" disabled={loading} className="btn btn-primary auth-submit">
                {loading ? 'Saving…' : 'Update password'}
              </button>
            </form>
          </>
        )}
      </main>
    </AuthScreen>
  );
}
