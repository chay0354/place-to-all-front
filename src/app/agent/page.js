import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isAdminOperatorEmail } from '@/lib/admin-config';
import AgentOffice from './AgentOffice';
import Link from 'next/link';
import { PinUnlockGate } from '@/components/PinUnlockGate';

export const dynamic='force-dynamic';
const ROLES=new Set(['agent','super_agent','super_super_agent']);
export default async function AgentPage(){
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)redirect('/login?next=%2Fagent');
  if(isAdminOperatorEmail(user.email)&&user.email_confirmed_at)redirect('/admin');
  const {data:profile,error}=await supabase.from('profiles').select('role,display_name,username,security_pin_set_at').eq('id',user.id).maybeSingle();
  if(error) return <main style={{padding:'2rem'}}><h1>Unable to verify access</h1><p>Please reload or sign in again.</p><Link href="/dashboard">Back to wallet</Link></main>;
  if(!ROLES.has(profile?.role))return <main style={{padding:'2rem'}}><h1>Agent access only</h1><p>This workspace is only available to approved agent accounts.</p><Link href="/dashboard">Back to wallet</Link></main>;
  return <PinUnlockGate initialUserId={user.id} initialPinSetAt={profile.security_pin_set_at||null}><AgentOffice userId={user.id} email={user.email||''} role={profile.role} displayName={profile.display_name||profile.username||''}/></PinUnlockGate>;
}
