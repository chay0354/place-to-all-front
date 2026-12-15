import { createClient } from '@supabase/supabase-js';

/**
 * Recovery is intentionally separate from the normal SSR/PKCE login client.
 * A reset email may be opened in Gmail's browser or on another device.
 * Keep recovery credentials in memory only; never overwrite the wallet session.
 */
export function createRecoveryClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      auth: {
        flowType: 'implicit',
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: 'pta-password-recovery',
      },
    },
  );
}

/** Only a verified recovery link grants access to the password form. */
export async function verifyRecoveryLink(client, search, fragment) {
  const params = new URLSearchParams(search);
  const hash = new URLSearchParams(fragment.replace(/^#/, ''));
  if (params.has('error') || params.has('error_description') || hash.has('error') || hash.has('error_description')) {
    return null;
  }
  // Support a Supabase recovery token hash if the email template uses one.
  const tokenHash = params.get('token_hash');
  if (params.get('type') === 'recovery' && tokenHash) {
    const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
    if (error || !data?.session?.user) return null;
    return data.session.user.id;
  }
  const accessToken = hash.get('access_token');
  const refreshToken = hash.get('refresh_token');
  if (hash.get('type') !== 'recovery' || !accessToken || !refreshToken) return null;
  const { data, error } = await client.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  if (error || !data?.session?.user) return null;
  return data.session.user.id;
}
