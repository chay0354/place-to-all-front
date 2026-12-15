'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createRecoveryClient, verifyRecoveryLink } from '@/lib/supabase/recovery';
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

  const recoveryRef = useRef(null);
  const verificationRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    // Share one verification promise across development effect replays.
    if (!verificationRef.current) {
      const search = window.location.search;
      const fragment = window.location.hash;
      // Remove credentials immediately; don't leave them in history.
      window.history.replaceState({}, '', '/reset-password');
      recoveryRef.current = createRecoveryClient();
      verificationRef.current = verifyRecoveryLink(recoveryRef.current, search, fragment);
    }

    verificationRef.current.then((userId) => {
      if (!cancelled) setPhase(userId ? 'ready' : 'invalid');
    }).catch(() => {
      if (!cancelled) setPhase('invalid');
    });

    return () => { cancelled = true; };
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
      const supabase = recoveryRef.current;
      if (!supabase) throw new Error('Please request a new reset link.');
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
      setError(err?.message || 'Could not update the password. Please request a new link if needed.');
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
            <p className="auth-panel-sub">This reset link is invalid, has expired, or was already used. Please request a new one.</p>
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
