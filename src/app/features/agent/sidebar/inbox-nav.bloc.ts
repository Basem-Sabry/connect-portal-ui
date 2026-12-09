import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ConversationsService, ConversationType } from '../../../core/services/conversations.service';
import { InboxesService } from '../../../core/services/inboxes.service';
import { SessionService } from '../../../core/services/session.service';
import { WhatsAppInbox } from '../../../core/models/inbox.model';

/**
 * What the sidebar is currently pointing at.
 *
 * Modelled as a discriminated union rather than a handful of independent flags because the
 * options are genuinely exclusive - you are in My Inbox *or* on a channel *or* in one of
 * Chatwoot's cross-cutting sets - and flags would allow states that mean nothing, like a
 * channel selected while Mentions is also active.
 */
export type NavScope =
  | { kind: 'my-inbox' }
  | { kind: 'all' }
  | { kind: 'type'; type: ConversationType }
  | { kind: 'inbox'; inboxId: number };

/** A channel's badge in the sidebar, mapped from Chatwoot's `channel_type`. */
export type ChannelGlyph = 'whatsapp' | 'email' | 'api' | 'web' | 'sms' | 'other';

const CHANNEL_GLYPHS: Record<string, ChannelGlyph> = {
  'Channel::Whatsapp': 'whatsapp',
  'Channel::Email': 'email',
  'Channel::Api': 'api',
  'Channel::WebWidget': 'web',
  'Channel::Sms': 'sms',
  'Channel::TwilioSms': 'sms',
};

export interface ChannelEntry {
  inbox: WhatsAppInbox;
  glyph: ChannelGlyph;
  /** Phone number or address, shown after the name exactly as Chatwoot does. */
  subtitle: string;
  count: number;
}

/**
 * Sidebar navigation state.
 *
 * Root-provided and signal-based so the shell and the sidebar share one source of truth without
 * passing a dozen inputs down; the shell reads {@link filterOptions} to drive its list, and the
 * sidebar reads the counts and the selection.
 */
@Injectable({ providedIn: 'root' })
export class InboxNavBloc {
  private readonly conversations = inject(ConversationsService);
  private readonly inboxesService = inject(InboxesService);
  private readonly session = inject(SessionService);

  readonly scope = signal<NavScope>({ kind: 'my-inbox' });

  /** Both groups start open, matching Chatwoot, so the channels are visible without a click. */
  readonly conversationsOpen = signal(true);
  readonly channelsOpen = signal(true);
  /** Drives the slide-over on phones; ignored from `md` up, where the rail is always present. */
  readonly mobileOpen = signal(false);

  /**
   * The search text. Held here rather than in the shell so the sidebar's box and the list's box
   * are the same field: two inputs that filter the same list but hold different text would be
   * a bug waiting to be reported.
   */
  readonly query = signal('');

  readonly inboxes = this.inboxesService.inboxes;

  constructor() {
    /**
     * The three cross-cutting sets exist only on the server, so their badges cannot be derived
     * from the store. Fetched once up front rather than on first click: a count that appears
     * only after you have already navigated somewhere is no use for deciding where to go.
     *
     * The loads MUST be untracked. `loadType` reads `typeIds` synchronously to decide whether
     * it already has the data, and that read happens inside this effect's reactive context -
     * so without `untracked` the effect subscribes to the very signal each fetch writes, and
     * every response retriggers it. That turned three requests into roughly fifty per page
     * load: a cascade that only stopped once all three types had landed.
     */
    effect(() => {
      if (!this.session.isSignedIn()) return;
      untracked(() => {
        for (const type of ['mention', 'participating', 'unattended'] as const) {
          void this.conversations.loadType(type);
        }
      });
    });
  }

  // ---------------------------------------------------------------- selection

  select(scope: NavScope): void {
    this.scope.set(scope);
    this.mobileOpen.set(false);
  }

  isActive(scope: NavScope): boolean {
    const current = this.scope();
    if (current.kind !== scope.kind) return false;
    if (current.kind === 'type' && scope.kind === 'type') return current.type === scope.type;
    if (current.kind === 'inbox' && scope.kind === 'inbox') return current.inboxId === scope.inboxId;
    return true;
  }

  // ---------------------------------------------------------------- derived view

  /** The heading the conversation list shows, so the pane always names what it is showing. */
  readonly title = computed(() => {
    const scope = this.scope();
    switch (scope.kind) {
      case 'my-inbox': return 'My Inbox';
      case 'all': return 'All Conversations';
      case 'type': return TYPE_LABELS[scope.type];
      case 'inbox': return this.inboxesService.getById(scope.inboxId)?.name ?? 'Channel';
    }
  });

  /** The heading for a non-inbox screen in this shell, used by the phone header. */
  pageTitleForUrl(url: string): string {
    if (url.startsWith('/contacts')) return 'Contacts';
    return this.title();
  }

  /**
   * Whether the list should offer its own Mine/Unassigned/Assigned pills.
   *
   * Hidden in My Inbox, where the scope already *is* "assigned to me" and the pills could only
   * contradict it - picking Unassigned there would produce a guaranteed empty list.
   */
  readonly showAssigneeTabs = computed(() => this.scope().kind !== 'my-inbox');

  /** The inbox ids in play: one channel, or everything the agent can see. */
  readonly inboxIds = computed(() => {
    const scope = this.scope();
    const visible = this.session.currentUser()?.inboxIds ?? [];
    return scope.kind === 'inbox' ? visible.filter((id) => id === scope.inboxId) : visible;
  });

  readonly conversationType = computed<ConversationType | null>(() => {
    const scope = this.scope();
    return scope.kind === 'type' ? scope.type : null;
  });

  // ---------------------------------------------------------------- counts

  /**
   * Counts shown beside each entry.
   *
   * These count conversations with **unread messages**, not open ones. A badge that tallies
   * every open conversation never moves when you read something, which makes it decoration
   * rather than a signal - the whole point is that clearing a thread clears the number.
   *
   * Resolved conversations are excluded as well: a closed thread is not waiting for anyone.
   */
  private readonly unread = computed(() => {
    const visible = this.session.currentUser()?.inboxIds ?? [];
    return this.conversations
      .conversations()
      .filter((c) => visible.includes(c.inboxId) && c.status !== 'resolved' && c.unreadCount > 0);
  });

  readonly myInboxCount = computed(() => {
    const me = this.session.currentUser()?.id;
    return this.unread().filter((c) => c.assigneeId === me).length;
  });

  readonly allCount = computed(() => this.unread().length);

  countForType(type: ConversationType): number {
    const ids = this.conversations.typeIds()[type];
    if (!ids) return 0;
    return this.unread().filter((c) => ids.includes(c.id)).length;
  }

  /** Channels, with the glyph and subtitle the sidebar renders for each. */
  readonly channels = computed<ChannelEntry[]>(() => {
    const unread = this.unread();
    return this.inboxes().map((inbox) => ({
      inbox,
      // channelType is optional on the model - an inbox payload without it still gets a glyph.
      glyph: CHANNEL_GLYPHS[inbox.channelType ?? ''] ?? 'other',
      // WhatsApp and SMS carry a number; an API channel identifies itself by its identifier
      // instead, which is what Chatwoot shows beside the name for those inboxes.
      subtitle: inbox.phoneNumber || inbox.inboxIdentifier || '',
      count: unread.filter((c) => c.inboxId === inbox.id).length,
    }));
  });
}

const TYPE_LABELS: Record<ConversationType, string> = {
  mention: 'Mentions',
  participating: 'Participating',
  unattended: 'Unattended',
};
