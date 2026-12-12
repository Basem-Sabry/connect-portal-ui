import { Component, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { SessionService } from '../../../core/services/session.service';
import { AgentsService } from '../../../core/services/agents.service';
import { InboxesService } from '../../../core/services/inboxes.service';
import { ConversationsService, ConversationTab, StatusFilter } from '../../../core/services/conversations.service';
import { ContactsService } from '../../../core/services/contacts.service';
import { Avatar } from '../../../shared/ui/avatar/avatar';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { AgentSidebar } from '../sidebar/agent-sidebar';
import { ChannelIcon } from '../../../shared/ui/channel-icon/channel-icon';
import { ConversationContextMenu } from '../components/conversation-context-menu/conversation-context-menu';
import { Modal } from '../../../shared/ui/modal/modal';
import { Conversation } from '../../../core/models/conversation.model';
import { InboxNavBloc } from '../sidebar/inbox-nav.bloc';
import { relativeTime } from '../../../core/util/time.util';
import { PriorityBadge } from '../../../shared/ui/priority-badge/priority-badge';
import { Icon } from '../../../shared/ui/icon/icon';
import { DensityService } from '../../../core/services/density.service';

@Component({
  selector: 'app-agent-shell',
  imports: [RouterOutlet, Avatar, StatusBadge, EmptyState, AgentSidebar, ChannelIcon, ConversationContextMenu, Modal, PriorityBadge, Icon],
  templateUrl: './agent-shell.html',
})
export class AgentShell {
  protected readonly session = inject(SessionService);
  protected readonly agentsService = inject(AgentsService);
  private readonly inboxesService = inject(InboxesService);
  protected readonly conversations = inject(ConversationsService);
  protected readonly contacts = inject(ContactsService);
  /** The sidebar owns the scope; this shell only renders the list that scope implies. */
  protected readonly nav = inject(InboxNavBloc);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  protected readonly density = inject(DensityService);

  protected readonly agent = computed(() => this.session.currentUser()!);

  protected readonly tab = signal<ConversationTab>('all');
  protected readonly status = signal<StatusFilter>('all');
  protected readonly selectedConversationId = signal<number | null>(null);
  protected readonly listOpen = signal(true);
  protected readonly filtersOpen = signal(false);

  /** The row the context menu is open on, with the pointer position it was opened at. */
  protected readonly contextMenu = signal<{ conversation: Conversation; x: number; y: number } | null>(null);
  protected readonly confirmingDelete = signal<Conversation | null>(null);
  protected readonly deleting = signal(false);

  /**
   * Switching density changes every row height at once, so the list under the scrollbar is
   * not the list that was there a moment ago: at 900px the selected conversation can move
   * several hundred pixels and leave the viewport entirely. Reading the preference back out
   * is not enough — the fix has to run after the rows have been laid out at the new height,
   * which is what afterNextRender gives.  scrolls only as far as it has to, so a row
   * already on screen does not move at all.
   */
  /**
   * The selected row used to be a red-tinted strip with a bar down its left edge. A one-sided
   * bar on a rounded box reads as a warning rail rather than a selection, and the tint put a
   * brand fill on a state the agent set themselves by clicking. It is a lifted card instead:
   * the raised surface, a full border and a soft shadow, which is the same thing the rest of
   * the product means by "this one".
   *
   * Every row carries the border, transparent when unselected, so selecting one does not shift
   * the text inside it by a pixel.
   */
  protected rowClasses(conversationId: number): string {
    return [
      this.density.density() === 'compact' ? 'h-13' : 'h-18',
      this.selectedConversationId() === conversationId
        ? 'border-line-strong bg-panel-raised shadow-sm'
        : 'border-transparent hover:bg-panel/70',
    ].join(' ');
  }

  toggleDensity(): void {
    this.density.toggle();
    const id = this.selectedConversationId();
    if (id == null) return;
    afterNextRender(
      () => document.getElementById(`conversation-row-${id}`)?.scrollIntoView({ block: 'nearest' }),
      { injector: this.injector },
    );
  }

  openContextMenu(event: MouseEvent, conversation: Conversation): void {
    event.preventDefault();
    this.contextMenu.set({ conversation, x: event.clientX, y: event.clientY });
  }

  /**
   * The menu holds a snapshot, so it is re-read from the store on every change detection —
   * otherwise ticking a label would leave the submenu showing the state from before the click.
   */
  protected readonly contextConversation = computed(() => {
    const open = this.contextMenu();
    if (!open) return null;
    return this.conversations.getConversation(open.conversation.id) ?? open.conversation;
  });

  async confirmDelete(): Promise<void> {
    const conversation = this.confirmingDelete();
    if (!conversation) return;

    this.deleting.set(true);
    const ok = await this.conversations.deleteConversation(conversation.id);
    this.deleting.set(false);
    if (!ok) return;

    this.confirmingDelete.set(null);
    // Leaving the thread open would show a conversation that no longer exists.
    if (this.selectedConversationId() === conversation.id) {
      this.selectedConversationId.set(null);
      void this.router.navigateByUrl('/inbox');
    }
  }

  /** 232px of sidebar plus the list's own width; the handle straddles the list's right edge. */
  protected readonly listHandleLeft = computed(() => 232 + (this.listOpen() ? 352 : 72));

  /** Drives the mobile single-pane layout: true once a conversation route is active. */
  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly mobileShowThread = computed(() => /\/inbox\/[^/]+/.test(this.currentUrl()));

  /**
   * Whether the conversation list belongs on screen at all.
   *
   * The shell is a layout route shared by the inbox and the contacts page, and the list is a
   * property of the inbox, not of the shell - leaving it up on /contacts would waste 22rem on
   * a list that has nothing to do with what is being shown.
   */
  protected readonly showConversationList = computed(() => /^\/inbox(\/|$)/.test(this.currentUrl()));

  /** What the phone header names: the inbox scope on inbox routes, the page itself elsewhere. */
  protected readonly pageTitle = computed(() =>
    this.showConversationList() ? this.nav.title() : this.nav.pageTitleForUrl(this.currentUrl()),
  );

  protected readonly listSectionClass = computed(() => {
    if (!this.showConversationList()) return 'hidden';
    const visibility = this.mobileShowThread() ? 'hidden md:flex' : 'flex';
    const width = this.listOpen() ? 'w-full md:w-[22rem]' : 'w-full md:w-[4.5rem]';
    return `${visibility} ${width}`;
  });

  protected readonly threadPaneClass = computed(() => {
    // Without the list beside it, the routed page owns the whole width on every size.
    if (!this.showConversationList()) return 'flex';
    return this.mobileShowThread() ? 'flex' : 'hidden md:flex';
  });

  protected readonly counts = computed(() => this.conversations.counts(this.agent().id, this.nav.inboxIds()));

  protected readonly assigneeTabs = computed(() => {
    const counts = this.counts();
    return [
      { id: 'mine' as const, label: 'Mine', count: counts.mine },
      { id: 'unassigned' as const, label: 'Unassigned', count: counts.unassigned },
      { id: 'all' as const, label: 'All', count: counts.all },
    ];
  });

  /**
   * The line under the list heading: what this list is, and how much of it there is.
   *
   * On a single channel it names the channel type, which is the one thing the heading alone
   * does not tell you - "Sanad Inbox" could be anything.
   */
  protected readonly listSubtitle = computed(() => {
    const scope = this.nav.scope();
    const count = this.rows().length;
    const suffix = `${count} conversation${count === 1 ? '' : 's'}`;

    if (scope.kind === 'inbox') {
      const inbox = this.inboxesService.getById(scope.inboxId);
      const kind = CHANNEL_LABELS[inbox?.channelType ?? ''] ?? 'Channel';
      return `${kind} · ${suffix}`;
    }
    return suffix;
  });

  protected readonly rows = computed(() => {
    // depends on the messages signal too, so new activity reorders the list
    this.conversations.messages();
    const scope = this.nav.scope();
    return this.conversations
      .filter({
        // My Inbox IS "assigned to me", so it pins the tab rather than letting the hidden
        // pill row's last value leak through and contradict the sidebar.
        tab: scope.kind === 'my-inbox' ? 'mine' : this.tab(),
        status: this.status(),
        inboxIds: this.nav.inboxIds(),
        agentId: this.agent().id,
        query: this.nav.query(),
        conversationType: this.nav.conversationType(),
      })
      .map((conversation) => ({
        conversation,
        contact: this.contacts.getById(conversation.contactId)!,
        assignee: conversation.assigneeId ? this.agentsService.getById(conversation.assigneeId) : undefined,
        time: relativeTime(conversation.lastMessageAt),
        channelType: this.inboxesService.getById(conversation.inboxId)?.channelType,
        inboxName: this.inboxesService.getById(conversation.inboxId)?.name ?? '',
      }));
  });

  protected readonly relativeTime = relativeTime;

  openConversation(id: number): void {
    this.selectedConversationId.set(id);
    this.conversations.markSeen(id);
    this.router.navigate(['/inbox', id]);
  }

  /** Whether the gateway relay is currently delivering live updates. Shown in the mobile header. */
  connectionLabel(): string {
    switch (this.conversations.connection()) {
      case 'open': return 'Live - receiving updates';
      case 'connecting': return 'Connecting...';
      case 'reconnecting': return 'Reconnecting...';
      case 'closed': return 'Offline - not receiving updates';
      default: return 'Idle';
    }
  }

  connectionDot(): string {
    switch (this.conversations.connection()) {
      case 'open': return 'bg-ok';
      case 'connecting':
      case 'reconnecting': return 'bg-warn animate-pulse';
      default: return 'bg-line-strong';
    }
  }
}

/** Chatwoot channel classes as a person would say them, for the list subtitle. */
const CHANNEL_LABELS: Record<string, string> = {
  'Channel::Whatsapp': 'WhatsApp',
  'Channel::Email': 'Email',
  'Channel::Api': 'API',
  'Channel::WebWidget': 'Live chat',
  'Channel::Sms': 'SMS',
  'Channel::TwilioSms': 'SMS',
};
