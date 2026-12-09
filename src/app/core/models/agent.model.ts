export type AgentRole = 'inbox-agent' | 'inbox-supervisor' | 'inbox-admin';
export type AgentProvisionStatus = 'pending' | 'active' | 'inactive';
export type AgentPresence = 'online' | 'busy' | 'offline';

export interface Agent {
  id: number;
  chatwootUserId: number | null;
  name: string;
  email: string;
  role: AgentRole;
  inboxIds: number[];
  status: AgentProvisionStatus;
  presence: AgentPresence;
  avatarColor: string;
  initials: string;
  createdAt: string;
}
