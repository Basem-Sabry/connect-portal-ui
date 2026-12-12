import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';
import { canReplyOf, mapConversation, mapMessage } from '../mappers/gateway.mapper';
import { Conversation, ConversationPriority, ConversationStatus } from '../models/conversation.model';
import { ConversationMessage, MessageAttachment } from '../models/message.model';
import { CableService } from '../realtime/cable.service';
import { ContactsService } from './contacts.service';
import { SettingsService } from './settings.service';
import { WindowStatus, windowExpired, windowStatus } from '../util/time.util';

export type ConversationTab = 'mine' | 'unassigned' | 'assigned' | 'all';
export type StatusFilter = ConversationStatus | 'all';

/**
 * Chatwoot's three cross-cutting conversation filters.
 *
 * These are **not** values of `assignee_type`, which is the natural guess and silently wrong:
 * `ConversationFinder#filter_by_assignee_type` handles only me/unassigned/assigned and lets
 * anything else fall through to the unfiltered set, so asking for `assignee_type=mention`
 * returns every conversation with a 200 and no hint that the filter was ignored. The real
 * parameter is `conversation_type`, handled by `filter_by_conversation_type`.
 */
export type ConversationType = 'mention' | 'participating' | 'unattended';

export interface ConversationFilter {
  tab: ConversationTab;
  status: StatusFilter;
  inboxIds: number[];
  agentId: number;
  query?: string;
  /** Narrows to one of Chatwoot's server-side sets; null means no such narrowing. */
  conversationType?: ConversationType | null;
}

export interface SendResult {
  ok: boolean;
  reason?: 'window_closed';
}

/**
 * Conversations and messages, backed by Chatwoot through the gateway.
 *
 * The public API is unchanged from the mock version — signals plus synchronous accessors — so
 * the inbox screens did not need rewriting. Underneath, the store is filled from the gateway
 * and kept current by the websocket relay.
 *
 * Sends are **optimistic**: the message appears immediately with status `sending`, the real
 * one replaces it when the server answers, and a failure flips it to `failed` rather than
 * removing it, so the agent can retry rather than silently lose what they typed.
 */
@Injectable({ providedIn: 'root' })
export class ConversationsService {
  private readonly http = inject(HttpClient);
  private readonly cable = inject(CableService);
  private readonly contacts = inject(ContactsService);
  private readonly settings = inject(SettingsService);

  private readonly _conversations = signal<Conversation[]>([]);
  private readonly _messages = signal<ConversationMessage[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly conversations = this._conversations.asReadonly();
  readonly messages = this._messages.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly connection = this.cable.state;

  /**
   * Chatwoot's own reply-window verdict per conversation. Preferred over computing it locally
   * because the server knows the channel's real rules; the local check is only a fallback.
   */
  private readonly canReply = new Map<number, boolean>();

  /** Conversations whose thread has been fetched, so opening one twice does not refetch. */
  private readonly threadLoaded = new Set<number>();

  /** Negative ids for optimistic messages, so they cannot collide with real ones. */
  private optimisticId = -1;

  /**
   * Which conversations belong to each of Chatwoot's server-side sets.
   *
   * Only the ids are kept, not whole conversations: membership is the one thing that cannot be
   * worked out locally (mentions and participation live in tables this app never sees), while
   * everything needed to *render* a row is already in `_conversations`. So these act as a mask
   * over the main store rather than a second copy of it.
   *
   * `undefined` for a type means "not fetched yet" and is deliberately distinct from `[]`,
   * which means "fetched, genuinely empty" - without that distinction an empty sidebar badge
   * would be indistinguishable from a request still in flight.
   */
  private readonly _typeIds = signal<Partial<Record<ConversationType, number[]>>>({});
  readonly typeIds = this._typeIds.asReadonly();

  constructor() {
    this.cable.connect();
    this.subscribeToLiveUpdates();
    void this.load();
  }

  async load(force = false): Promise<void> {
    if (this._loading()) return;
    this._loading.set(true);
    this._error.set(null);

    try {
      // `status=all` because this app filters locally; omitting it would default to `open`
      // and silently hide resolved threads from the Resolved tab.
      const res = await firstValueFrom(
        this.http.get<{ data: { payload: unknown[] } }>(`${environment.api}/conversations`, {
          params: { status: 'all', page: 1 },
        }),
      );

      const raw = res?.data?.payload ?? [];
      for (const item of raw) {
        this.rememberCanReply(item);
        const sender = (item as { meta?: { sender?: unknown } })?.meta?.sender;
        if (sender) this.contacts.upsert(sender);
      }
      this._conversations.set(raw.map(mapConversation));
      // The conversation on screen is being read right now, so a count from a payload fetched
      // moments ago must not put its badge back.
      const active = this._activeId();
      if (active !== null) this.applySeen(active);
      if (force) this.threadLoaded.clear();
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
    } finally {
      this._loading.set(false);
    }
  }

  /**
   * Fetches the ids belonging to one of Chatwoot's server-side sets.
   *
   * Any conversation this returns that the main store has not seen is folded in, because the
   * two requests are scoped differently: `load()` takes the first page only, so a mentioned
   * conversation can easily sit beyond it and would otherwise show in the badge count but
   * render as a missing row.
   */
  /**
   * In-flight fetches, one per type.
   *
   * The `typeIds` guard below only helps once a response has landed. Two callers starting
   * within the same tick both see `undefined` and both fetch, so concurrent callers are made
   * to share a single request instead.
   */
  private readonly typeRequests = new Map<ConversationType, Promise<void>>();

  async loadType(type: ConversationType, force = false): Promise<void> {
    if (!force && this._typeIds()[type] !== undefined) return;

    const inFlight = this.typeRequests.get(type);
    if (inFlight) return inFlight;

    const request = this.fetchType(type).finally(() => this.typeRequests.delete(type));
    this.typeRequests.set(type, request);
    return request;
  }

  private async fetchType(type: ConversationType): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ data: { payload: unknown[] } }>(`${environment.api}/conversations`, {
          params: { status: 'all', conversation_type: type, page: 1 },
        }),
      );

      const raw = res?.data?.payload ?? [];
      const mapped = raw.map((item) => {
        this.rememberCanReply(item);
        const sender = (item as { meta?: { sender?: unknown } })?.meta?.sender;
        if (sender) this.contacts.upsert(sender);
        return mapConversation(item);
      });

      this._conversations.update((list) => {
        const byId = new Map(list.map((c) => [c.id, c]));
        for (const c of mapped) if (!byId.has(c.id)) byId.set(c.id, c);
        return [...byId.values()];
      });
      this._typeIds.update((current) => ({ ...current, [type]: mapped.map((c) => c.id) }));
    } catch (err) {
      // A failed set leaves the badge blank rather than claiming zero; the list falls back to
      // showing nothing for that scope, which is honest about not knowing.
      this._error.set(ApiError.from(err).detail);
    }
  }

  /**
   * Opens a conversation with a contact on a chosen inbox, sending the first message.
   *
   * `source_id` comes from `contactable_inboxes` and is what Chatwoot matches the contact to
   * that channel by; `ContactInboxBuilder` creates the link if it does not exist yet.
   *
   * Note what comes back: the created conversation's `id` is its **display id**, which is what
   * the thread route takes. Using the primary key here would 404.
   */
  async startConversation(input: {
    contactId: number;
    inboxId: number;
    sourceId: string;
    content: string;
    /**
     * WhatsApp template metadata, when the first message has to be one.
     *
     * Carried inside `message`, because `ConversationsController#create` hands that object
     * straight to `Messages::MessageBuilder`, which reads `template_params` and stores it on
     * the message. So the conversation and its template message are one request, not two.
     *
     * The rendered text still goes in `content` — Meta fills the placeholders from
     * `processed_params` itself, and `content` is what Chatwoot shows in the thread.
     */
    templateParams?: { name: string; language: string; processed_params: Record<string, string> };
  }): Promise<Conversation> {
    const message: Record<string, unknown> = { content: input.content };
    if (input.templateParams) message['template_params'] = input.templateParams;

    const res = await firstValueFrom(
      this.http.post<Record<string, unknown>>(`${environment.api}/conversations`, {
        contact_id: input.contactId,
        inbox_id: input.inboxId,
        source_id: input.sourceId,
        message,
      }),
    );

    const conversation = mapConversation(res ?? {});
    this._conversations.update((list) =>
      list.some((c) => c.id === conversation.id) ? list : [conversation, ...list],
    );
    // The thread is fetched fresh when opened; drop any cached emptiness for this id.
    this.threadLoaded.delete(conversation.id);
    return conversation;
  }

  // ---------------------------------------------------------------- row actions

  /**
   * Replaces a conversation's labels.
   *
   * Chatwoot's endpoint takes the **whole list**, not a delta: posting one title removes every
   * other label. So the caller sends the full set it wants, and toggling is done by the caller
   * adding to or removing from what is already there.
   */
  async setLabels(conversationId: number, labels: string[]): Promise<boolean> {
    return this.rowAction(conversationId, { labels }, () =>
      firstValueFrom(
        this.http.post<unknown>(`${environment.api}/conversations/${conversationId}/labels`, { labels }),
      ),
    );
  }

  /** Assigns a team, or clears it when `teamId` is null. */
  async assignTeam(conversationId: number, teamId: number | null): Promise<boolean> {
    return this.rowAction(conversationId, { teamId }, () =>
      firstValueFrom(
        this.http.post<unknown>(`${environment.api}/conversations/${conversationId}/assignments`, {
          // 0 is how Chatwoot's AssignmentsController spells "no team"; null would be ignored
          // because the controller branches on `params.key?(:team_id)`.
          team_id: teamId ?? 0,
        }),
      ),
    );
  }

  /** Sets or clears priority. Chatwoot calls this `toggle_priority`, but it is an explicit set. */
  async setPriority(conversationId: number, priority: ConversationPriority | null): Promise<boolean> {
    return this.rowAction(conversationId, { priority }, () =>
      firstValueFrom(
        this.http.post<unknown>(`${environment.api}/conversations/${conversationId}/toggle_priority`, {
          priority,
        }),
      ),
    );
  }

  /** Deletes a conversation outright. Chatwoot removes it and its messages; there is no undo. */
  async deleteConversation(conversationId: number): Promise<boolean> {
    this._error.set(null);
    try {
      await firstValueFrom(
        this.http.delete<unknown>(`${environment.api}/conversations/${conversationId}`),
      );
      this._conversations.update((list) => list.filter((c) => c.id !== conversationId));
      this._messages.update((list) => list.filter((m) => m.conversationId !== conversationId));
      this.threadLoaded.delete(conversationId);
      return true;
    } catch (err) {
      this._error.set(ApiError.from(err).detail);
      return false;
    }
  }

  /**
   * Applies a row change optimistically, rolling it back if the server refuses.
   *
   * These run from a context menu where the conversation may not be on screen, so there is
   * nowhere to show a spinner - the row has to change at once and correct itself if wrong.
   */
  private async rowAction(
    conversationId: number,
    patch: Partial<Conversation>,
    action: () => Promise<unknown>,
  ): Promise<boolean> {
    const before = this._conversations().find((c) => c.id === conversationId);
    this._conversations.update((list) =>
      list.map((c) => (c.id === conversationId ? { ...c, ...patch } : c)),
    );

    this._error.set(null);
    try {
      await action();
      return true;
    } catch (err) {
      if (before) {
        this._conversations.update((list) => list.map((c) => (c.id === conversationId ? before : c)));
      }
      this._error.set(ApiError.from(err).detail);
      return false;
    }
  }

  getConversation(id: number): Conversation | undefined {
    return this._conversations().find((c) => c.id === id);
  }

  /**
   * Messages already held for a conversation. Synchronous by design, so the thread renders
   * immediately; {@link loadThread} fills it in and the signal update re-renders.
   */
  messagesFor(conversationId: number): ConversationMessage[] {
    void this.loadThread(conversationId);
    return this._messages()
      .filter((m) => m.conversationId === conversationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  /** Fetches a thread once. Chatwoot paginates backward with `before=<oldest id>`. */
  async loadThread(conversationId: number, force = false): Promise<void> {
    if (this.threadLoaded.has(conversationId) && !force) return;
    this.threadLoaded.add(conversationId);

    try {
      const res = await firstValueFrom(
        this.http.get<{ payload: unknown[] }>(`${environment.api}/conversations/${conversationId}/messages`),
      );
      const fetched = (res?.payload ?? []).map(mapMessage);
      this._messages.update((list) => {
        const others = list.filter((m) => m.conversationId !== conversationId || m.id < 0);
        return [...others, ...fetched];
      });
    } catch {
      // Allow a retry on the next open rather than leaving the thread permanently empty.
      this.threadLoaded.delete(conversationId);
    }
  }

  filter(options: ConversationFilter): Conversation[] {
    const query = options.query?.trim().toLowerCase();
    return this._conversations()
      .filter((c) => options.inboxIds.includes(c.inboxId))
      .filter((c) => {
        if (options.tab === 'mine') return c.assigneeId === options.agentId;
        if (options.tab === 'unassigned') return c.assigneeId === null;
        if (options.tab === 'assigned') return c.assigneeId !== null;
        return true;
      })
      .filter((c) => {
        const type = options.conversationType;
        if (!type) return true;
        const ids = this._typeIds()[type];
        // Not fetched yet reads as empty rather than unfiltered: showing every conversation
        // under "Mentions" for a moment would be worse than showing none.
        return ids ? ids.includes(c.id) : false;
      })
      .filter((c) => options.status === 'all' || c.status === options.status)
      .filter((c) => {
        if (!query) return true;
        const contact = this.contacts.getById(c.contactId);
        return (
          contact?.name.toLowerCase().includes(query) ||
          c.lastMessagePreview.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  }

  counts(agentId: number, inboxIds: number[]) {
    const visible = this._conversations().filter((c) => inboxIds.includes(c.inboxId));
    return {
      mine: visible.filter((c) => c.assigneeId === agentId && c.status !== 'resolved').length,
      unassigned: visible.filter((c) => c.assigneeId === null && c.status !== 'resolved').length,
      assigned: visible.filter((c) => c.assigneeId !== null && c.status !== 'resolved').length,
      all: visible.filter((c) => c.status !== 'resolved').length,
    };
  }

  /**
   * The conversation currently on screen, or null.
   *
   * The unread badge is "things waiting for you", so a message arriving in the thread the agent
   * is looking at is already read. Without this the badge climbs while you are reading, which
   * is the opposite of what it is for.
   */
  private readonly _activeId = signal<number | null>(null);
  readonly activeId = this._activeId.asReadonly();

  setActive(conversationId: number | null): void {
    this._activeId.set(conversationId);
  }

  /**
   * Marks a conversation read, locally and in Chatwoot.
   *
   * The zero is applied **twice** on purpose. Opening a conversation straight from a page load
   * races the list fetch: the local zero lands on a store that is still empty, then `load()`
   * resolves with a payload read before Chatwoot registered the view and puts the badge back.
   * Re-applying once the POST has returned settles it whichever way the two requests interleave.
   */
  markSeen(conversationId: number): void {
    this.applySeen(conversationId);

    void firstValueFrom(
      this.http.post<void>(`${environment.api}/conversations/${conversationId}/update_last_seen`, {}),
    )
      .then(() => this.applySeen(conversationId))
      .catch(() => undefined);
  }

  private applySeen(conversationId: number): void {
    this._conversations.update((list) =>
      list.map((c) => (c.id === conversationId && c.unreadCount !== 0 ? { ...c, unreadCount: 0 } : c)),
    );
  }

/**
   * When the customer last wrote, which is what the 24-hour window counts from.
   *
   * Decision D1(a): derived here from the thread's own messages rather than added to the
   * gateway's conversation payload. The newest `incoming` message *is* the anchor, and the
   * thread already holds it, so no backend owns a computed field and no webhook has to
   * invalidate a cache. The cost is that a conversation whose thread has not been opened has
   * no anchor, and the list can therefore show open or closed but never a countdown — which
   * is what the design draws anyway: the timer lives in the thread.
   *
   * Reads the message signal directly rather than through {@link messagesFor}, which kicks off
   * a fetch as a side effect; a computed that triggers a load every time it recomputes is a
   * loop waiting to happen.
   */
  lastInboundAtFor(conversationId: number): string | null {
    let newest: number | null = null;
    let newestIso: string | null = null;
    for (const message of this._messages()) {
      if (message.conversationId !== conversationId || message.direction !== 'incoming') continue;
      const at = new Date(message.createdAt).getTime();
      if (Number.isNaN(at)) continue;
      if (newest === null || at > newest) { newest = at; newestIso = message.createdAt; }
    }
    // bumpPreview records it when an inbound message arrives for a thread nobody has opened.
    return newestIso ?? this.getConversation(conversationId)?.waLastInboundAt ?? null;
  }

  /**
   * The reply window, as both a state and a number.
   *
   * `can_reply` decides the state wherever the server has expressed one (D2). Where it has
   * not — a conversation seen only through the list, or a socket frame that carried no
   * can_reply — the clock is all there is, and an expired anchor counts as closed.
   */
  windowStateFor(conversationId: number, now = Date.now()): WindowStatus {
    const anchor = this.lastInboundAtFor(conversationId);
    const fromServer = this.canReply.get(conversationId);
    return windowStatus(anchor, fromServer ?? !windowExpired(anchor, now), now);
  }

  /** Whether a free-form reply is allowed. Never enables a send the provider would reject. */
  windowOpenFor(conversationId: number): boolean {
    return this.windowStateFor(conversationId).state !== 'closed';
  }

  sendText(conversationId: number, content: string, authorAgentId: number): SendResult {
    if (!this.windowOpenFor(conversationId)) {
      return { ok: false, reason: 'window_closed' };
    }
    const optimistic = this.pushOptimistic(conversationId, content, 'outgoing', false, authorAgentId);
    this.touch(conversationId, content);
    void this.postMessage(conversationId, content, false, optimistic.id);
    return { ok: true };
  }

  /**
   * Attachments must be sent as multipart; Chatwoot rejects base64 in a JSON body.
   *
   * This app models an attachment as an already-uploaded URL rather than a File, so there is
   * nothing to upload here — the caption is sent and the attachment is shown locally. Wiring
   * real uploads needs the picker to hand over the File itself.
   */
  sendAttachment(
    conversationId: number,
    attachment: MessageAttachment,
    caption: string,
    authorAgentId: number,
    file?: File,
  ): SendResult {
    if (!this.windowOpenFor(conversationId)) {
      return { ok: false, reason: 'window_closed' };
    }
    const optimistic = this.pushOptimistic(
      conversationId,
      caption,
      'outgoing',
      false,
      authorAgentId,
      attachment,
    );
    this.touch(conversationId, caption || attachment.filename);
    void this.postAttachment(conversationId, caption, file, optimistic.id);
    return { ok: true };
  }

  /** A private note is never delivered to the customer, so the reply window does not apply. */
  sendNote(conversationId: number, content: string, authorAgentId: number): void {
    const optimistic = this.pushOptimistic(conversationId, content, 'outgoing', true, authorAgentId);
    this.touch(conversationId, `Private note: ${content}`);
    void this.postMessage(conversationId, content, true, optimistic.id);
  }

  /**
   * Sends an approved WhatsApp template.
   *
   * This is NOT an ordinary message with the body pasted in. Chatwoot routes on
   * `template_params`: `Whatsapp::SendOnWhatsappService#perform_reply` checks for it FIRST and
   * calls `send_template`, which posts `type: 'template'` to Meta. Without it the message takes
   * the session path and Meta rejects it once the 24-hour window has closed — which is exactly
   * when a template is needed.
   *
   * `processed_params` uses the positional form (`{"1": "...", "2": "..."}`); Chatwoot's
   * TemplateParameterConverterService normalises it to the enhanced structure server-side.
   *
   * `content` is still sent so the agent sees the rendered text in the thread; Meta renders the
   * template from its own stored copy, not from this string.
   */
  sendTemplate(
    conversationId: number,
    renderedBody: string,
    templateName: string,
    authorAgentName: string,
    authorAgentId: number,
    template?: { name: string; language: string },
    variables: readonly string[] = [],
  ): void {
    const optimistic = this.pushOptimistic(
      conversationId,
      renderedBody,
      'template',
      false,
      authorAgentId,
      undefined,
      `Sent by ${authorAgentName} · ${templateName} template`,
    );
    this.touch(conversationId, renderedBody);
    void this.postTemplate(conversationId, renderedBody, template, variables, optimistic.id);
  }

  resend(failedMessageId: number, authorAgentId: number): SendResult {
    const failed = this._messages().find((m) => m.id === failedMessageId);
    if (!failed) return { ok: false };

    // Drop the failed copy so the retry does not leave two bubbles behind.
    this._messages.update((list) => list.filter((m) => m.id !== failedMessageId));
    return this.sendText(failed.conversationId, failed.content, authorAgentId);
  }

  assign(conversationId: number, agentId: number | null, actorName: string, newAssigneeName: string | null): void {
    this._conversations.update((list) =>
      list.map((c) => (c.id === conversationId ? { ...c, assigneeId: agentId } : c)),
    );

    void firstValueFrom(
      this.http.post<unknown>(`${environment.api}/conversations/${conversationId}/assignments`, {
        assignee_id: agentId,
      }),
    ).catch((err) => {
      this._error.set(`Could not assign: ${ApiError.from(err).detail}`);
      void this.load(true);
    });

    // Chatwoot writes its own activity message, which arrives over the socket. This local one
    // keeps the thread responsive in the meantime and is replaced when the real one lands.
    const label =
      agentId === null
        ? `${actorName} unassigned this conversation`
        : `${actorName} assigned this conversation to ${newAssigneeName}`;
    this.pushOptimistic(conversationId, label, 'activity', false, null);
  }

  setStatus(
    conversationId: number,
    status: ConversationStatus,
    actorName: string,
    snoozedUntil: string | null = null,
  ): void {
    this._conversations.update((list) =>
      list.map((c) => (c.id === conversationId ? { ...c, status, snoozedUntil } : c)),
    );

    const body: Record<string, unknown> = { status };
    // Chatwoot expects a unix timestamp for snooze, not an ISO string.
    if (snoozedUntil) body['snoozed_until'] = Math.floor(new Date(snoozedUntil).getTime() / 1000);

    void firstValueFrom(
      // Status is a dedicated POST route, not a field on PATCH.
      this.http.post<unknown>(`${environment.api}/conversations/${conversationId}/toggle_status`, body),
    ).catch((err) => {
      this._error.set(`Could not change status: ${ApiError.from(err).detail}`);
      void this.load(true);
    });

    const verb =
      status === 'resolved' ? 'resolved' : status === 'open' ? 'reopened' : status === 'snoozed' ? 'snoozed' : 'marked pending on';
    this.pushOptimistic(conversationId, `${actorName} ${verb} this conversation`, 'activity', false, null);
  }

  /**
   * Demo controls from the mock build. They injected fake inbound traffic, which cannot be done
   * against a real Chatwoot — a customer message has to come from the channel. They are kept so
   * the existing demo buttons still compile, but they do nothing.
   *
   * To see live inbound traffic, send a message to the connected WhatsApp number, or post one
   * into an API inbox; it arrives over the websocket relay.
   */
  simulateFollowUp(): Conversation | null {
    return null;
  }

  simulateNewConversation(): Conversation | null {
    return null;
  }

  // ---- internals ----------------------------------------------------------------------------

  private async postMessage(
    conversationId: number,
    content: string,
    isPrivate: boolean,
    optimisticId: number,
  ): Promise<void> {
    try {
      const created = await firstValueFrom(
        this.http.post<unknown>(`${environment.api}/conversations/${conversationId}/messages`, {
          content,
          message_type: 'outgoing',
          private: isPrivate,
        }),
      );
      // Replace the optimistic copy with the server's, which carries the real id and status.
      const real = mapMessage(created);
      this._messages.update((list) => list.map((m) => (m.id === optimisticId ? real : m)));
    } catch (err) {
      // Keep the message visible and mark it failed, so the agent can retry rather than lose it.
      const reason = ApiError.from(err).detail;
      this._messages.update((list) =>
        list.map((m) => (m.id === optimisticId ? { ...m, status: 'failed', failedReason: reason } : m)),
      );
    }
  }

  /**
   * Posts a template message.
   *
   * Falls back to a plain message when no template metadata is supplied, so the agent's text is
   * never lost — but that fallback will be rejected by Meta outside the 24-hour window, which
   * is the whole reason templates exist.
   */
  private async postTemplate(
    conversationId: number,
    renderedBody: string,
    template: { name: string; language: string } | undefined,
    variables: readonly string[],
    optimisticId: number,
  ): Promise<void> {
    if (!template?.name) {
      await this.postMessage(conversationId, renderedBody, false, optimisticId);
      return;
    }

    // Positional map, 1-indexed, matching the {{1}} {{2}} placeholders in the template body.
    const processed: Record<string, string> = {};
    variables.forEach((value, index) => {
      processed[String(index + 1)] = value ?? '';
    });

    try {
      const created = await firstValueFrom(
        this.http.post<unknown>(`${environment.api}/conversations/${conversationId}/messages`, {
          content: renderedBody,
          message_type: 'outgoing',
          private: false,
          template_params: {
            name: template.name,
            // Chatwoot matches the stored template on name AND language, case-insensitively.
            language: template.language,
            processed_params: processed,
          },
        }),
      );
      const real = mapMessage(created);
      this._messages.update((list) => list.map((m) => (m.id === optimisticId ? real : m)));
    } catch (err) {
      const reason = ApiError.from(err).detail;
      this._messages.update((list) =>
        list.map((m) => (m.id === optimisticId ? { ...m, status: 'failed', failedReason: reason } : m)),
      );
    }
  }

  /**
   * Posts a message with a file attached.
   *
   * Chatwoot requires **multipart** here and rejects base64 in a JSON body. No Content-Type
   * header is set on purpose: the browser must generate the multipart boundary itself, and
   * setting it by hand produces a body Chatwoot cannot parse.
   */
  private async postAttachment(
    conversationId: number,
    caption: string,
    file: File | undefined,
    optimisticId: number,
  ): Promise<void> {
    if (!file) {
      // Nothing to upload — send the caption on its own rather than implying a file arrived.
      await this.postMessage(conversationId, caption, false, optimisticId);
      return;
    }

    const form = new FormData();
    form.append('content', caption);
    form.append('message_type', 'outgoing');
    form.append('private', 'false');
    form.append('attachments[]', file, file.name);

    try {
      const created = await firstValueFrom(
        this.http.post<unknown>(`${environment.api}/conversations/${conversationId}/messages`, form),
      );
      const real = mapMessage(created);
      this._messages.update((list) => list.map((m) => (m.id === optimisticId ? real : m)));
    } catch (err) {
      const reason = ApiError.from(err).detail;
      this._messages.update((list) =>
        list.map((m) => (m.id === optimisticId ? { ...m, status: 'failed', failedReason: reason } : m)),
      );
    }
  }

  private pushOptimistic(
    conversationId: number,
    content: string,
    direction: ConversationMessage['direction'],
    isPrivate: boolean,
    senderAgentId: number | null,
    attachment?: MessageAttachment,
    senderLabel?: string,
  ): ConversationMessage {
    const message: ConversationMessage = {
      id: this.optimisticId--,
      conversationId,
      direction,
      content,
      private: isPrivate,
      attachment,
      status: direction === 'activity' || isPrivate ? 'sent' : 'sending',
      senderAgentId,
      senderLabel,
      createdAt: new Date().toISOString(),
    };
    this._messages.update((list) => [...list, message]);
    return message;
  }

  private touch(conversationId: number, preview: string): void {
    const now = new Date().toISOString();
    this._conversations.update((list) =>
      list.map((c) => (c.id === conversationId ? { ...c, lastMessageAt: now, lastMessagePreview: preview } : c)),
    );
  }

  private rememberCanReply(raw: unknown): void {
    const record = raw as { id?: number };
    if (record?.id != null) this.canReply.set(Number(record.id), canReplyOf(raw));
  }

  /**
   * Live updates from the relay.
   *
   * Only Chatwoot's own `message.created` / `conversation.*` events are handled. The gateway
   * also re-broadcasts the same events from its webhook receiver under a `gateway.` prefix;
   * acting on both would double-apply every change.
   */
  private subscribeToLiveUpdates(): void {
    this.cable.on<Record<string, unknown>>('message.created').subscribe((raw) => {
      const message = mapMessage(raw);
      if (!message.id || !message.conversationId) return;
      this.upsertMessage(message);
      this.bumpPreview(message);
    });

    this.cable.on<Record<string, unknown>>('message.updated').subscribe((raw) => {
      const message = mapMessage(raw);
      if (message.id) this.upsertMessage(message);
    });

    for (const event of ['conversation.created', 'conversation.updated', 'conversation.status_changed', 'assignee.changed']) {
      this.cable.on<Record<string, unknown>>(event).subscribe((raw) => {
        this.rememberCanReply(raw);
        const sender = (raw as { meta?: { sender?: unknown } })?.meta?.sender;
        if (sender) this.contacts.upsert(sender);

        const incoming = mapConversation(raw);
        if (!incoming.id) return;

        this._conversations.update((list) => {
          const index = list.findIndex((c) => c.id === incoming.id);
          if (index === -1) return [incoming, ...list];
          const next = [...list];
          // Preserve the local preview when the event carries none, so the row does not blank.
          next[index] = {
            ...incoming,
            lastMessagePreview: incoming.lastMessagePreview || list[index].lastMessagePreview,
          };
          return next;
        });
      });
    }
  }

  /** Inserts or replaces a message, matching the server copy to any optimistic one. */
  private upsertMessage(message: ConversationMessage): void {
    this._messages.update((list) => {
      const byId = list.findIndex((m) => m.id === message.id);
      if (byId !== -1) {
        const next = [...list];
        next[byId] = message;
        return next;
      }

      // An optimistic copy of the same outgoing text is the one the server just confirmed.
      const optimistic = list.findIndex(
        (m) =>
          m.id < 0 &&
          m.conversationId === message.conversationId &&
          m.direction === message.direction &&
          m.content === message.content,
      );
      if (optimistic !== -1) {
        const next = [...list];
        next[optimistic] = message;
        return next;
      }

      return [...list, message];
    });
  }

  private bumpPreview(message: ConversationMessage): void {
    // A message landing in the thread the agent has open counts as read on arrival.
    const isBeingRead = message.conversationId === this._activeId();
    const countsAsUnread = message.direction === 'incoming' && !isBeingRead;

    this._conversations.update((list) =>
      list.map((c) =>
        c.id === message.conversationId
          ? {
              ...c,
              lastMessageAt: message.createdAt,
              lastMessagePreview: message.content || c.lastMessagePreview,
              // An inbound message reopens the channel's reply window.
              waLastInboundAt: message.direction === 'incoming' ? message.createdAt : c.waLastInboundAt,
              unreadCount: countsAsUnread ? c.unreadCount + 1 : c.unreadCount,
            }
          : c,
      ),
    );

    if (message.direction === 'incoming') {
      this.canReply.set(message.conversationId, true);
      // Tell Chatwoot too, or the count comes back on the next reload even though it was read.
      if (isBeingRead) this.markSeen(message.conversationId);
    }
  }
}
