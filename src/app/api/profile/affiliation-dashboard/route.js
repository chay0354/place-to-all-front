import { getMfaAuthorizedUser } from '@/lib/email-mfa';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';
import { proxyBackendGet } from '@/lib/backend-proxy';

/** GET /api/profile/affiliation-dashboard — proxy to backend (agent+ only). */
export async function GET() {
  try {
    let supabase;
    try {
      supabase = await createClient();
    } catch (e) {
      return NextResponse.json(
        { error: 'Auth configuration', message: e?.message || 'Check NEXT_PUBLIC_SUPABASE_* env on Vercel' },
        { status: 500 },
      );
    }
    const {
      data: { user },
    } = await getMfaAuthorizedUser(supabase);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return proxyBackendGet('/api/profile/affiliation-dashboard', user.id, session.access_token);
  } catch (e) {
    return NextResponse.json(
      { error: 'Affiliation dashboard proxy failed', message: e?.message || String(e) },
      { status: 500 },
    );
  }
}

