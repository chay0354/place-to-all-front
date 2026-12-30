'use client';

import { useState } from 'react';

/** Maps Supabase Auth errors (often HTTP 400 on /token) to actionable copy. */
function formatLoginError(err) {
  const raw = (err && (err.message || err.error_description)) || '';
  const lower = String(raw).toLowerCase();
  const code = err && (err.code || err.name);
  if (lower.includes('email not confirmed') || code === 'email_not_confirmed') {
    return 'Your email address is not confirmed. Contact support or your account administrator.';
  }
  if (
    lower.includes('invalid login') ||
    lower.includes('invalid credentials') ||
    code === 'invalid_credentials'
  ) {
    return 'Invalid email or password. Check spelling and caps lock, or select Forgot password? to reset it.';
  }
  return raw || 'Login failed. Check your email and password.';
}
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { clearPinUnlocked } from '@/lib/quick-pin-session';
import { isAgentRole, agentLoginPath, agentWorkspacePath } from '@/lib/agent-access';
import { isAdminOperatorEmail } from '@/lib/admin-config';
import { safeLocalPath } from '@/lib/workspace-login';
import { needsEmailMfa, emailMfaPath } from '@/lib/email-mfa';
import appIcon from '../icon.png';
import './login.css';

export default function LoginScreen({ mode = 'wallet', nextPath = '', view = 'overview', passwordReset = false, denied = false }) {
  const agentMode = mode === 'agent';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(denied ? 'Management login is only available to approved agents and the system administrator.' : '');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const supabase = createClient();

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading) return;
    setError('');
    const emailNorm = (email || '').trim().toLowerCase();
    if (!emailNorm) {
      setError('Please enter your email address.');
      return;
    }
    setLoading(true);
    try {
      const { data, error: err } = await supabase.auth.signInWithPassword({
        email: emailNorm,
        password,
      });
      if (err) throw err;
      const user = data.user;
      if (!user?.id) throw new Error('Unable to sign in. Please try again.');
      clearPinUnlocked(user.id);
      let dest = safeLocalPath(nextPath) || '/dashboard';
      if (await needsEmailMfa(supabase)) {
        // The workspace checks roles only after the email factor has been verified.
        router.replace(emailMfaPath(agentMode ? agentWorkspacePath(view) : dest));
        router.refresh();
        return;
      }
      if (agentMode) {
        if (isAdminOperatorEmail(user.email)) {
          if (!user.email_confirmed_at) {
            await supabase.auth.signOut({ scope: 'local' });
            throw new Error('Your administrator email address is not confirmed.');
          }
          dest = '/admin';
        } else {
          const { data: profile, error: profileError } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
          if (profileError || !isAgentRole(profile?.role)) {
            await supabase.auth.signOut({ scope: 'local' });
            throw new Error(profileError ? 'Could not verify agent access. Please try again.' : 'This account is not approved for management access. Use Wallet login or contact your administrator.');
          }
          dest = agentWorkspacePath(view);
        }
      }
      router.replace(dest);
      router.refresh();
    } catch (err) {
      setError(formatLoginError(err));
    } finally {
      setLoading(false);
    }
  }

  const canSubmit = email.trim().length > 0 && password.length > 0 && !loading;
  const forgotParams = new URLSearchParams();
  const resetNext = agentMode ? agentLoginPath(view) : safeLocalPath(nextPath);
  if (resetNext) forgotParams.set('next', resetNext);
  const forgotHref = '/forgot-password' + (forgotParams.size ? `?${forgotParams.toString()}` : '');
  const registerHref = nextPath ? `/register?next=${encodeURIComponent(safeLocalPath(nextPath))}` : '/register';
  const resetQuery = passwordReset ? '?passwordReset=1' : '';

  return (
    <div className="login-screen">
      <section className="login-stage" aria-label="Place to All">
        <div className="login-stage-bg" aria-hidden />
        <div className="login-stage-inner">
          <Link href="/" className="login-brand" aria-label="Place to All home">
            <img src={appIcon.src} alt="" width={48} height={48} draggable={false} />
            <span>
              Place to <em>All</em>
            </span>
          </Link>
          <p className="login-kicker">{agentMode ? 'Agent Office' : 'Personal wallet'}</p>
          <h1>{agentMode ? 'Your management workspace.' : 'Your money, one place.'}</h1>
          <p className="login-lede">{agentMode ? 'Sign in to manage your agent network or, for authorized administrators, the entire platform.' : 'Buy, send and manage your money in your personal wallet.'}</p>
          <ul className="login-points">
            {(agentMode ? ['Network traffic', 'Your commissions', 'Referral management'] : ['Live USD rates', 'Cards and transfers', 'Your balance']).map(point => <li key={point}>{point}</li>)}
          </ul>
        </div>
      </section>
      <main className="login-panel">
        <div className="login-workspace-choice" aria-label="Choose where to sign in">
          <Link href={'/login' + resetQuery} className={'login-workspace-option' + (!agentMode ? ' login-workspace-option--selected' : '')} aria-current={!agentMode ? 'page' : undefined}><WorkspaceIcon agent={false} /><span><strong>Wallet login</strong><small>Personal account</small></span></Link>
          <Link href={'/agent/login' + resetQuery} className={'login-workspace-option' + (agentMode ? ' login-workspace-option--selected' : '')} aria-current={agentMode ? 'page' : undefined}><WorkspaceIcon agent /><span><strong>Agent login</strong><small>Agents &amp; administrators</small></span></Link>
        </div>
        <h2>{agentMode ? 'Agent sign in' : 'Wallet sign in'}</h2>
        <p className="login-panel-sub">{agentMode ? 'For approved agents, super agents, super super agents and the system administrator.' : 'Welcome back. Use the email on your account.'}</p>
        {passwordReset && <p role="status" className="login-panel-sub">Password updated. Sign in with your new password.</p>}
        <form onSubmit={handleSubmit} className="login-form">
          <div className="login-field">
            <label className="login-field-label" htmlFor="login-email">
              Email<span className="login-req">*</span>
            </label>
            <div className="login-control">
              <span className="login-icon" aria-hidden>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="M3 7l9 6 9-6" />
                </svg>
              </span>
              <input
                id="login-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </div>
          </div>
          <div className="login-field">
            <label className="login-field-label" htmlFor="login-password">
              Password<span className="login-req">*</span>
            </label>
            <div className="login-control">
              <span className="login-icon" aria-hidden>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="5" y="11" width="14" height="10" rx="2" />
                  <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                </svg>
              </span>
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
              <button
                type="button"
                className="login-eye"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10.8 10.8 0 0 1 12 5c5 0 9.3 3.1 11 7a11.8 11.8 0 0 1-2.6 3.7M6.1 6.1C4.2 7.4 2.7 9.1 1 12c1.7 3.9 6 7 11 7 1.6 0 3.1-.3 4.5-.9" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>
          <Link href={forgotHref} className="login-forgot" onClick={() => {
            try {
              if (email.trim()) sessionStorage.setItem('pta-reset-email', email.trim());
              else sessionStorage.removeItem('pta-reset-email');
            } catch {}
          }}>
            Forgot password?
          </Link>
          {error && <div className="alert alert-error">{error}</div>}
          <button type="submit" className="login-submit" disabled={!canSubmit}>
            {loading ? 'Signing in…' : agentMode ? 'Sign in to management' : 'Sign in to wallet'}
          </button>
          {!agentMode && <p className="login-alt">
            No account?
            <Link href={registerHref}>Create account</Link>
          </p>}
        </form>
      </main>
    </div>
  );
}

function WorkspaceIcon({ agent }) {
  return <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{agent ? <><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 16v-4m5 4V8m5 8v-6"/></> : <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M16 10h5v4h-5a2 2 0 0 1 0-4Z"/></>}</svg>;
}

