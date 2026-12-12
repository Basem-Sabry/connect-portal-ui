import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CHANNEL_OPTIONS } from './inbox-channels';
import { InboxesService } from '../../../core/services/inboxes.service';
import { InboxSettingsService } from '../../../core/services/inbox-settings.service';
import { AgentsService } from '../../../core/services/agents.service';
import { ApiError } from '../../../core/http/api-error';
import { WhatsAppInbox } from '../../../core/models/inbox.model';
import { Avatar } from '../../../shared/ui/avatar/avatar';
import { Icon } from '../../../shared/ui/icon/icon';

/**
 * Steps 2–4 of Chatwoot's create-inbox flow: configure the channel, add agents, done.
 *
 * Only WhatsApp is implemented, so an unknown or still-unavailable channel key bounces back to
 * the picker rather than rendering an empty form.
 */
@Component({
  selector: 'app-inbox-new-channel',
  imports: [Avatar, Icon],
  templateUrl: './inbox-new-channel.html',
  host: { class: 'block' },
})
export class InboxNewChannel {
  readonly channel = input.required<string>();

  private readonly inboxesService = inject(InboxesService);
  private readonly inboxSettings = inject(InboxSettingsService);
  protected readonly agentsService = inject(AgentsService);
  private readonly router = inject(Router);

  protected readonly step = signal<2 | 3 | 4>(2);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly createdInbox = signal<WhatsAppInbox | null>(null);

  // ---- Step 2: channel setup ----
  protected readonly name = signal('');
  protected readonly phoneNumber = signal('');
  protected readonly phoneNumberId = signal('');
  protected readonly businessAccountId = signal('');
  protected readonly apiKey = signal('');
  protected readonly autoAssign = signal(true);

  // ---- Step 3: agents ----
  protected readonly selectedAgentIds = signal<number[]>([]);

  protected readonly option = computed(() => CHANNEL_OPTIONS.find((c) => c.key === this.channel()));

  protected readonly activeAgents = computed(() =>
    this.agentsService.agents().filter((a) => a.status === 'active'),
  );

  /** E.164: a leading + and 7–15 digits. Chatwoot rejects anything else outright. */
  protected readonly phoneError = computed(() => {
    const value = this.phoneNumber().trim();
    if (!value) return null;
    return /^\+[1-9]\d{6,14}$/.test(value) ? null : 'Must be E.164, e.g. +201000000000';
  });

  protected readonly canSubmit = computed(
    () =>
      this.name().trim().length > 1 &&
      !!this.phoneNumber().trim() &&
      this.phoneError() === null &&
      !!this.phoneNumberId().trim() &&
      !!this.businessAccountId().trim() &&
      !!this.apiKey().trim(),
  );

  async create(): Promise<void> {
    if (!this.canSubmit() || this.submitting()) return;

    this.submitting.set(true);
    this.error.set(null);
    try {
      const inbox = await this.inboxesService.createInbox({
        name: this.name().trim(),
        phoneNumber: this.phoneNumber().trim(),
        enableAutoAssignment: this.autoAssign(),
        phoneNumberId: this.phoneNumberId().trim(),
        businessAccountId: this.businessAccountId().trim(),
        apiKey: this.apiKey().trim(),
      });
      this.createdInbox.set(inbox);
      // The key has done its job; drop it rather than leaving it in memory on the page.
      this.apiKey.set('');
      this.step.set(3);
    } catch (err) {
      this.error.set(ApiError.from(err).detail);
    } finally {
      this.submitting.set(false);
    }
  }

  toggleAgent(id: number): void {
    this.selectedAgentIds.update((ids) =>
      ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
    );
  }

  isSelected(id: number): boolean {
    return this.selectedAgentIds().includes(id);
  }

  async addAgents(): Promise<void> {
    const inbox = this.createdInbox();
    if (!inbox) return;

    this.submitting.set(true);
    this.error.set(null);
    const ok = await this.inboxSettings.setMembers(inbox.id, this.selectedAgentIds());
    this.submitting.set(false);

    if (ok) {
      void this.agentsService.load(true);
      this.step.set(4);
    } else {
      this.error.set(this.inboxSettings.error());
    }
  }

  skipAgents(): void {
    this.step.set(4);
  }

  openInbox(): void {
    const inbox = this.createdInbox();
    void this.router.navigate(['/settings/inboxes', inbox ? inbox.id : '']);
  }

  back(): void {
    void this.router.navigateByUrl('/settings/inboxes/new');
  }
}
