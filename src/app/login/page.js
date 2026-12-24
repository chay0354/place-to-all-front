import { redirect } from 'next/navigation';
import LoginScreen from './LoginScreen';
import { agentLoginPath } from '@/lib/agent-access';
import { legacyAgentView, safeLocalPath } from '@/lib/workspace-login';

export default function LoginPage({ searchParams }) {
  const nextPath = safeLocalPath(searchParams?.next);
  const legacyView = legacyAgentView(nextPath);
  if (legacyView !== null) {
    const href = agentLoginPath(legacyView);
    redirect(href + (searchParams?.passwordReset === '1' ? (href.includes('?') ? '&' : '?') + 'passwordReset=1' : ''));
  }
  return <LoginScreen mode="wallet" nextPath={nextPath} passwordReset={searchParams?.passwordReset === '1'} />;
}
