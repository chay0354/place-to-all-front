'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** Supabase falls back to the site root when a reset link's path is not allow-listed. */
export function RecoveryRedirect() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === '/reset-password') return;
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const search = window.location.search;
    const recoveryHash = hash.get('type') === 'recovery' && hash.get('access_token') && hash.get('refresh_token');
    const codeOnHome = pathname === '/' && new URLSearchParams(search).get('code');
    if (!recoveryHash && !codeOnHome) return;
    window.location.replace(`/reset-password${search}${window.location.hash}`);
  }, [pathname]);

  return null;
}
