import { redirect } from 'next/navigation';

// Old bookmarks and recovery links use the same authenticated entry point.
export default function LegacyAgentLogin() {
  redirect('/agent');
}
