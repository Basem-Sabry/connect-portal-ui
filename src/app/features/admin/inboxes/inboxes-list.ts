import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { InboxesService } from '../../../core/services/inboxes.service';
import { AgentsService } from '../../../core/services/agents.service';
import { InboxFormModal } from './inbox-form-modal';
import { fullDateTime } from '../../../core/util/time.util';

@Component({
  selector: 'app-inboxes-list',
  imports: [InboxFormModal, RouterLink],
  templateUrl: './inboxes-list.html',
})
export class InboxesList {
  protected readonly inboxesService = inject(InboxesService);
  protected readonly agentsService = inject(AgentsService);
  /**
   * The WhatsApp create form.
   *
   * Currently unreachable on purpose: "Create inbox" now opens the channel picker, where every
   * channel is marked coming soon. Kept rather than deleted because turning WhatsApp back on is
   * a one-line change in {@link CHANNEL_OPTIONS}, and this is the form that step would open.
   */
  protected readonly formOpen = signal(false);
  protected readonly fullDateTime = fullDateTime;

  agentCount(inboxId: number): number {
    return this.agentsService.agents().filter((a) => a.status !== 'inactive' && a.inboxIds.includes(inboxId)).length;
  }

  toggleAutoAssign(inboxId: number, value: boolean): void {
    this.inboxesService.updateInbox(inboxId, { enableAutoAssignment: value });
  }

  toggleCsat(inboxId: number, value: boolean): void {
    this.inboxesService.updateInbox(inboxId, { csatOnResolve: value });
  }
}
