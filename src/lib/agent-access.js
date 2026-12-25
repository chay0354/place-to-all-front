// The database remains authoritative for account roles and API access.
const AGENT_ROLES = new Set(['agent', 'super_agent', 'super_super_agent']);
const VIEWS = new Set(['overview', 'network', 'traffic', 'commission', 'team', 'links', 'invites']);

export function isAgentRole(role) {
  return AGENT_ROLES.has(role);
}

export function agentView(value, role) {
  if (!VIEWS.has(value)) return 'overview';
  if (value === 'team' && role === 'agent') return 'overview';
  return value;
}

export function agentWorkspacePath(view = 'overview') {
  const safeView = agentView(view);
  return safeView === 'overview' ? '/agent' : '/agent?view=' + encodeURIComponent(safeView);
}

export function agentLoginPath(view = 'overview') {
  const safeView = agentView(view);
  return safeView === 'overview' ? '/agent/login' : '/agent/login?view=' + encodeURIComponent(safeView);
}
