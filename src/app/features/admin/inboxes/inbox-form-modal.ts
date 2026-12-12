import { Component, computed, inject, output, signal } from '@angular/core';
import { Modal } from '../../../shared/ui/modal/modal';
import { InboxesService } from '../../../core/services/inboxes.service';
import { ApiError } from '../../../core/http/api-error';
import { Icon } from '../../../shared/ui/icon/icon';

@Component({
  selector: 'app-inbox-form-modal',
  imports: [Modal, Icon],
  templateUrl: './inbox-form-modal.html',
})
export class InboxFormModal {
  private readonly inboxesService = inject(InboxesService);
  readonly dismiss = output<void>();

  protected readonly name = signal('');
  protected readonly phoneNumber = signal('');
  protected readonly autoAssign = signal(true);
  protected readonly created = signal(false);
  protected readonly createdIdentifier = signal('');
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly canSubmit = computed(() => this.name().trim().length > 1 && this.phoneNumber().trim().length > 6);

  /**
   * Creating an inbox is now a real call, so it can fail. Chatwoot validates WhatsApp
   * credentials against Meta's Graph API on save, and this form does not collect them — so the
   * failure is shown rather than pretending an inbox was created.
   */
  async submit(): Promise<void> {
    if (!this.canSubmit() || this.submitting()) return;

    this.submitting.set(true);
    this.error.set(null);
    try {
      const inbox = await this.inboxesService.createInbox({
        name: this.name().trim(),
        phoneNumber: this.phoneNumber().trim(),
        enableAutoAssignment: this.autoAssign(),
      });
      this.createdIdentifier.set(inbox.inboxIdentifier);
      this.created.set(true);
    } catch (err) {
      this.error.set(ApiError.from(err).detail);
    } finally {
      this.submitting.set(false);
    }
  }
}
