import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';
import { mapInbox } from '../mappers/gateway.mapper';
import { WhatsAppInbox } from '../models/inbox.model';
import { SessionService } from './session.service';

export interface NewInboxInput {
  name: string;
  phoneNumber: string;
  enableAutoAssignment: boolean;
  /**
   * Meta Cloud API credentials.
   *
   * Required in practice: `Channel::Whatsapp#validate_provider_config` calls
   * `provider_service.validate_provider_config?`, which makes a live request to Meta's Graph
   * API **during the save**. Without all three the create is rejected outright — there is no
   * "add credentials later" state for a WhatsApp inbox.
   */
  apiKey?: string;
  phoneNumberId?: string;
  businessAccountId?: string;
}

/**
 * Inboxes, backed by Chatwoot through the gateway.
 *
 * The public API matches the mock version so the admin screens are unchanged.
 *
 * Note the list is **permission-scoped** by Chatwoot: an agent receives only the inboxes they
 * are a member of, an administrator receives all. An empty list is therefore a valid outcome,
 * not an error — it usually means "you are not a member of anything" rather than "none exist".
 */
@Injectable({ providedIn: 'root' })
export class InboxesService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);

  private readonly _inboxes = signal<WhatsAppInbox[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly inboxes = this._inboxes.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  private loaded = false;

  constructor() {
    void this.load();
  }

  async load(force = false): Promise<void> {
    if (this.loaded && !force) return;
    this._loading.set(true);
    this._error.set(null);

    try {
      const res = await firstValueFrom(
        this.http.get<{ payload: unknown[] }>(`${environment.api}/inboxes`),
      );
      const inboxes = (res?.payload ?? []).map(mapInbox);
      this._inboxes.set(inboxes);
      // This list is already permission-scoped by Chatwoot, so it IS the user's inbox scope.
      this.session.setVisibleInboxIds(inboxes.map((i) => i.id));
      this.loaded = true;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
    } finally {
      this._loading.set(false);
    }
  }

  getById(id: number): WhatsAppInbox | undefined {
    return this._inboxes().find((i) => i.id === id);
  }

  /**
   * Creates a WhatsApp Cloud API inbox.
   *
   * Chatwoot validates the credentials against Meta **synchronously on save**, so a wrong key
   * or id fails here rather than later — the error is surfaced verbatim rather than swallowed,
   * because an inbox that looks created but cannot send would be worse than a clear rejection.
   */
  async createInbox(input: NewInboxInput): Promise<WhatsAppInbox> {
    const channel: Record<string, unknown> = {
      type: 'whatsapp',
      phone_number: input.phoneNumber,
      provider: 'whatsapp_cloud',
    };

    if (input.apiKey || input.phoneNumberId || input.businessAccountId) {
      channel['provider_config'] = {
        api_key: input.apiKey ?? '',
        phone_number_id: input.phoneNumberId ?? '',
        business_account_id: input.businessAccountId ?? '',
      };
    }

    const created = await firstValueFrom(
      this.http.post<unknown>(`${environment.api}/inboxes`, {
        name: input.name,
        channel,
        enable_auto_assignment: input.enableAutoAssignment,
      }),
    );

    const inbox = mapInbox(created);
    this._inboxes.update((list) => [...list, inbox]);
    return inbox;
  }

  async updateInbox(id: number, patch: Partial<WhatsAppInbox>): Promise<void> {
    const body: Record<string, unknown> = {};
    if (patch.name != null) body['name'] = patch.name;
    if (patch.enableAutoAssignment != null) body['enable_auto_assignment'] = patch.enableAutoAssignment;
    if (patch.csatOnResolve != null) body['csat_survey_enabled'] = patch.csatOnResolve;

    if (Object.keys(body).length > 0) {
      await firstValueFrom(this.http.patch<unknown>(`${environment.api}/inboxes/${id}`, body));
    }
    this._inboxes.update((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }

  /**
   * Deletion is ASYNCHRONOUS in Chatwoot: a 200 means queued, not done. The inbox and its
   * conversations are removed by a background job, so it is dropped from the list immediately
   * rather than waiting for a state the API will not report.
   */
  async deleteInbox(id: number): Promise<void> {
    await firstValueFrom(this.http.delete<unknown>(`${environment.api}/inboxes/${id}`));
    this._inboxes.update((list) => list.filter((i) => i.id !== id));
  }

  /** Agents who may be assigned conversations here — derived from inbox membership. */
  async assignableAgents(inboxId: number): Promise<number[]> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ payload: { id: number }[] }>(`${environment.api}/inboxes/${inboxId}/assignable_agents`),
      );
      return (res?.payload ?? []).map((a) => a.id);
    } catch {
      return [];
    }
  }
}
