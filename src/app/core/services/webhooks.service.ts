import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';

export interface Webhook {
  id: number;
  name: string;
  url: string;
  subscriptions: string[];
  /** Chatwoot's HMAC signing secret for this webhook. Never rendered unmasked by default. */
  secret: string;
}

export interface WebhookInput {
  name: string;
  url: string;
  subscriptions: string[];
}

export interface WebhookEventOption {
  value: string;
  label: string;
  /** Why this event will not actually arrive, or null when it fires normally. */
  caveat: string | null;
}

/**
 * The events Chatwoot will accept a subscription for.
 *
 * Taken from `Webhook::ALLOWED_WEBHOOK_EVENTS`; anything outside this list fails validation with
 * a flat "is invalid" that does not say which entry was wrong.
 *
 * Three of them are accepted but never delivered on a standard self-hosted install, which was
 * established by watching the wire earlier in this project rather than by reading docs. They
 * are offered - Chatwoot offers them - but labelled, because subscribing and then waiting for
 * a callback that cannot come is a miserable way to spend an afternoon.
 */
export const WEBHOOK_EVENTS: WebhookEventOption[] = [
  { value: 'conversation_created', label: 'Conversation created', caveat: null },
  { value: 'conversation_updated', label: 'Conversation updated', caveat: null },
  { value: 'conversation_status_changed', label: 'Conversation status changed', caveat: null },
  { value: 'message_created', label: 'Message created', caveat: null },
  { value: 'message_updated', label: 'Message updated', caveat: null },
  { value: 'contact_created', label: 'Contact created', caveat: null },
  { value: 'contact_updated', label: 'Contact updated', caveat: null },
  { value: 'conversation_typing_on', label: 'Typing started', caveat: null },
  { value: 'conversation_typing_off', label: 'Typing stopped', caveat: null },
  { value: 'inbox_created', label: 'Inbox created', caveat: 'Feature-flagged off on this install — never dispatched.' },
  { value: 'inbox_updated', label: 'Inbox updated', caveat: 'Feature-flagged off on this install — never dispatched.' },
  { value: 'webwidget_triggered', label: 'Web widget triggered', caveat: 'The Backend Service never dispatches this event.' },
];

/**
 * Account webhooks.
 *
 * Note the response shape, which is nested twice: `{ payload: { webhooks: [...] } }`. Reading
 * `payload` as the array - the pattern every other list endpoint uses - yields an object, not
 * rows, and fails silently as an empty list.
 *
 * Writes nest under `webhook`, and `subscriptions` must be a non-empty array.
 */
@Injectable({ providedIn: 'root' })
export class WebhooksService {
  private readonly http = inject(HttpClient);

  private readonly _webhooks = signal<Webhook[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly webhooks = this._webhooks.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  async load(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      const res = await firstValueFrom(
        this.http.get<{ payload?: { webhooks?: Record<string, unknown>[] } }>(`${environment.api}/webhooks`),
      );
      this._webhooks.set((res?.payload?.webhooks ?? []).map(toWebhook));
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
    } finally {
      this._loading.set(false);
    }
  }

  async create(input: WebhookInput): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(this.http.post<unknown>(`${environment.api}/webhooks`, { webhook: toBody(input) })),
    );
  }

  async update(id: number, input: WebhookInput): Promise<boolean> {
    return this.write(() =>
      firstValueFrom(this.http.patch<unknown>(`${environment.api}/webhooks/${id}`, { webhook: toBody(input) })),
    );
  }

  async remove(id: number): Promise<boolean> {
    return this.write(() => firstValueFrom(this.http.delete<unknown>(`${environment.api}/webhooks/${id}`)));
  }

  private async write(action: () => Promise<unknown>): Promise<boolean> {
    this._error.set(null);
    try {
      await action();
      await this.load();
      return true;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
      return false;
    }
  }
}

const toWebhook = (raw: Record<string, unknown>): Webhook => ({
  id: Number(raw['id'] ?? 0),
  name: raw['name'] == null ? '' : String(raw['name']),
  url: String(raw['url'] ?? ''),
  subscriptions: Array.isArray(raw['subscriptions']) ? (raw['subscriptions'] as unknown[]).map(String) : [],
  secret: raw['secret'] == null ? '' : String(raw['secret']),
});

const toBody = (input: WebhookInput) => ({
  name: input.name.trim(),
  url: input.url.trim(),
  subscriptions: input.subscriptions,
});
