'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createRecoveryClient } from '@/lib/supabase/recovery';
import { useQueryParam } from '@/lib/use-query-param';
import { AuthScreen } from '@/components/AuthScreen';
import '../register/register.css';

export default function ForgotPasswordPage() {
  const nextPath = useQueryParam('next') || '';
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      const remembered = sessionStorage.getItem('pta-reset-email');
      if (remembered) setEmail((current) => current || remembered);
      sessionStorage.removeItem('pta-reset-email');
    } catch {}
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const trimmed = (email || '').trim().toLowerCase();
    if (!trimmed) {
      setError('Please enter your email address.');
      return;
    }
    setLoading(true);
    try {
      const supabase = createRecoveryClient();
      // Keep the recovery destination fixed for Supabase's redirect allow-list.
      const redirectTo = `${window.location.origin}/reset-password`;
      const { error: err } = await supabase.auth.resetPasswordForEmail(trimmed, { redirectTo });
      if (err) throw err;
      setSent(true);
    } catch (err) {
      const rateLimited = err?.status === 429 || /rate limit|too many/i.test(err?.message || '');
      setError(rateLimited ? 'Please wait a minute before requesting another link.' : 'Could not send a reset link. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  const safeNext = nextPath.startsWith('/') && !nextPath.startsWith('//') && !nextPath.includes('\\') ? nextPath : '';
  const loginHref = safeNext ? `/login?next=${encodeURIComponent(safeNext)}` : '/login';

  return (
    <AuthScreen
      kicker="Account"
      title="Reset your password."
      lede="We’ll email you a link to choose a new one."
    >
      <main className="auth-panel">
        <h2 className="auth-panel-title">Forgot password</h2>
        <p className="auth-panel-sub">
          {sent ? 'Check your inbox for the reset link.' : 'Enter the email on your account.'}
        </p>
        {sent ? (
          <div className="alert alert-success">
            If an account exists for {email.trim().toLowerCase()}, a reset link is on its way. The link expires after a
            short time. You can open it on your phone or computer. Check your spam folder if needed.
            <p><button type="button" className="btn btn-primary" onClick={() => { setSent(false); setError(''); }}>Request another link</button></p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-group">
              <label className="form-label" htmlFor="forgot-email">
                Email
              </label>
              <input
                id="forgot-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className="form-input"
              />
            </div>
            {error && <div className="alert alert-error">{error}</div>}
            <button type="submit" disabled={loading} className="btn btn-primary auth-submit">
              {loading ? 'Sending…' : 'Send reset link'}
            </button>
          </form>
        )}
        <p className="auth-footer">
          <Link href={loginHref}>Back to log in</Link>
        </p>
      </main>
    </AuthScreen>
  );
}
