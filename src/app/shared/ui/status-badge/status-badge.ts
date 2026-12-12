import { Component, computed, input } from '@angular/core';
import { ConversationStatus } from '../../../core/models/conversation.model';

const STYLES: Record<ConversationStatus, string> = {
  open: 'bg-ok-soft text-ok-ink ring-1 ring-inset ring-ok-line',
  pending: 'bg-warn-soft text-warn-ink ring-1 ring-inset ring-warn-line',
  resolved: 'bg-panel text-ink-soft ring-1 ring-inset ring-line-strong',
  snoozed: 'bg-info-soft text-info-ink ring-1 ring-inset ring-info-line',
};

const LABELS: Record<ConversationStatus, string> = {
  open: 'Open',
  pending: 'Pending',
  resolved: 'Resolved',
  snoozed: 'Snoozed',
};

@Component({
  selector: 'ui-status-badge',
  template: `
    <span class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium" [class]="style()">
      {{ label() }}
    </span>
  `,
})
export class StatusBadge {
  readonly status = input.required<ConversationStatus>();
  protected readonly style = computed(() => STYLES[this.status()]);
  protected readonly label = computed(() => LABELS[this.status()]);
}
