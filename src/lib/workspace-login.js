import { agentView } from './agent-access';

export function safeLocalPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u0020]/.test(value)) return '';
  try {
    const url = new URL(value, 'https://local.invalid');
    return url.origin === 'https://local.invalid' ? url.pathname + url.search + url.hash : '';
  } catch { return ''; }
}

// Old bookmarks should enter through the agent sign-in, not through the wallet.
export function legacyAgentView(value) {
  const path = safeLocalPath(value);
  if (!path) return null;
  const url = new URL(path, 'https://local.invalid');
  const pathname = url.pathname.replace(/\/+$/, '');
  if (pathname === '/agent' || pathname === '/agent/login') return agentView(url.searchParams.get('view'));
  if (pathname === '/dashboard/affiliation') return 'overview';
  if (pathname === '/dashboard/account/referral') return 'invites';
  return null;
}
