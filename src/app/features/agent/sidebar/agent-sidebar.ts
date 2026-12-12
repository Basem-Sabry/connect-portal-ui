import { Component, ElementRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';
import { InboxNavBloc, NavScope } from './inbox-nav.bloc';
import { ConversationsService, ConversationType } from '../../../core/services/conversations.service';
import { SessionService } from '../../../core/services/session.service';
import { AgentsService } from '../../../core/services/agents.service';
import { AccountService } from '../../../core/services/account.service';
import { Avatar } from '../../../shared/ui/avatar/avatar';
import { ChannelIcon } from '../../../shared/ui/channel-icon/channel-icon';
import { AccountSwitcher } from '../../../shared/ui/account-switcher/account-switcher';
import { AgentPresence } from '../../../core/models/agent.model';
import { ApiError } from '../../../core/http/api-error';
import { ThemeToggle } from '../../../shared/ui/theme-toggle/theme-toggle';

const PRESENCE_LABELS: Record<AgentPresence, string> = {
  online: 'Available',
  busy: 'Busy',
  offline: 'Appear offline',
};

@Component({
  selector: 'app-agent-sidebar',
  imports: [RouterLink, RouterLinkActive, Avatar, ChannelIcon, AccountSwitcher, ThemeToggle],
  templateUrl: './agent-sidebar.html',
  host: { class: 'contents' },
})
export class AgentSidebar {
  protected readonly nav = inject(InboxNavBloc);
  protected readonly conversations = inject(ConversationsService);
  protected readonly session = inject(SessionService);
  private readonly agentsService = inject(AgentsService);
  private readonly accountService = inject(AccountService);
  private readonly router = inject(Router);

  /**
   * The two states of a nav row, as whole class strings.
   *
   * Written out rather than toggled with `[class.x]` bindings because the selected row changes
   * four properties at once; a pile of conditional single-class bindings makes it very easy to
   * end up with half a state applied.
   */
  /**
   * Active is a lifted pill, not a red fill — the same idiom a selected conversation row uses,
   * so "this one" means one thing across the product. Red had eight jobs here and nothing red
   * read as urgent because everything was red.
   */
  protected readonly ACTIVE = 'bg-panel-raised font-medium text-ink ring-1 ring-line-strong';
  protected readonly IDLE = 'text-ink-soft hover:bg-panel hover:text-ink';

  protected readonly CONVERSATION_FILTERS: { type: ConversationType; label: string }[] = [
    { type: 'mention', label: 'Mentions' },
    { type: 'participating', label: 'Participating' },
    { type: 'unattended', label: 'Unattended' },
  ];

  protected readonly agent = computed(() => this.session.currentUser()!);
  protected readonly isAdmin = computed(() => this.agent().role !== 'inbox-agent');

  /**
   * Your availability, read from AgentsService — the one place that is told it.
   *
   * It used to come from `session.currentUser().presence`, which was hard-coded to `'online'`,
   * while the Busy button wrote to AgentsService. Two stores, and the one being written was not
   * the one being read, so the control was inert in both directions.
   *
   * `getById` reads a signal, so this recomputes when a `presence.update` broadcast lands.
   */
  protected readonly myPresence = computed(() => this.agentsService.getById(this.agent().id)?.presence);

  /** Until `/agents` answers we have not been told; the email is at least true. */
  protected readonly presenceLabel = computed(() => {
    const presence = this.myPresence();
    return presence ? PRESENCE_LABELS[presence] : this.agent().email;
  });

  protected readonly presenceSaving = signal(false);
  protected readonly presenceError = signal<string | null>(null);

  protected readonly accountMenuOpen = signal(false);

  /** macOS reads ⌘, everything else Ctrl; showing the wrong one is a small lie on every load. */
  protected readonly searchHint = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';

  private readonly searchBox = viewChild<ElementRef<HTMLInputElement>>('searchBox');

  /** The hint on the search box promises this shortcut, so it has to actually work. */
  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    this.nav.mobileOpen.set(true);
    this.searchBox()?.nativeElement.focus();
  }

  protected readonly accountName = computed(() => this.accountService.account()?.name || 'Workspace');

  /** Real account facts, not filler: how many channels you can see, and the account's timezone. */
  protected readonly accountSubtitle = computed(() => {
    const channels = this.nav.inboxes().length;
    const zone = this.accountService.account()?.timezone ?? '';
    const city = zone.includes('/') ? zone.split('/').pop()!.replace(/_/g, ' ') : zone;
    const parts = [`${channels} channel${channels === 1 ? '' : 's'}`];
    if (city) parts.push(city);
    return parts.join(' · ');
  });

  protected readonly connectionLabel = computed(() => {
    switch (this.conversations.connection()) {
      case 'open': return 'Live — receiving updates';
      case 'connecting': return 'Connecting…';
      case 'reconnecting': return 'Reconnecting…';
      case 'closed': return 'Offline — not receiving updates';
      default: return 'Idle';
    }
  });

  protected readonly connectionDot = computed(() => {
    switch (this.conversations.connection()) {
      case 'open': return 'bg-ok';
      case 'connecting':
      case 'reconnecting': return 'bg-warn animate-pulse';
      default: return 'bg-line-strong';
    }
  });

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  private readonly onInboxRoute = computed(() => /^\/inbox(\/|$)/.test(this.url()));

  /**
   * A conversation scope is only *shown* as selected while an inbox screen is open.
   *
   * The scope survives navigating away - come back from Contacts and you are where you left
   * off - but highlighting it on the Contacts page would claim two things are selected at once.
   */
  protected isSelected(scope: NavScope): boolean {
    return this.onInboxRoute() && this.nav.isActive(scope);
  }

  /** The channel glyph inherits the row's colour, except on the solid-brand selected row. */
  protected channelGlyphClass(inboxId: number): string {
    return this.isSelected({ kind: 'inbox', inboxId }) ? 'text-white' : 'text-ink-muted';
  }

  /** Picking a scope from another screen returns to the inbox, which is where it takes effect. */
  protected choose(scope: NavScope): void {
    this.nav.select(scope);
    if (!this.onInboxRoute()) void this.router.navigateByUrl('/inbox');
  }

  /**
   * The menu stays OPEN until the server has answered, and closes only on success.
   *
   * Closing it optimistically would leave a failure with nowhere to appear: the service rolls
   * the dot back, so the only thing the agent would see is their choice quietly undoing itself.
   */
  async setPresence(presence: AgentPresence): Promise<void> {
    const accountId = this.session.accountId();
    if (accountId === null || this.presenceSaving()) return;

    this.presenceSaving.set(true);
    this.presenceError.set(null);
    try {
      await this.agentsService.setMyAvailability(accountId, this.agent().id, presence);
      this.accountMenuOpen.set(false);
    } catch (err) {
      this.presenceError.set(ApiError.from(err).detail || 'Could not change availability.');
    } finally {
      this.presenceSaving.set(false);
    }
  }

  /** Clears any failed-availability message, so it cannot greet the next person who opens this. */
  toggleAccountMenu(open: boolean): void {
    this.presenceError.set(null);
    this.accountMenuOpen.set(open);
  }

  signOut(): void {
    // No navigation here: signOut reloads the document so no stale service survives.
    void this.session.signOut();
  }
}
