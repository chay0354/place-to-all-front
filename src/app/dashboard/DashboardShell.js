'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { getProfile } from '@/lib/api';
import { PROFILE_AVATAR_EVENT, readCachedAvatarUrl, writeCachedAvatarUrl } from '@/lib/profile-avatar';
import { dicebearAvatarUrl } from '@/lib/profile-avatar-presets';
import { PinUnlockGate } from '@/components/PinUnlockGate';
import { DepositPaymentSheet, useDepositPaymentSheetListener } from '@/components/DepositPaymentSheet';

export function DashboardShell({ children, initialUser = null, initialProfile = null }) {
  const pathname = usePathname() || '';
  const [userEmail, setUserEmail] = useState(initialUser?.email || '');
  const [avatarUrl, setAvatarUrl] = useState(initialProfile?.avatar_url || '');
  const characterSrc = useMemo(
    () => dicebearAvatarUrl(userEmail || initialUser?.id || 'user', { size: 96, format: 'svg' }),
    [userEmail, initialUser?.id],
  );
  const isHome = pathname === '/dashboard' || pathname === '/dashboard/';
  const isCard = pathname.startsWith('/dashboard/card');
  const isBuy = pathname.startsWith('/dashboard/buy');
  const [depositSheetOpen, setDepositSheetOpen] = useState(false);
  const isAssets = pathname.startsWith('/dashboard/market');
  const isAccount = pathname.startsWith('/dashboard/account');
  const isCurrency = pathname.startsWith('/dashboard/currency');
  const canOpenAgentOffice = initialProfile?.canOpenAgentOffice === true;
  const hideHeader = !isHome;
  const isAdmin = pathname.startsWith('/dashboard/admin');
  const hideBottomNav = isCurrency || isAdmin;

  useEffect(() => {
    if (initialUser?.email) return;
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUserEmail(user?.email?.trim() || '');
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user?.email?.trim() || '');
    });
    return () => subscription.unsubscribe();
  }, [initialUser?.email]);

  useEffect(() => {
    if (initialProfile?.avatar_url) writeCachedAvatarUrl(initialProfile.avatar_url);
    else {
      const cached = readCachedAvatarUrl();
      if (cached) setAvatarUrl((current) => current || cached);
    }
    const onAvatar = (e) => setAvatarUrl(e.detail?.url || '');
    window.addEventListener(PROFILE_AVATAR_EVENT, onAvatar);
    if (initialProfile?.avatar_url) {
      return () => window.removeEventListener(PROFILE_AVATAR_EVENT, onAvatar);
    }
    getProfile()
      .then((p) => {
        const url = p?.avatar_url || '';
        if (url) {
          writeCachedAvatarUrl(url);
          setAvatarUrl(url);
        }
      })
      .catch(() => {});
    return () => window.removeEventListener(PROFILE_AVATAR_EVENT, onAvatar);
  }, [initialProfile?.avatar_url]);

  useDepositPaymentSheetListener(() => setDepositSheetOpen(true));

  return (
    <PinUnlockGate
      initialUserId={initialUser?.id || null}
      initialPinSetAt={initialProfile?.security_pin_set_at || null}
    >
      <div className={`dashboard-wallet-ui${isAdmin ? " dashboard-wallet-ui--admin" : ""}`}>
      {!hideHeader && (
      <header className="dash-header">
        <div className="dash-header-row">
          <Link
            href="/dashboard/account"
            className={`dash-profile dash-profile--avatar${avatarUrl ? '' : ' dash-profile--character'}`}
            aria-label="Account"
            aria-hidden={isAccount}
          >
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt=""
                className="dash-profile-img"
                draggable={false}
                fetchPriority="high"
                decoding="async"
              />
            ) : (
              <img
                src={characterSrc}
                alt=""
                className="dash-profile-img"
                draggable={false}
                decoding="async"
                referrerPolicy="no-referrer"
              />
            )}
          </Link>
          <div className="dash-header-brand-block">
            <h1 className="dash-brand">place to all</h1>
          </div>
          <div className="dash-header-actions">
            <button type="button" className="dash-header-icon" aria-label="Scan">
              <ScanIcon />
            </button>
            <button type="button" className="dash-header-icon" aria-label="Notifications">
              <BellIcon />
            </button>
            <form action="/auth/signout" method="POST" className="dash-header-signout-form">
              <button type="submit" className="dash-header-icon" aria-label="Sign out">
                <SignOutIcon />
              </button>
            </form>
          </div>
        </div>
      </header>
      )}

      <main>{children}</main>

      <nav className="dash-bottom-nav" aria-label="Main" hidden={hideBottomNav} style={canOpenAgentOffice ? { gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' } : undefined}>
        <Link href="/dashboard" className={isHome ? 'active' : ''}>
          <HomeIcon />
          Home
        </Link>
        <Link href="/dashboard/card" className={isCard ? 'active' : ''}>
          <CardIcon />
          Card
        </Link>
        <Link href="/dashboard/buy" className={isBuy ? 'active' : ''}>
          <BuyIcon />
          Buy
        </Link>
        <Link href="/dashboard/market" className={isAssets ? 'active' : ''}>
          <AssetsIcon />
          Assets
        </Link>
        {canOpenAgentOffice && (
          <Link href="/agent" aria-label="Agent Office">
            <AgentOfficeIcon />
            Agent
          </Link>
        )}
      </nav>

      <DepositPaymentSheet open={depositSheetOpen} onClose={() => setDepositSheetOpen(false)} />
      </div>
    </PinUnlockGate>
  );
}

function ScanIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 7V5a2 2 0 0 1 2-2h2M21 7V5a2 2 0 0 0-2-2h-2M3 17v2a2 2 0 0 0 2 2h2M21 17v2a2 2 0 0 1-2 2h-2M7 3h10M7 21h10M3 12h18" />
    </svg>
  );
}

function SignOutIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor">
      <path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" />
    </svg>
  );
}

function CardIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </svg>
  );
}

function BuyIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v10" />
      <path d="M8 12h8" />
    </svg>
  );
}

function AgentOfficeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="M7 16v-4M12 16V8M17 16v-6" />
    </svg>
  );
}

function AssetsIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
      <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
      <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
    </svg>
  );
}

