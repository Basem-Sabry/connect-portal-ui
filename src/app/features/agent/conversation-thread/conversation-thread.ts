import { Component, computed, effect, ElementRef, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { ConversationsService } from '../../../core/services/conversations.service';
import { ContactsService } from '../../../core/services/contacts.service';
import { AgentsService } from '../../../core/services/agents.service';
import { InboxesService } from '../../../core/services/inboxes.service';
import { SessionService } from '../../../core/services/session.service';
import { Avatar } from '../../../shared/ui/avatar/avatar';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { MessageBubble } from '../components/message-bubble/message-bubble';
import { TemplatePicker, TemplateSendPayload } from '../components/template-picker/template-picker';
import { fullDateTime, dayKey, dayLabel } from '../../../core/util/time.util';
import { ClockService } from '../../../core/services/clock.service';
import { WindowStrip } from '../components/window-strip/window-strip';
import { AttachmentKind, ConversationMessage, MessageAttachment } from '../../../core/models/message.model';
import { ConversationStatus } from '../../../core/models/conversation.model';
import { CannedResponsesService } from '../../../core/services/canned-responses.service';
import {
  AiWriterService,
  REWRITE_ACTIONS,
  RewriteOperation,
  TONE_ACTIONS,
} from '../../../core/services/ai-writer.service';
import { ChannelIcon } from '../../../shared/ui/channel-icon/channel-icon';
import { TeamsService } from '../../../core/services/teams.service';
import { CustomAttributesService } from '../../../core/services/custom-attributes.service';
import { Icon } from '../../../shared/ui/icon/icon';

/** One labelled fact in the details panel. */
interface DetailRow {
  label: string;
  value: string;
}

/** A run of messages sent on the same local day, so the thread can print one heading for each. */
interface DayGroup {
  key: string;
  label: string;
  messages: ConversationMessage[];
}

/** A small, fixed set — enough to react without pulling in an emoji-picker dependency. */
const QUICK_EMOJI = ['👍', '🙏', '😊', '🎉', '❤️', '😅', '👌', '🔥', '✅', '⚠️', '🤝', '📎'];

const SIZE_LIMITS: Record<AttachmentKind, number> = {
  image: 5 * 1024 * 1024,
  video: 16 * 1024 * 1024,
  audio: 16 * 1024 * 1024,
  document: 100 * 1024 * 1024,
};

@Component({
  selector: 'app-conversation-thread',
  imports: [Avatar, StatusBadge, MessageBubble, TemplatePicker, ChannelIcon, Icon, WindowStrip],
  templateUrl: './conversation-thread.html',
  // `<router-outlet />` inserts the routed component as a SIBLING of the outlet, so this host
  // element is itself a flex item of the shell's <main>. Unstyled it would be a block of
  // content height, which makes every `h-full` inside resolve to auto - the thread then stops
  // part-way down the window with the composer floating mid-screen. These classes make the host
  // fill the column; `min-h-0` lets the message list scroll instead of pushing the composer out.
  host: { class: 'flex min-h-0 flex-1 flex-col' },
})
export class ConversationThread {
  readonly id = input.required<string>();

  protected readonly conversationsService = inject(ConversationsService);
  protected readonly contactsService = inject(ContactsService);
  protected readonly agentsService = inject(AgentsService);
  protected readonly inboxesService = inject(InboxesService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  private readonly bottomAnchor = viewChild<ElementRef<HTMLDivElement>>('bottomAnchor');
  private readonly composerBox = viewChild<ElementRef<HTMLTextAreaElement>>('composerBox');

  protected readonly conversationId = computed(() => Number(this.id()));
  protected readonly conversation = computed(() => this.conversationsService.getConversation(this.conversationId()));
  protected readonly contact = computed(() => {
    const c = this.conversation();
    return c ? this.contactsService.getById(c.contactId) : undefined;
  });
  protected readonly inbox = computed(() => {
    const c = this.conversation();
    return c ? this.inboxesService.getById(c.inboxId) : undefined;
  });
  protected readonly assignee = computed(() => {
    const c = this.conversation();
    return c?.assigneeId ? this.agentsService.getById(c.assigneeId) : undefined;
  });
  protected readonly messages = computed(() => this.conversationsService.messagesFor(this.conversationId()));
  protected readonly currentAgent = computed(() => this.session.currentUser()!);

  // ---- Details panel --------------------------------------------------------------------

  protected readonly teamsService = inject(TeamsService);
  private readonly attributeDefs = inject(CustomAttributesService);

  protected readonly team = computed(() => {
    const id = this.conversation()?.teamId;
    return id ? this.teamsService.teams().find((candidate) => candidate.id === id) : undefined;
  });

  /** Conversation facts, in the order an agent scans them. */
  protected readonly conversationRows = computed<DetailRow[]>(() => {
    const conversation = this.conversation();
    if (!conversation) return [];

    const rows: DetailRow[] = [
      { label: 'Inbox', value: this.inbox()?.name ?? 'Unknown channel' },
      { label: 'Assignee', value: this.assignee()?.name ?? 'Nobody yet' },
      { label: 'Team', value: this.team()?.name ?? 'None' },
      { label: 'Priority', value: conversation.priority ? titleCase(conversation.priority) : 'None' },
      { label: 'Started', value: fullDateTime(conversation.createdAt) },
      { label: 'Last customer reply', value: fullDateTime(this.conversationsService.lastInboundAtFor(conversation.id) ?? '') },
    ];

    if (conversation.status === 'snoozed' && conversation.snoozedUntil) {
      rows.push({ label: 'Snoozed until', value: fullDateTime(conversation.snoozedUntil) });
    }
    if (conversation.muted) {
      rows.push({ label: 'Muted', value: 'Yes' });
    }
    return rows;
  });

  /**
   * Contact facts.
   *
   * Rows with nothing in them are dropped rather than shown as blanks: a WhatsApp contact
   * legitimately has no email or company, and a column of empty labels reads as missing data
   * rather than as data that was never going to be there.
   */
  protected readonly contactRows = computed<DetailRow[]>(() => {
    const contact = this.contact();
    if (!contact) return [];

    const location = [contact.city, contact.country].filter(Boolean).join(', ');
    return [
      { label: 'Phone', value: contact.phoneNumber ?? '' },
      { label: 'Email', value: contact.email ?? '' },
      { label: 'Company', value: contact.company },
      { label: 'Location', value: location },
      { label: 'Description', value: contact.description },
      { label: 'First seen', value: contact.createdAt ? fullDateTime(contact.createdAt) : '' },
      { label: 'Last activity', value: contact.lastActivityAt ? fullDateTime(contact.lastActivityAt) : '' },
    ].filter((row) => row.value !== '');
  });

  protected readonly socialRows = computed<DetailRow[]>(() => {
    const profiles = this.contact()?.socialProfiles ?? {};
    return Object.entries(profiles)
      .filter(([, handle]) => handle)
      .map(([network, handle]) => ({ label: titleCase(network), value: handle }));
  });

  /** Browser and referrer, which only a web-widget conversation ever carries. */
  protected readonly browserRows = computed<DetailRow[]>(() => {
    const extra = this.conversation()?.additionalAttributes ?? {};
    const browser = (extra['browser'] ?? {}) as Record<string, unknown>;
    const rows: DetailRow[] = [
      { label: 'Browser', value: joinWords(browser['browser_name'], browser['browser_version']) },
      { label: 'Operating system', value: joinWords(browser['platform_name'], browser['platform_version']) },
      { label: 'Referrer', value: str(extra['referer']) },
      { label: 'Initiated from', value: str(extra['initiated_at'] && (extra['initiated_at'] as Record<string, unknown>)['timestamp']) },
    ];
    return rows.filter((row) => row.value !== '');
  });

  /**
   * Custom attributes, labelled by their definitions.
   *
   * The raw payload is keyed by `attribute_key`, which is a slug like `order_id`. The display
   * name lives on the definition, so without this join the panel would show the slug.
   */
  private attributeRows(bag: Record<string, unknown>, model: 'conversation_attribute' | 'contact_attribute'): DetailRow[] {
    const defs = this.attributeDefs.attributes();
    return Object.entries(bag)
      .filter(([, value]) => value !== null && value !== undefined && value !== '')
      .map(([key, value]) => ({
        label: defs.find((def) => def.model === model && def.key === key)?.displayName ?? key,
        value: typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value),
      }));
  }

  protected readonly conversationAttributeRows = computed(() =>
    this.attributeRows(this.conversation()?.customAttributes ?? {}, 'conversation_attribute'),
  );

  protected readonly contactAttributeRows = computed(() =>
    this.attributeRows(this.contact()?.customAttributes ?? {}, 'contact_attribute'),
  );

  /** Other conversations with the same contact, newest first. */
  protected readonly previousConversations = computed(() => {
    const current = this.conversation();
    if (!current) return [];
    return this.conversationsService
      .conversations()
      .filter((candidate) => candidate.contactId === current.contactId && candidate.id !== current.id)
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .slice(0, 5);
  });

  openConversation(id: number): void {
    void this.router.navigate(['/inbox', id]);
  }

  /**
   * Messages split into day runs.
   *
   * Built from the already-sorted list in one pass rather than grouping into a map and sorting
   * the keys: the order is the message order, which is the only order that reads correctly.
   */
  protected readonly dayGroups = computed<DayGroup[]>(() => {
    const groups: DayGroup[] = [];
    for (const message of this.messages()) {
      const key = dayKey(message.createdAt);
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.messages.push(message);
      else groups.push({ key, label: dayLabel(message.createdAt), messages: [message] });
    }
    return groups;
  });

  /**
   * Re-runs once a minute because it reads the shared clock, and immediately whenever a message
   * arrives, because it reads the message signal through the service. That second path is what
   * moves the strip from closed back to open when the customer writes again — no reload, no
   * poll, and no separate websocket handler to keep in step.
   */
  protected readonly windowStatus = computed(() => {
    const c = this.conversation();
    if (!c) return { state: 'closed' as const, minutesRemaining: null, closesAt: null };
    return this.conversationsService.windowStateFor(c.id, this.clock.now());
  });

  protected readonly windowOpen = computed(() => this.windowStatus().state !== 'closed');
  /** Names the person and the channel, so a reply is never typed into the wrong thread. */
  protected readonly composerPlaceholder = computed(() => {
    if (this.composerMode() === 'note') return 'Write a note for your team…';
    const name = this.contact()?.name ?? 'the customer';
    return `Reply to ${name} on ${this.inbox()?.name ?? 'this channel'}…`;
  });

  protected readonly assignableAgents = computed(() => {
    const c = this.conversation();
    if (!c) return [];
    return this.agentsService.agents().filter((a) => a.status === 'active' && a.inboxIds.includes(c.inboxId));
  });

  private readonly clock = inject(ClockService);

  protected readonly composerMode = signal<'reply' | 'note'>('reply');
  protected readonly draft = signal('');

  /**
   * What happens to half-written text when the window shuts underneath it.
   *
   * The old composer was *replaced* by a banner at that moment, so the reply an agent was in
   * the middle of typing left the screen — recoverable only by switching to note mode, which
   * nobody would think to try. The composer stays now, and this moves the text into a private
   * note so it is still there, still theirs, and visible.
   *
   * It is deliberately not posted. Writing to the conversation on the agent's behalf, because a
   * timer expired, is a side effect they did not ask for; the plan's "preserve as a private
   * note" is satisfied by preserving it *as* a note draft and saying so.
   */
  protected readonly draftRescued = signal(false);

  private wasClosed = false;

  private readonly rescueDraftOnClose = effect(() => {
    const closed = this.windowStatus().state === 'closed';
    const justClosed = closed && !this.wasClosed;
    this.wasClosed = closed;

    if (!closed) {
      this.draftRescued.set(false);
      return;
    }
    // Only the moment it shuts. Reading the mode and the draft untracked keeps this effect
    // tied to the window alone — otherwise every keystroke re-runs it, and an agent who
    // deliberately switched back to Reply on a closed conversation would be pulled out of it
    // again as soon as they typed.
    if (!justClosed) return;
    if (untracked(() => this.composerMode()) !== 'reply') return;
    if (untracked(() => this.draft()).trim() === '') return;

    this.composerMode.set('note');
    this.draftRescued.set(true);
  });
  protected readonly assignMenuOpen = signal(false);
  protected readonly statusMenuOpen = signal(false);
  protected readonly infoPanelOpen = signal(false);
  protected readonly templatePickerOpen = signal(false);
  protected readonly attachError = signal<string | null>(null);
  protected readonly emojiMenuOpen = signal(false);
  protected readonly cannedMenuOpen = signal(false);

  protected readonly cannedResponses = inject(CannedResponsesService);
  protected readonly QUICK_EMOJI = QUICK_EMOJI;

  // ---- Agent-assist writing ----
  protected readonly ai = inject(AiWriterService);
  protected readonly REWRITE_ACTIONS = REWRITE_ACTIONS;
  protected readonly TONE_ACTIONS = TONE_ACTIONS;
  protected readonly improveMenuOpen = signal(false);
  protected readonly aiError = signal<string | null>(null);
  /**
   * The draft as it was before the last rewrite.
   *
   * A rewrite replaces what the agent wrote, so the original is held for one undo. Without it
   * the feature is a gamble: one click and the sentence you meant is gone.
   */
  protected readonly draftBeforeRewrite = signal<string | null>(null);

  protected readonly fullDateTime = fullDateTime;

  constructor() {
    void this.cannedResponses.load();

    // Both feed the details panel. Teams de-duplicates internally; attribute definitions do not,
    // and fetch two models each call, so they are only asked for when the store is still empty.
    void this.teamsService.load();
    if (this.attributeDefs.attributes().length === 0) void this.attributeDefs.load();

    /**
     * Opening a conversation marks it read — wherever you arrived from.
     *
     * This used to hang off the list's click handler alone, so every other route in left the
     * conversation unread forever: a page reload, a bookmarked thread, a jump from a contact's
     * conversation list, or the back button. The thread component is the one place that knows
     * a conversation is actually on screen, so the signal belongs here.
     */
    effect((onCleanup) => {
      const id = this.conversationId();
      if (!Number.isFinite(id)) return;

      this.conversationsService.setActive(id);
      this.conversationsService.markSeen(id);

      onCleanup(() => this.conversationsService.setActive(null));
    });
    effect(() => {
      this.messages().length; // re-run on new messages
      queueMicrotask(() => this.bottomAnchor()?.nativeElement.scrollIntoView({ block: 'end' }));
    });
  }

  send(): void {
    const text = this.draft().trim();
    if (!text) return;
    const id = this.conversationId();
    const agentId = this.currentAgent().id;

    if (this.composerMode() === 'note') {
      this.conversationsService.sendNote(id, text, agentId);
      this.draft.set('');
      return;
    }

    const result = this.conversationsService.sendText(id, text, agentId);
    if (!result.ok) {
      this.templatePickerOpen.set(true);
      return;
    }
    this.draft.set('');
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    const kind = kindFromMime(file.type);
    if (file.size > SIZE_LIMITS[kind]) {
      this.attachError.set(`That ${kind} is too large for WhatsApp (limit ${(SIZE_LIMITS[kind] / (1024 * 1024)).toFixed(0)} MB).`);
      setTimeout(() => this.attachError.set(null), 3500);
      return;
    }

    const attachment: MessageAttachment = {
      kind,
      url: URL.createObjectURL(file),
      filename: file.name,
      sizeLabel: formatSize(file.size),
    };

    // The File itself is passed through: `attachment.url` is only a local blob URL for the
    // optimistic bubble, and Chatwoot needs the real bytes as multipart.
    const result = this.conversationsService.sendAttachment(
      this.conversationId(),
      attachment,
      this.draft().trim(),
      this.currentAgent().id,
      file,
    );
    if (!result.ok) {
      this.templatePickerOpen.set(true);
      return;
    }
    this.draft.set('');
  }

  takeIt(): void {
    const agent = this.currentAgent();
    this.conversationsService.assign(this.conversationId(), agent.id, agent.name, agent.name);
    this.assignMenuOpen.set(false);
  }

  assignTo(agentId: number | null, agentName: string | null): void {
    this.conversationsService.assign(this.conversationId(), agentId, this.currentAgent().name, agentName);
    this.assignMenuOpen.set(false);
  }

  setStatus(status: ConversationStatus, snoozedUntil: string | null = null): void {
    this.conversationsService.setStatus(this.conversationId(), status, this.currentAgent().name, snoozedUntil);
    this.statusMenuOpen.set(false);
  }

  snoozeFor(hours: number): void {
    const until = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
    this.setStatus('snoozed', until);
  }

  resendMessage = (messageId: number): void => {
    this.conversationsService.resend(messageId, this.currentAgent().id);
  };

  onTemplateSend(payload: TemplateSendPayload): void {
    this.conversationsService.sendTemplate(
      this.conversationId(),
      payload.renderedBody,
      payload.template.name,
      this.currentAgent().name,
      this.currentAgent().id,
      // Name and language identify the approved template on Meta's side; the raw variables are
      // sent separately because Meta fills the placeholders itself rather than using our text.
      { name: payload.template.name, language: payload.template.language },
      payload.variables,
    );
    this.templatePickerOpen.set(false);
  }

  // ---------------------------------------------------------------- slash picker

  /**
   * Inline canned responses, the way Chatwoot does it: a `/` at the start of the draft opens a
   * filtered list, and everything typed after it narrows the list.
   *
   * Anchored to the **start** of the draft rather than to any `/` anywhere, because a reply can
   * legitimately contain a slash - a URL, a date, "and/or" - and popping a picker mid-sentence
   * every time would be worse than not having the shortcut at all.
   */
  private readonly slashDismissed = signal(false);
  protected readonly slashIndex = signal(0);

  protected readonly slashQuery = computed(() => {
    const draft = this.draft();
    return draft.startsWith('/') ? draft.slice(1).toLowerCase() : null;
  });

  protected readonly slashMatches = computed(() => {
    const query = this.slashQuery();
    if (query === null) return [];
    const all = this.cannedResponses.responses();
    if (!query) return all;
    return all.filter(
      (r) => r.shortCode.toLowerCase().includes(query) || r.content.toLowerCase().includes(query),
    );
  });

  protected readonly slashOpen = computed(
    () => this.slashQuery() !== null && !this.slashDismissed() && this.slashMatches().length > 0,
  );

  /** Typing again after Escape re-opens the picker; dismissal applies to one draft state only. */
  onDraftInput(value: string): void {
    this.draft.set(value);
    this.slashDismissed.set(false);
    this.slashIndex.set(0);
  }

  protected moveSlash(delta: number): void {
    const count = this.slashMatches().length;
    if (count === 0) return;
    this.slashIndex.update((i) => (i + delta + count) % count);
  }

  /** Replaces the whole `/token` with the reply, since the token was never meant to be sent. */
  protected applySlash(index = this.slashIndex()): void {
    const match = this.slashMatches()[index];
    if (!match) return;
    this.draft.set(match.content);
    this.slashDismissed.set(true);
    this.slashIndex.set(0);
    queueMicrotask(() => this.composerBox()?.nativeElement.focus());
  }

  /**
   * One handler for the whole composer so the picker gets first refusal on Enter.
   *
   * Shift+Enter is left alone throughout - it is how you write a second line, and the hint
   * under the composer promises it.
   */
  onComposerKeydown(event: KeyboardEvent): void {
    if (this.slashOpen()) {
      switch (event.key) {
        case 'ArrowDown': event.preventDefault(); this.moveSlash(1); return;
        case 'ArrowUp': event.preventDefault(); this.moveSlash(-1); return;
        case 'Tab': event.preventDefault(); this.applySlash(); return;
        case 'Escape': event.preventDefault(); this.slashDismissed.set(true); return;
        case 'Enter':
          if (!event.shiftKey) { event.preventDefault(); this.applySlash(); return; }
          break;
      }
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.send();
    }
  }

  /** Appends to the draft rather than replacing it, so a half-typed reply is not thrown away. */
  insert(text: string): void {
    this.draft.update((current) => (current ? `${current.trimEnd()} ${text}` : text));
    this.emojiMenuOpen.set(false);
    this.cannedMenuOpen.set(false);
  }

  async rewriteDraft(operation: RewriteOperation): Promise<void> {
    const original = this.draft();
    this.improveMenuOpen.set(false);
    this.aiError.set(null);

    const result = await this.ai.rewrite(original, operation, this.conversationId());
    if (!result.ok) {
      this.aiError.set(result.error ?? 'Could not rewrite that.');
      return;
    }

    this.draftBeforeRewrite.set(original);
    this.draft.set(result.text!);
  }

  undoRewrite(): void {
    const original = this.draftBeforeRewrite();
    if (original === null) return;
    this.draft.set(original);
    this.draftBeforeRewrite.set(null);
  }

  dismissRewriteNotice(): void {
    this.draftBeforeRewrite.set(null);
    this.aiError.set(null);
  }

  backToList(): void {
    this.router.navigateByUrl('/inbox');
  }

  senderNameFor(senderAgentId: number | null): string {
    if (senderAgentId === null) return '';
    return this.agentsService.getById(senderAgentId)?.name ?? 'Agent';
  }
}

const titleCase = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);

const str = (value: unknown): string => (value == null ? '' : String(value));

/** "Chrome 141" from a name and a version, and just the name when there is no version. */
const joinWords = (...parts: unknown[]): string => parts.map(str).filter(Boolean).join(' ');

function kindFromMime(mime: string): AttachmentKind {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'document';
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
