import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ContactsService, ContactPatch } from '../../../core/services/contacts.service';
import { ConversationsService } from '../../../core/services/conversations.service';
import { TemplatesService } from '../../../core/services/templates.service';
import { WhatsAppTemplate } from '../../../core/models/template.model';
import { InboxesService } from '../../../core/services/inboxes.service';
import { Contact } from '../../../core/models/contact.model';
import { Conversation } from '../../../core/models/conversation.model';
import { Avatar } from '../../../shared/ui/avatar/avatar';
import { Modal } from '../../../shared/ui/modal/modal';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { ChannelIcon } from '../../../shared/ui/channel-icon/channel-icon';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ApiError } from '../../../core/http/api-error';
import { fullDateTime, relativeTime } from '../../../core/util/time.util';

/** One channel this contact can be reached on, as `contactable_inboxes` reports it. */
interface ContactableInbox {
  inboxId: number;
  inboxName: string;
  channelType: string;
  sourceId: string;
}

interface EditForm {
  name: string;
  email: string;
  phoneNumber: string;
  identifier: string;
  company: string;
  city: string;
  country: string;
  description: string;
}

const EMPTY_FORM: EditForm = {
  name: '',
  email: '',
  phoneNumber: '',
  identifier: '',
  company: '',
  city: '',
  country: '',
  description: '',
};

@Component({
  selector: 'app-contacts-page',
  imports: [Avatar, Modal, StatusBadge, EmptyState, ChannelIcon],
  templateUrl: './contacts-page.html',
  // Routed into the shell's <main> as a flex item, so the host has to size itself; see
  // ConversationThread for the full explanation.
  host: { class: 'flex min-h-0 flex-1 flex-col' },
})
export class ContactsPage {
  protected readonly contactsService = inject(ContactsService);
  private readonly inboxesService = inject(InboxesService);
  private readonly conversationsService = inject(ConversationsService);
  protected readonly templatesService = inject(TemplatesService);
  private readonly router = inject(Router);

  protected readonly contacts = this.contactsService.pageContacts;
  protected readonly loading = this.contactsService.loading;
  protected readonly error = this.contactsService.error;

  protected readonly searchText = signal(this.contactsService.query());
  protected readonly selectedId = signal<number | null>(null);

  protected readonly selected = computed(() => {
    const id = this.selectedId();
    return id === null ? undefined : this.contactsService.getById(id);
  });

  /** Conversations for the open contact. Empty while loading, which the panel distinguishes. */
  protected readonly selectedConversations = signal<Conversation[] | null>(null);

  // ---- New conversation ----
  protected readonly composeFor = signal<Contact | null>(null);
  protected readonly composeInboxes = signal<ContactableInbox[] | null>(null);
  protected readonly composeInboxId = signal<number | null>(null);
  protected readonly composeMessage = signal('');
  protected readonly composeSending = signal(false);
  protected readonly composeError = signal<string | null>(null);

  protected readonly composeTemplate = signal<WhatsAppTemplate | null>(null);
  protected readonly composeVars = signal<string[]>([]);
  protected readonly composeSyncing = signal(false);

  /** "Still fetching" must not look like "none exist" — they call for different actions. */
  protected readonly composeTemplatesLoading = computed(
    () => this.templatesService.loading() || this.composeSyncing(),
  );

  protected readonly composeChosen = computed(() =>
    (this.composeInboxes() ?? []).find((i) => i.inboxId === this.composeInboxId()) ?? null,
  );

  /**
   * Whether the chosen inbox is a WhatsApp channel.
   *
   * This decides the whole shape of the form. A first message to a WhatsApp contact is, by
   * definition, outside the 24-hour customer-care window — there has been no inbound message
   * to open one — so Meta only accepts an approved template. Offering a free-text box would be
   * offering something that is guaranteed to be rejected.
   */
  protected readonly composeIsWhatsApp = computed(() =>
    (this.composeChosen()?.channelType ?? '').includes('Whatsapp'),
  );

  /** Templates belong to an inbox, so only that inbox's approved ones are offered. */
  protected readonly composeTemplates = computed(() => {
    const inboxId = this.composeInboxId();
    if (inboxId === null) return [];
    return this.templatesService.templates().filter((t) => t.inboxId === inboxId);
  });

  protected readonly composeRendered = computed(() => {
    const template = this.composeTemplate();
    if (!template) return '';
    return template.variables.reduce<string>(
      (text, _label, i) => text.replace(`{{${i + 1}}}`, this.composeVars()[i]?.trim() || `{{${i + 1}}}`),
      template.body,
    );
  });

  protected readonly composeReady = computed(() => {
    if (this.composeInboxId() === null) return false;
    if (!this.composeIsWhatsApp()) return !!this.composeMessage().trim();

    const template = this.composeTemplate();
    if (!template) return false;
    return (
      this.composeVars().length === template.variables.length &&
      this.composeVars().every((v) => v.trim().length > 0)
    );
  });

  protected readonly editing = signal<Contact | null>(null);
  protected readonly creating = signal(false);
  protected readonly form = signal<EditForm>({ ...EMPTY_FORM });
  protected readonly saving = signal(false);
  protected readonly formError = signal<string | null>(null);

  protected readonly fullDateTime = fullDateTime;
  protected readonly relativeTime = relativeTime;

  protected readonly rangeLabel = computed(() => {
    const total = this.contactsService.totalCount();
    if (total === 0) return 'No contacts';
    return `${total} contact${total === 1 ? '' : 's'}`;
  });

  constructor() {
    // The service loads page 1 on construction; this screen may be opened later, so it asks
    // for whatever page the service is on rather than assuming a fresh start.
    void this.contactsService.loadPage(this.contactsService.page());
  }

  // ---------------------------------------------------------------- list

  private searchTimer?: ReturnType<typeof setTimeout>;

  onSearchInput(value: string): void {
    this.searchText.set(value);
    // Debounced because every keystroke is a round trip to Chatwoot; 300ms is short enough to
    // feel immediate and long enough that typing a name is one request, not eight.
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.contactsService.search(value), 300);
  }

  clearSearch(): void {
    clearTimeout(this.searchTimer);
    this.searchText.set('');
    void this.contactsService.search('');
  }

  goToPage(page: number): void {
    this.selectedId.set(null);
    void this.contactsService.loadPage(page);
  }

  // ---------------------------------------------------------------- detail

  async select(contact: Contact): Promise<void> {
    if (this.selectedId() === contact.id) {
      this.selectedId.set(null);
      return;
    }
    this.selectedId.set(contact.id);
    this.selectedConversations.set(null);

    // Both are worth refetching: a contact folded in from the inbox may be missing its inbox
    // list, and the conversations are not on the contact payload at all.
    void this.contactsService.loadOne(contact.id);
    try {
      const conversations = await this.contactsService.conversationsFor(contact.id);
      // Guard against a slower request for a contact the user has already navigated away from.
      if (this.selectedId() === contact.id) this.selectedConversations.set(conversations);
    } catch {
      if (this.selectedId() === contact.id) this.selectedConversations.set([]);
    }
  }

  location(contact: Contact): string {
    return [contact.city, contact.country].filter((part) => part.trim()).join(', ') || '—';
  }

  inboxName(inboxId: number): string {
    return this.inboxesService.getById(inboxId)?.name ?? `Inbox ${inboxId}`;
  }

  openConversation(conversation: Conversation): void {
    this.router.navigate(['/inbox', conversation.id]);
  }

  // ---------------------------------------------------------------- new conversation

  async openCompose(contact: Contact): Promise<void> {
    this.composeFor.set(contact);
    this.composeInboxes.set(null);
    this.composeInboxId.set(null);
    this.composeMessage.set('');
    this.composeError.set(null);

    this.composeTemplate.set(null);
    this.composeVars.set([]);

    const inboxes = await this.contactsService.contactableInboxes(contact.id);
    // Guard against a slower response for a contact the user has already closed.
    if (this.composeFor()?.id !== contact.id) return;
    this.composeInboxes.set(inboxes);
    if (inboxes.length === 1) this.chooseInbox(inboxes[0].inboxId);
  }

  /**
   * Switching channel resets the template, since templates are per-inbox.
   *
   * Picking a WhatsApp inbox also refreshes the template list. `TemplatesService` loads once on
   * construction, which goes stale the moment an inbox is created or a template is approved in
   * Meta — and worse, if that first load happened before the session was restored it saw no
   * inboxes at all and cached an empty list for the rest of the session.
   */
  chooseInbox(inboxId: number): void {
    this.composeInboxId.set(inboxId);
    this.composeTemplate.set(null);
    this.composeVars.set([]);
    this.composeError.set(null);

    if (this.composeIsWhatsApp()) void this.templatesService.load();
  }

  /** Asks Chatwoot to re-pull this inbox's templates from Meta, then reloads them. */
  async syncTemplates(): Promise<void> {
    const inboxId = this.composeInboxId();
    if (inboxId === null) return;
    this.composeSyncing.set(true);
    await this.templatesService.sync(inboxId);
    this.composeSyncing.set(false);
  }

  chooseTemplate(template: WhatsAppTemplate): void {
    this.composeTemplate.set(template);
    this.composeVars.set(template.variables.map(() => ''));
  }

  setComposeVar(index: number, value: string): void {
    this.composeVars.update((list) => list.map((v, i) => (i === index ? value : v)));
  }

  closeCompose(): void {
    this.composeFor.set(null);
    this.composeInboxes.set(null);
  }

  async sendFirstMessage(): Promise<void> {
    const contact = this.composeFor();
    const chosen = (this.composeInboxes() ?? []).find((i) => i.inboxId === this.composeInboxId());
    if (!contact || !chosen || !this.composeReady()) return;

    this.composeSending.set(true);
    this.composeError.set(null);
    try {
      const template = this.composeTemplate();
      const useTemplate = this.composeIsWhatsApp() && template !== null;

      const conversation = await this.conversationsService.startConversation({
        contactId: contact.id,
        inboxId: chosen.inboxId,
        sourceId: chosen.sourceId,
        content: useTemplate ? this.composeRendered() : this.composeMessage().trim(),
        templateParams: useTemplate
          ? {
              name: template!.name,
              language: template!.language,
              // Meta keys the values positionally, as strings: "1", "2", …
              processed_params: Object.fromEntries(
                this.composeVars().map((value, i) => [String(i + 1), value.trim()]),
              ),
            }
          : undefined,
      });
      this.closeCompose();
      // Straight into the thread, which is where the reply will land.
      void this.router.navigate(['/inbox', conversation.id]);
    } catch (err) {
      this.composeError.set(ApiError.from(err).detail);
    } finally {
      this.composeSending.set(false);
    }
  }

  /** `custom_attributes` is open-ended, so it is rendered as whatever the account defined. */
  customEntries(contact: Contact): { key: string; value: string }[] {
    return Object.entries(contact.customAttributes).map(([key, value]) => ({
      key: key.replace(/[_-]/g, ' '),
      value: typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? ''),
    }));
  }

  socialEntries(contact: Contact): { key: string; value: string }[] {
    return Object.entries(contact.socialProfiles).map(([key, value]) => ({ key, value }));
  }

  // ---------------------------------------------------------------- create / edit

  openCreate(): void {
    this.formError.set(null);
    this.form.set({ ...EMPTY_FORM });
    this.creating.set(true);
  }

  openEdit(contact: Contact): void {
    this.formError.set(null);
    this.form.set({
      name: contact.name,
      email: contact.email ?? '',
      phoneNumber: contact.phoneNumber ?? '',
      identifier: contact.identifier,
      company: contact.company,
      city: contact.city,
      country: contact.country,
      description: contact.description,
    });
    this.editing.set(contact);
  }

  closeForm(): void {
    this.creating.set(false);
    this.editing.set(null);
    this.formError.set(null);
  }

  patchForm(field: keyof EditForm, value: string): void {
    this.form.update((f) => ({ ...f, [field]: value }));
  }

  async save(): Promise<void> {
    const form = this.form();
    if (!form.name.trim()) {
      this.formError.set('A name is required.');
      return;
    }

    this.saving.set(true);
    this.formError.set(null);

    try {
      if (this.creating()) {
        const created = await this.contactsService.createContact(
          form.name.trim(),
          form.identifier.trim(),
          form.phoneNumber.trim() || null,
        );
        // Create takes only the three deduplication fields; anything else the user typed is
        // applied straight after, so the dialog behaves as one save rather than two.
        const rest = this.profilePatch(form);
        if (Object.keys(rest).length > 0) await this.contactsService.update(created.id, rest);
      } else {
        const contact = this.editing()!;
        await this.contactsService.update(contact.id, {
          name: form.name.trim(),
          email: form.email.trim() || null,
          phoneNumber: form.phoneNumber.trim() || null,
          identifier: form.identifier.trim() || null,
          ...this.profilePatch(form),
        });
      }
      this.closeForm();
    } catch (err) {
      // Chatwoot's validation messages are specific (E.164, duplicate email) and worth showing
      // verbatim rather than replacing with a generic failure.
      this.formError.set(ApiError.from(err).detail);
    } finally {
      this.saving.set(false);
    }
  }

  private profilePatch(form: EditForm): ContactPatch {
    return {
      company: form.company.trim(),
      city: form.city.trim(),
      country: form.country.trim(),
      description: form.description.trim(),
    };
  }
}
