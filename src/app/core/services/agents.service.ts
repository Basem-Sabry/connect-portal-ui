import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';
import { mapAgent } from '../mappers/gateway.mapper';
import { Agent, AgentPresence, AgentRole } from '../models/agent.model';

export interface NewAgentInput {
  name: string;
  email: string;
  role: AgentRole;
  inboxIds: number[];
}

/**
 * Creating an agent who can sign in immediately, with no email round-trip.
 *
 * The password is the admin's choice and is sent once, over the session, to the gateway. It is
 * never stored here and never logged: the gateway scrubs it before the action reaches the audit
 * trail.
 */
export interface PreconfirmedAgentInput extends NewAgentInput {
  password: string;
}

export interface PreconfirmedAgentResult {
  id: number;
  name: string;
  email: string;
  role: string;
  confirmed: boolean;
  invitationSent: boolean;
  /** The email already belonged to someone; the password typed was NOT applied. */
  matchedExistingUser: boolean;
  notice?: string;
}

export interface ProvisioningStep {
  label: string;
  done: boolean;
}

/**
 * Agents, backed by Chatwoot through the gateway.
 *
 * The public API is unchanged from the mock version — a signal of agents plus synchronous
 * accessors — so the admin screens did not need rewriting. Only the data source moved.
 */
@Injectable({ providedIn: 'root' })
export class AgentsService {
  private readonly http = inject(HttpClient);

  private readonly _agents = signal<Agent[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly agents = this._agents.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  private loaded = false;

  constructor() {
    // Loaded here rather than from a component so the existing screens need no changes. This is
    // safe because every screen that injects this service sits behind a guard that has already
    // awaited the session, so the cookie is in place by the time the first request goes out.
    void this.load();
  }

  /** Loads once per session. Safe to call from every screen that needs agents. */
  async load(force = false): Promise<void> {
    if (this.loaded && !force) return;
    this._loading.set(true);
    this._error.set(null);

    try {
      // GET /agents returns a BARE ARRAY, unlike most endpoints which wrap in { payload }.
      const raw = await firstValueFrom(this.http.get<unknown[]>(`${environment.api}/agents`));
      this._agents.set((raw ?? []).map(mapAgent));
      this.loaded = true;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
    } finally {
      this._loading.set(false);
    }
  }

  getById(id: number): Agent | undefined {
    return this._agents().find((a) => a.id === id);
  }

  /**
   * Invites an agent.
   *
   * The step list is kept because the admin UI renders it, and it reports what actually
   * happens: Chatwoot creates the user and emails an invitation. The agent stays `pending`
   * until that invitation is accepted — on a deployment without working SMTP it can never be,
   * which is worth knowing before wondering why.
   */
  async provisionAgent(input: NewAgentInput, onStep?: (step: ProvisioningStep) => void): Promise<Agent> {
    const steps: ProvisioningStep[] = [
      { label: 'Create user in the Backend Service', done: false },
      { label: 'Assign account role', done: false },
      { label: 'Send invitation email', done: false },
    ];

    const created = await firstValueFrom(
      this.http.post<unknown>(`${environment.api}/agents`, {
        name: input.name,
        email: input.email,
        // Chatwoot has only two roles; anything that is not our admin maps to agent.
        role: input.role === 'inbox-admin' ? 'administrator' : 'agent',
      }),
    );

    for (const step of steps) {
      step.done = true;
      onStep?.(step);
    }

    const agent = { ...mapAgent(created), inboxIds: input.inboxIds };
    this._agents.update((list) => [agent, ...list]);

    // Inbox membership is a separate endpoint and is what actually makes an inbox visible
    // to this agent, so it is applied rather than only stored locally.
    if (input.inboxIds.length > 0) {
      await Promise.all(input.inboxIds.map((inboxId) => this.addToInbox(inboxId, agent.id)));
    }

    return agent;
  }

  /**
   * Creates an agent who is already verified, with a password the admin sets.
   *
   * Goes to the gateway's own endpoint rather than Chatwoot's agents API, because Chatwoot has
   * no account-scoped way to do it: AgentBuilder always leaves the user unconfirmed and emails
   * confirmation instructions, so on a deployment without working SMTP the invitation can never
   * be accepted and the agent can never sign in.
   *
   * The step list omits the invitation step, because none is sent.
   */
  async provisionPreconfirmedAgent(
    input: PreconfirmedAgentInput,
    onStep?: (step: ProvisioningStep) => void,
  ): Promise<PreconfirmedAgentResult> {
    const steps: ProvisioningStep[] = [
      { label: 'Create verified user in the Backend Service', done: false },
      { label: 'Assign account role', done: false },
    ];

    const created = await firstValueFrom(
      this.http.post<PreconfirmedAgentResult>(`${environment.api}/agents/provision`, {
        name: input.name,
        email: input.email,
        role: input.role === 'inbox-admin' ? 'administrator' : 'agent',
        password: input.password,
      }),
    );

    for (const step of steps) {
      step.done = true;
      onStep?.(step);
    }

    // The list is refreshed from the server rather than patched locally: this agent came back
    // from a different endpoint with a different shape, and guessing at the mapping is how the
    // row ends up subtly wrong until the next reload.
    await this.load(true);

    if (input.inboxIds.length > 0) {
      await Promise.all(input.inboxIds.map((inboxId) => this.addToInbox(inboxId, created.id)));
    }

    return created;
  }

  async updateAgent(
    id: number,
    patch: Partial<Pick<Agent, 'role' | 'inboxIds' | 'name' | 'email'>>,
  ): Promise<void> {
    // Chatwoot's agent update accepts the role; name and email are not editable there, so they
    // are applied locally only and will not survive a reload.
    if (patch.role) {
      await firstValueFrom(
        this.http.patch<unknown>(`${environment.api}/agents/${id}`, {
          role: patch.role === 'inbox-admin' ? 'administrator' : 'agent',
        }),
      );
    }
    this._agents.update((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  }

  /**
   * Removes the agent from the ACCOUNT. Chatwoot deletes the membership, not the user — the
   * person keeps their login and any other account memberships, so this is closer to
   * "deactivate" than "delete", which is why the method keeps that name.
   */
  async deactivateAgent(id: number): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${environment.api}/agents/${id}`));
    this._agents.update((list) =>
      list.map((a) => (a.id === id ? { ...a, status: 'inactive', presence: 'offline' } : a)),
    );
  }

  /**
   * Chatwoot has no "reactivate": removing an account membership is not reversible through the
   * API, so the agent must be invited again. This re-invites with the role they had.
   */
  async reactivateAgent(id: number): Promise<void> {
    const existing = this.getById(id);
    if (!existing) return;

    const created = await firstValueFrom(
      this.http.post<unknown>(`${environment.api}/agents`, {
        name: existing.name,
        email: existing.email,
        role: existing.role === 'inbox-admin' ? 'administrator' : 'agent',
      }),
    );
    const agent = { ...mapAgent(created), inboxIds: existing.inboxIds };
    this._agents.update((list) => list.map((a) => (a.id === id ? agent : a)));
  }

  /**
   * Presence is reported by Chatwoot over the websocket and cannot be set for another user, so
   * this only updates what is on screen. Live values arrive via `applyPresence`.
   */
  setPresence(id: number, presence: AgentPresence): void {
    this._agents.update((list) => list.map((a) => (a.id === id ? { ...a, presence } : a)));
  }

  /** Applies a presence map from the websocket: `{ userId: status }`, replacing what we had. */
  applyPresence(presence: Record<number, string>): void {
    this._agents.update((list) =>
      list.map((a) => {
        const status = presence[a.id];
        return status ? { ...a, presence: status as AgentPresence } : a;
      }),
    );
  }

  /** Inbox membership is what makes an inbox visible and assignable to an agent. */
  private async addToInbox(inboxId: number, userId: number): Promise<void> {
    try {
      await firstValueFrom(
        this.http.post<unknown>(`${environment.api}/inbox_members`, {
          inbox_id: inboxId,
          user_ids: [userId],
        }),
      );
    } catch {
      // One failed membership should not undo a successful invitation.
    }
  }
}
