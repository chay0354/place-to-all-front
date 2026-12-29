import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { safeLocalPath } from '@/lib/workspace-login';
import VerifyEmail from './VerifyEmail';

export const dynamic = 'force-dynamic';
export const metadata = {title:'Verify your email | Place to All',robots:{index:false,follow:false}};
export default async function VerifyEmailPage({searchParams}) {
  const dest = safeLocalPath(searchParams?.next);
  // Only the app workspaces and payment return pages are valid destinations.
  const next = /^\/(dashboard|agent|admin|pay)(?:\/|\?|$)/.test(dest) ? dest : '/dashboard';
  const login = /^\/(agent|admin)(?:\/|\?|$)/.test(next) ? '/agent/login' : '/login';
  const supabase = await createClient();
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) redirect(login+'?next='+encodeURIComponent(next));
  return <VerifyEmail next={next} login={login}/>;
}
