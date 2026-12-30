import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { backendUserHeaders } from '@/lib/backend-auth';
import { joinBackendUrl } from '@/lib/api-base';

export const dynamic = 'force-dynamic';
const COOKIE = '__Host-pta-trusted-browser';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const response = (body,status=200) => NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

/** Only the same-origin server relays the HttpOnly browser secret. */
export async function POST(request) {
  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return response({error:'Invalid request origin'},403);
  }
  try {
    const {action,code,remember} = await request.json();
    if (action !== 'start' && action !== 'verify') return response({error:'Invalid action'},400);
    const supabase = await createClient();
    const {data:{user},error} = await supabase.auth.getUser();
    if (error || !user) return response({error:'Sign in again.',code:'PASSWORD_REQUIRED'},401);
    const headers = await backendUserHeaders(supabase,user.id);
    const payload = action === 'start'
      ? {trustedToken:request.cookies.get(COOKIE)?.value || null}
      : {code,remember:remember === true};
    const res = await fetch(joinBackendUrl('/api/auth/email-mfa/'+action),{
      method:'POST',headers:{...headers,'Content-Type':'application/json'},
      body:JSON.stringify(payload),cache:'no-store'
    });
    const data = await res.json();
    const {trustedToken,...safe} = data;
    const out = response(safe,res.status);
    if (res.ok && safe.verified === true && action === 'verify' && TOKEN.test(trustedToken || '')) {
      out.cookies.set(COOKIE,trustedToken,{httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:30*24*60*60});
    }
    return out;
  } catch {
    return response({error:'Email verification is temporarily unavailable.'},503);
  }
}
