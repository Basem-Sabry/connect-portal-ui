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
  /**
   * Availability, as the SERVER last reported it — `undefined` when we have not been told.
   *
   * Optional on purpose. Presence is the one field on an agent that this app cannot derive:
   * it lives in Chatwoot's Redis and arrives either in the `/agents` payload or on a
   * `presence.update` broadcast. A required field invited a confident default, and that is
   * what went wrong before: `SessionService` filled in `'online'` for the signed-in user, so
   * the dot in their own sidebar was green no matter what they had chosen.
   */
  presence?: AgentPresence;
  avatarColor: string;
  initials: string;
  createdAt: string;
}
