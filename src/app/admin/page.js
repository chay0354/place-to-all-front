import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isAdminOperatorEmail } from '@/lib/admin-config';
import BackOffice from './BackOffice';

export const dynamic='force-dynamic';
export const metadata={title:'Back Office | Place to All',robots:{index:false,follow:false}};
export default async function AdminPage(){
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user || !user.email_confirmed_at || !isAdminOperatorEmail(user.email))redirect(user ? '/agent/login?denied=1' : '/agent/login');
  return <BackOffice email={user.email} userId={user.id}/>;
}

