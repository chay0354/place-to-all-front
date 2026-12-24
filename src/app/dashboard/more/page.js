import { createClient } from '@/lib/supabase/server';
import { getProfileFromSupabaseServer } from '@/lib/profile-server';
import { isAdminOperatorEmail } from '@/lib/admin-config';
import { isAgentRole } from '@/lib/agent-access';
import { ClientRedirect } from '@/components/ClientRedirect';
import { MorePageClient } from './MorePageClient';

export default async function MorePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return <ClientRedirect path="/login" />;

  let isAgentWallet = false;
  let isAdmin = false;
  try {
    const profile = await getProfileFromSupabaseServer(supabase, user.id).catch(() => null);
    const role = profile?.role || 'regular';
    isAgentWallet = isAgentRole(role);
    isAdmin = role === 'admin' || isAdminOperatorEmail(user.email);
  } catch {
    isAgentWallet = false;
    isAdmin = false;
  }

  return <MorePageClient isAgentWallet={isAgentWallet} isAdmin={isAdmin} />;
}
