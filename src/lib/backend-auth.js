import { createClient } from '@/lib/supabase/server';

/** Call only after getUser() established the user. Backend independently verifies JWT. */
export async function backendUserHeaders(supabase, userId, accessToken) {
  let token = accessToken;
  if (!token) {
    const client = supabase || await createClient();
    const { data: { session }, error } = await client.auth.getSession();
    if (error || !session?.access_token || session.user?.id !== userId) {
      const e = new Error('Session expired. Please sign in again.');
      e.status = 401;
      throw e;
    }
    token = session.access_token;
  }
  return { 'X-User-Id': userId, Authorization: `Bearer ${token}` };
}
