/** Supabase RLS-backed status; only the server can mark a session verified. */
export async function getEmailMfaStatus(supabase) {
  const { data,error } = await supabase.rpc('email_mfa_status');
  if (error || typeof data?.required !== 'boolean' || typeof data?.verified !== 'boolean') {
    throw new Error('Unable to check email verification. Please try again.');
  }
  return data;
}
export async function needsEmailMfa(supabase) {
  const status = await getEmailMfaStatus(supabase);
  return status.required && !status.verified;
}
export function emailMfaPath(next = '/dashboard') {
  return '/verify-email?next='+encodeURIComponent(next);
}

/** Independently protect route handlers even when middleware does not run. */
export async function getMfaAuthorizedUser(supabase) {
  const result = await supabase.auth.getUser();
  if (result.error || !result.data?.user) return result;
  if (await needsEmailMfa(supabase)) return {data:{user:null},error:new Error('Email verification required')};
  return result;
}
