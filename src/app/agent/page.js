import { redirect } from 'next/navigation';
import { needsEmailMfa,emailMfaPath } from '@/lib/email-mfa';
import { createClient } from '@/lib/supabase/server';
import { isAdminOperatorEmail } from '@/lib/admin-config';
import AgentOffice from './AgentOffice';
import Link from 'next/link';
import { PinUnlockGate } from '@/components/PinUnlockGate';
import { isAgentRole, agentView, agentLoginPath, agentWorkspacePath } from '@/lib/agent-access';

export const dynamic='force-dynamic';
export default async function AgentPage({searchParams}){
  const requestedView=agentView(searchParams?.view);
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)redirect(agentLoginPath(requestedView));
  if(await needsEmailMfa(supabase))redirect(emailMfaPath(agentWorkspacePath(requestedView)));
  if(isAdminOperatorEmail(user.email)&&user.email_confirmed_at)redirect('/admin');
  const {data:profile,error}=await supabase.from('profiles').select('role,display_name,username,security_pin_set_at').eq('id',user.id).maybeSingle();
  if(error) return <main style={{padding:'2rem'}}><h1>Unable to verify access</h1><p>Please reload or sign in again.</p><Link href={agentLoginPath(requestedView)}>Back to sign in</Link></main>;
  if(!isAgentRole(profile?.role))redirect('/agent/login?denied=1');
  return <PinUnlockGate initialUserId={user.id} initialPinSetAt={profile.security_pin_set_at||null}><AgentOffice initialView={agentView(requestedView,profile.role)} userId={user.id} email={user.email||''} role={profile.role} displayName={profile.display_name||profile.username||''}/></PinUnlockGate>;
}

