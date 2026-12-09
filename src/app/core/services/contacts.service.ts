import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';
import { mapContact, mapConversation } from '../mappers/gateway.mapper';
import { Contact } from '../models/contact.model';
import { Conversation } from '../models/conversation.model';

/** Chatwoot's contacts endpoints page at 15; matching it keeps `meta.count` and the pager honest. */
export const CONTACTS_PAGE_SIZE = 15;

export interface ContactPatch {
  name?: string;
  email?: string | null;
  phoneNumber?: string | null;
  identifier?: string | null;
  company?: string;
  city?: string;
  country?: string;
  description?: string;
}

/**
 * Contacts, backed by Chatwoot through the gateway.
 *
 * This serves two callers with different needs, which is why it holds two pieces of state:
 *
 *  - The **inbox** needs a synchronous lookup by id for every conversation row, so `_contacts`
 *    is a merge-only cache that nothing ever truncates.
 *  - The **contacts page** needs one ordered page at a time, so `_pageIds` records which
 *    contacts that page is showing, in server order.
 *
 * Keeping them apart is what lets the page paginate and search without the inbox losing the
 * contacts it depends on - an earlier version replaced the array on every load and blanked
 * the conversation list's avatars whenever the two requests raced.
 */
@Injectable({ providedIn: 'root' })
export class ContactsService {
  private readonly http = inject(HttpClient);

  private readonly _contacts = signal<Contact[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly contacts = this._contacts.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  // ---- Paging state, used by the contacts page only. ----
  private readonly _pageIds = signal<number[]>([]);
  private readonly _page = signal(1);
  private readonly _totalCount = signal(0);
  private readonly _query = signal('');

  readonly page = this._page.asReadonly();
  readonly totalCount = this._totalCount.asReadonly();
  readonly query = this._query.asReadonly();

  /** The current page, in the order Chatwoot returned it. */
  readonly pageContacts = computed(() => {
    const byId = new Map(this._contacts().map((c) => [c.id, c]));
    return this._pageIds()
      .map((id) => byId.get(id))
      .filter((c): c is Contact => c !== undefined);
  });

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this._totalCount() / CONTACTS_PAGE_SIZE)));
  readonly hasPrevious = computed(() => this._page() > 1);
  readonly hasNext = computed(() => this._page() < this.totalPages());

  private loaded = false;

  constructor() {
    void this.load();
  }

  /** First page only; the conversation list folds in anyone else it references. */
  async load(force = false): Promise<void> {
    if (this.loaded && !force) return;
    await this.loadPage(1);
    this.loaded = true;
  }

  /**
   * Fetches one page, or one page of search results when a query is set.
   *
   * Search is deliberately server-side: filtering the local cache would only ever search the
   * contacts already fetched, which on a multi-page account silently misses most of them.
   */
  async loadPage(page: number, query = this._query()): Promise<void> {
    this._loading.set(true);
    this._error.set(null);

    const path = query.trim() ? '/contacts/search' : '/contacts';
    const params: Record<string, string | number> = { page };
    if (query.trim()) params['q'] = query.trim();

    try {
      const res = await firstValueFrom(
        this.http.get<{ payload: unknown[]; meta?: { count?: number } }>(`${environment.api}${path}`, { params }),
      );

      const fetched = (res?.payload ?? []).map(mapContact);
      this.merge(fetched);
      this._pageIds.set(fetched.map((c) => c.id));
      this._page.set(page);
      this._query.set(query);
      // `meta.count` is the size of the whole result set, not of this page.
      this._totalCount.set(res?.meta?.count ?? fetched.length);
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
    } finally {
      this._loading.set(false);
    }
  }

  search(query: string): Promise<void> {
    // Always back to page 1: staying on page 3 of the previous result set would show an empty
    // page whenever the new query returns fewer results.
    return this.loadPage(1, query);
  }

  getById(id: number): Contact | undefined {
    return this._contacts().find((c) => c.id === id);
  }

  /** Refetches one contact in full. List payloads are complete, but a contact folded in from a
   *  conversation is not, so the detail panel asks rather than renders half a record. */
  async loadOne(id: number): Promise<Contact | undefined> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ payload: unknown }>(`${environment.api}/contacts/${id}`),
      );
      const contact = mapContact(res?.payload ?? res);
      if (!contact.id) return undefined;
      this.merge([contact]);
      return contact;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
      return undefined;
    }
  }

  /**
   * The inboxes this contact can actually be reached on, with the id each channel knows them by.
   *
   * Not simply "every inbox": Chatwoot only offers a channel it can address this person on, and
   * the `source_id` it returns is what the conversation must be created against. Picking an
   * inbox from the full list and inventing a source id would fail, or worse, start a thread that
   * can never deliver.
   */
  async contactableInboxes(id: number): Promise<{ inboxId: number; inboxName: string; channelType: string; sourceId: string }[]> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ payload: unknown[] }>(`${environment.api}/contacts/${id}/contactable_inboxes`),
      );
      return (res?.payload ?? []).map((raw) => {
        const d = (raw ?? {}) as Record<string, unknown>;
        const inbox = (d['inbox'] ?? {}) as Record<string, unknown>;
        return {
          inboxId: Number(inbox['id'] ?? 0),
          inboxName: String(inbox['name'] ?? ''),
          channelType: String(inbox['channel_type'] ?? ''),
          sourceId: String(d['source_id'] ?? ''),
        };
      }).filter((entry) => entry.inboxId > 0);
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
      return [];
    }
  }

  /** Every conversation this contact has had, across all channels. */
  async conversationsFor(id: number): Promise<Conversation[]> {
    const res = await firstValueFrom(
      this.http.get<{ payload: unknown[] }>(`${environment.api}/contacts/${id}/conversations`),
    );
    return (res?.payload ?? []).map(mapConversation);
  }

  /**
   * Folds in a contact seen on a conversation or message payload.
   *
   * These payloads are *nearly* complete - `meta.sender` carries the name, email, phone and both
   * attribute bags - but they omit `contact_inboxes`, `last_activity_at` and `created_at`.
   * Replacing outright would therefore blank those three on any contact the contacts page had
   * already loaded in full, so what the payload does not carry is kept from what we hold.
   */
  upsert(raw: unknown): Contact | null {
    const incoming = mapContact(raw);
    if (!incoming.id) return null;

    const existing = this.getById(incoming.id);
    const contact: Contact = existing
      ? {
          ...incoming,
          contactInboxes: incoming.contactInboxes.length ? incoming.contactInboxes : existing.contactInboxes,
          lastActivityAt: incoming.lastActivityAt || existing.lastActivityAt,
          createdAt: incoming.createdAt || existing.createdAt,
        }
      : incoming;

    this.merge([contact]);
    return contact;
  }

  /**
   * Creates a contact in Chatwoot.
   *
   * `identifier` is the caller's own stable id for this person and is one of the three fields
   * Chatwoot deduplicates on, alongside email and phone number. A phone number must be E.164
   * or Chatwoot rejects it.
   */
  async createContact(name: string, identifier: string, phoneNumber: string | null): Promise<Contact> {
    const body: Record<string, unknown> = { name };
    if (identifier) body['identifier'] = identifier;
    if (phoneNumber) body['phone_number'] = phoneNumber;

    const res = await firstValueFrom(
      this.http.post<{ payload: { contact: unknown } }>(`${environment.api}/contacts`, body),
    );

    const contact = mapContact(res?.payload?.contact ?? res);
    this.merge([contact]);
    // Put it at the top of the current page so the row the user just created is visible.
    this._pageIds.update((ids) => (ids.includes(contact.id) ? ids : [contact.id, ...ids]));
    this._totalCount.update((n) => n + 1);
    return contact;
  }

  /**
   * Updates a contact.
   *
   * The named profile fields live inside `additional_attributes`, and Chatwoot **replaces** that
   * bag rather than merging into it. Sending only the changed key would wipe everything else in
   * there - `social_profiles`, `country_code`, and the avatar sync bookkeeping - so the whole
   * bag as last seen is resent with the edits laid over it.
   */
  async update(id: number, patch: ContactPatch): Promise<Contact> {
    const current = this.getById(id);
    const body: Record<string, unknown> = {};

    if (patch.name !== undefined) body['name'] = patch.name;
    if (patch.email !== undefined) body['email'] = patch.email || null;
    if (patch.phoneNumber !== undefined) body['phone_number'] = patch.phoneNumber || null;
    if (patch.identifier !== undefined) body['identifier'] = patch.identifier || null;

    const touchesProfile =
      patch.company !== undefined ||
      patch.city !== undefined ||
      patch.country !== undefined ||
      patch.description !== undefined;

    if (touchesProfile) {
      body['additional_attributes'] = {
        ...(current?.additionalAttributes ?? {}),
        company_name: patch.company ?? current?.company ?? '',
        city: patch.city ?? current?.city ?? '',
        country: patch.country ?? current?.country ?? '',
        description: patch.description ?? current?.description ?? '',
      };
    }

    const res = await firstValueFrom(
      this.http.patch<{ payload: unknown }>(`${environment.api}/contacts/${id}`, body),
    );

    const contact = mapContact(res?.payload ?? res);
    this.merge([contact]);
    return contact;
  }

  /** Merge, never replace: see the class comment. */
  private merge(incoming: Contact[]): void {
    if (incoming.length === 0) return;
    this._contacts.update((existing) => {
      const byId = new Map(existing.map((c) => [c.id, c]));
      for (const contact of incoming) byId.set(contact.id, contact);
      return [...byId.values()];
    });
  }
}
