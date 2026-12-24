import LoginScreen from '../../login/LoginScreen';
import { agentView } from '@/lib/agent-access';

export const metadata = { title: 'Agent sign in | Place to All', robots: { index: false, follow: false } };

export default function AgentLoginPage({ searchParams }) {
  return <LoginScreen mode="agent" view={agentView(searchParams?.view)} passwordReset={searchParams?.passwordReset === '1'} denied={searchParams?.denied === '1'} />;
}
