import { redirect } from 'next/navigation';

// The old operator sign-in URL is retained as a bookmark to the common management login.
export default function AdminLogin({ searchParams }) {
  redirect('/agent/login' + (searchParams?.passwordReset === '1' ? '?passwordReset=1' : ''));
}
